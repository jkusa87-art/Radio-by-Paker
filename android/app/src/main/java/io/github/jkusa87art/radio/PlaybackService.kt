@file:androidx.annotation.OptIn(markerClass = [androidx.media3.common.util.UnstableApi::class])

package io.github.jkusa87art.radio

import android.app.PendingIntent
import android.content.Intent
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import android.net.Uri
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import org.json.JSONArray
import org.json.JSONObject

/** Radio gra w tle: ExoPlayer w usłudze z powiadomieniem (sterowanie z ekranu blokady, słuchawek i zegarka). */
class PlaybackService : MediaLibraryService() {
    private var session: MediaLibrarySession? = null
    private var basePlayer: Player? = null

    companion object {
        /** Ostatnio odtwarzana stacja (JSON ze wspólnego interfejsu) – po ponownym otwarciu programu pasek odtwarzacza ją pokazuje. */
        @Volatile var stationJson: String = ""
        /** Klawisze „następna/poprzednia” (kierownica, zestaw głośnomówiący) → zmiana stacji w interfejsie. */
        @Volatile var onStep: ((Int) -> Unit)? = null
        /** Identyfikator sesji dźwięku (do korektora i wyrównania głośności). */
        @Volatile var audioSession: Int = 0
        private val timer = android.os.Handler(android.os.Looper.getMainLooper())
        private var stopPlayback: (() -> Unit)? = null
        /** Trwa ponowne łączenie: program pokazuje to zamiast błędu. */
        val reconnecting: Boolean get() = recovery?.active == true
        private var recovery: Recovery? = null

        /** Odtwarzacz odporny na słaby zasięg: gra z zapasu, a strumień w tle łączy się ponownie. */
        internal fun buildPlayer(ctx: android.content.Context, reserveMs: () -> Int): ExoPlayer {
            val http = DefaultHttpDataSource.Factory()
                .setUserAgent("RadioByPaker/" + (try { ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName } catch (e: Exception) { "1" }))
                .setAllowCrossProtocolRedirects(false)
                .setConnectTimeoutMs(8_000).setReadTimeoutMs(6_000)
            return ExoPlayer.Builder(ctx)
                .setMediaSourceFactory(DefaultMediaSourceFactory(ctx).setDataSourceFactory(LiveDataSource.Factory(http, reserveMs)))
                .setLoadControl(androidx.media3.exoplayer.DefaultLoadControl.Builder().setBufferDurationsMs(120_000, 240_000, 2_500, 6_000).build())
                .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
                .setHandleAudioBecomingNoisy(true)
                .setWakeMode(C.WAKE_MODE_NETWORK)
                .build()
        }
        fun sleepTimer(ms: Long) {
            timer.post {
                timer.removeCallbacksAndMessages(null)
                if (ms > 0) timer.postDelayed({ stopPlayback?.invoke() }, ms.coerceAtMost(24 * 60 * 60 * 1000L))
            }
        }
    }

    private fun permitted(url: String): Boolean = StreamPolicy.allowed(url, getSharedPreferences("radio", 0).getBoolean("allowHttp", false))

    /** Listy stacji (ulubione, ostatnie) przesyłane z interfejsu – z nich korzysta Android Auto i kierownica. */
    private fun stations(k: String): List<JSONObject> {
        val out = ArrayList<JSONObject>()
        try {
            val a = JSONArray(getSharedPreferences("w", 0).getString(k, "[]"))
            for (i in 0 until a.length()) { val o = a.optJSONObject(i); if (o != null && o.optString("id").isNotBlank() && permitted(o.optString("url"))) out.add(o) }
        } catch (e: Exception) { /* pusta lista */ }
        return out
    }
    private fun stationItem(o: JSONObject): MediaItem {
        val name = o.optString("name")
        val md = MediaMetadata.Builder().setTitle(name).setArtist(name).setStation(name).setIsPlayable(true).setIsBrowsable(false)
            .setMediaType(MediaMetadata.MEDIA_TYPE_RADIO_STATION)
        val logo = o.optString("logo")
        if (StreamPolicy.allowed(logo, false)) md.setArtworkUri(Uri.parse(logo))
        val url = o.optString("url")
        val b = MediaItem.Builder().setMediaId(o.optString("id")).setUri(url).setMediaMetadata(md.build())
        if (Regex("\\.m3u8?(\\?|$)", RegexOption.IGNORE_CASE).containsMatchIn(url) && !Regex("\\.m3u(\\?|$)", RegexOption.IGNORE_CASE).containsMatchIn(url)) b.setMimeType(androidx.media3.common.MimeTypes.APPLICATION_M3U8)
        return b.build()
    }
    private fun folder(id: String, title: String): MediaItem = MediaItem.Builder().setMediaId(id)
        .setMediaMetadata(MediaMetadata.Builder().setTitle(title).setIsBrowsable(true).setIsPlayable(false).setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_RADIO_STATIONS).build()).build()
    private fun find(id: String): JSONObject? = (stations("favs") + stations("recent")).firstOrNull { it.optString("id") == id }
    private fun playNative(o: JSONObject) {
        val p = basePlayer ?: return
        stationJson = o.toString()
        getSharedPreferences("w", 0).edit().putString("n", o.optString("name")).apply()
        p.setMediaItem(stationItem(o)); p.prepare(); p.play()
    }
    /** Następna/poprzednia stacja, gdy interfejs programu nie jest uruchomiony (np. start z Android Auto). */
    private fun stepNative(d: Int) {
        val now = try { JSONObject(stationJson).optString("id") } catch (e: Exception) { "" }
        val list = stations("line").takeIf { l -> l.any { it.optString("id") == now } } ?: stations("favs").ifEmpty { stations("recent") }
        if (list.isEmpty()) return
        val i = list.indexOfFirst { it.optString("id") == now }
        playNative(list[((if (i < 0) 0 else i + d) % list.size + list.size) % list.size])
    }

    private val libCallback = object : MediaLibrarySession.Callback {
        override fun onGetLibraryRoot(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, params: LibraryParams?): ListenableFuture<LibraryResult<MediaItem>> =
            Futures.immediateFuture(LibraryResult.ofItem(folder("root", "Radio by Paker"), params))
        override fun onGetChildren(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, parentId: String, page: Int, pageSize: Int, params: LibraryParams?): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
            val items: List<MediaItem> = when (parentId) {
                "root" -> listOf(folder("favs", getString(R.string.auto_favs)), folder("recent", getString(R.string.auto_recent)))
                "favs", "recent" -> stations(parentId).map { stationItem(it) }
                else -> emptyList()
            }
            return Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.copyOf(items), params))
        }
        override fun onGetItem(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, mediaId: String): ListenableFuture<LibraryResult<MediaItem>> {
            val o = find(mediaId)
            return Futures.immediateFuture(if (o != null) LibraryResult.ofItem(stationItem(o), null) else LibraryResult.ofError(LibraryResult.RESULT_ERROR_BAD_VALUE))
        }
        override fun onAddMediaItems(mediaSession: MediaSession, controller: MediaSession.ControllerInfo, mediaItems: MutableList<MediaItem>): ListenableFuture<MutableList<MediaItem>> {
            val out = mediaItems.map { m ->
                if (controller.packageName == packageName && m.localConfiguration != null && permitted(m.localConfiguration!!.uri.toString())) m else {
                    val o = find(m.mediaId)
                    if (o != null) { stationJson = o.toString(); getSharedPreferences("w", 0).edit().putString("n", o.optString("name")).apply(); stationItem(o) } else null
                }
            }.filterNotNull().toMutableList()
            return Futures.immediateFuture(out)
        }
    }

    override fun onCreate() {
        super.onCreate()
        val player = buildPlayer(this) { getSharedPreferences("radio", 0).getInt("reserve", 0) }
        basePlayer = player
        recovery = Recovery(player, { getSharedPreferences("radio", 0).getInt("reserve", 0) }) { online() }.also { player.addListener(it) }
        try { (getSystemService(CONNECTIVITY_SERVICE) as android.net.ConnectivityManager).registerDefaultNetworkCallback(network) } catch (e: Exception) { /* bez powiadomień o sieci */ }
        stopPlayback = { player.stop() }
        audioSession = player.audioSessionId
        player.addAnalyticsListener(object : androidx.media3.exoplayer.analytics.AnalyticsListener {
            override fun onAudioSessionIdChanged(eventTime: androidx.media3.exoplayer.analytics.AnalyticsListener.EventTime, audioSessionId: Int) { audioSession = audioSessionId }
        })
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val stepper = object : ForwardingPlayer(player) {
            override fun getAvailableCommands(): Player.Commands = super.getAvailableCommands().buildUpon()
                .addAll(Player.COMMAND_SEEK_TO_NEXT, Player.COMMAND_SEEK_TO_PREVIOUS, Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM, Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM).build()
            override fun isCommandAvailable(command: Int): Boolean =
                command == Player.COMMAND_SEEK_TO_NEXT || command == Player.COMMAND_SEEK_TO_PREVIOUS ||
                command == Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM || command == Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM ||
                super.isCommandAvailable(command)
            override fun seekToNext() { val f = onStep; if (f != null) f(1) else stepNative(1) }
            override fun seekToNextMediaItem() { seekToNext() }
            override fun seekToPrevious() { val f = onStep; if (f != null) f(-1) else stepNative(-1) }
            override fun seekToPreviousMediaItem() { seekToPrevious() }
        }
        session = MediaLibrarySession.Builder(this, stepper, libCallback).setSessionActivity(open).build()
    }

    /** Zasięg wrócił: łączymy się od razu, nie czekając na kolejną próbę. */
    private val network = object : android.net.ConnectivityManager.NetworkCallback() {
        private var valid = false
        override fun onLost(n: android.net.Network) { valid = false }
        override fun onCapabilitiesChanged(n: android.net.Network, c: android.net.NetworkCapabilities) {
            val v = c.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED); val back = v && !valid; valid = v
            if (back) timer.post { recovery?.networkBack() }
        }
    }

    @Suppress("DEPRECATION")
    private fun online(): Boolean = try { (getSystemService(CONNECTIVITY_SERVICE) as android.net.ConnectivityManager).activeNetworkInfo?.isConnected == true } catch (e: Exception) { true }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? = session

    override fun onTaskRemoved(rootIntent: Intent?) {
        val p = session?.player
        if (p == null || !p.playWhenReady || p.mediaItemCount == 0) stopSelf()
    }

    override fun onDestroy() {
        timer.removeCallbacksAndMessages(null); stopPlayback = null
        try { (getSystemService(CONNECTIVITY_SERVICE) as android.net.ConnectivityManager).unregisterNetworkCallback(network) } catch (e: Exception) { /* nie było zgłoszone */ }
        recovery?.release(); recovery = null
        session?.run { player.release(); release() }
        basePlayer = null; audioSession = 0
        session = null
        super.onDestroy()
    }
}
