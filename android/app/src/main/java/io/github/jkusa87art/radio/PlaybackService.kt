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
import androidx.media3.session.CommandButton
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaConstants
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.SettableFuture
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
        /** Stacja wybrana w samochodzie albo głosem → interfejs programu (stacja, lista dla „następna/poprzednia”). */
        @Volatile var onStation: ((String, String) -> Unit)? = null
        /** Przedrostek folderu Ulubionych w drzewie dla samochodu. */
        private const val DIR = "dir:"
        /** Serduszko „Zapamiętaj utwór” w powiadomieniu i Android Auto. */
        internal const val KEEP = "io.github.jkusa87art.radio.KEEP"
        private const val PILOT_OFF = "io.github.jkusa87art.radio.PILOT_OFF"
        private val main = android.os.Handler(android.os.Looper.getMainLooper())
        private var onList: ((String) -> Unit)? = null
        /** Okładka granego utworu: {title, url} dla interfejsu programu. */
        @Volatile var cover: Pair<String, String> = "" to ""
        @Volatile var onCover: ((String, String) -> Unit)? = null
        private fun ids(json: String?): Set<String> = try { val a = JSONArray(json ?: "[]"); (0 until a.length()).mapNotNull { a.optJSONObject(it)?.optString("id") }.toSet() } catch (e: Exception) { emptySet() }
        /** Stan radia dla widżetów; null, gdy usługa nie działa. */
        @Volatile internal var face: JSONObject? = null
        /** „Ucieknij od reklam”: stan dla interfejsu programu ({back: stacja powrotu, busy, say}). */
        @Volatile var onDodge: ((String) -> Unit)? = null
        private var dodge: Dodge? = null
        fun dodge() { main.post { dodge?.press() } }
        fun dodgeOff() { main.post { dodge?.off() } }
        @Volatile var dodgeState = "{}"
            private set
        /** Zapisuje listę stacji i mówi samochodowi, że się zmieniła (sama zmiana kolejności ostatnich nie przeładowuje mu ekranu). */
        internal fun saveList(ctx: android.content.Context, k: String, json: String) {
            val w = ctx.getSharedPreferences("w", 0); val old = w.getString(k, null)
            if (old == json) return
            w.edit().putString(k, json).apply()
            if (k == "favs") RadioWidget.refresh(ctx)
            if (k == "favs" || k == "dirs" || k == "recent" && ids(old) != ids(json)) main.post { onList?.invoke(k) }
        }
        internal fun saveCountry(ctx: android.content.Context, cc: String) {
            val w = ctx.getSharedPreferences("w", 0)
            if (!Regex("[A-Z]{2}").matches(cc) || w.getString("cc", null) == cc) return
            w.edit().putString("cc", cc).apply(); main.post { onList?.invoke("popular") }
        }
        internal fun saveRegion(ctx: android.content.Context, json: String) {
            val w = ctx.getSharedPreferences("w", 0); if (w.getString("region", "") == json) return
            w.edit().putString("region", json).apply(); main.post { onList?.invoke("popular") }
        }
        /** Ustawienia dźwięku z programu; każda stacja może mieć własne. */
        fun sounds(ctx: android.content.Context, json: String) {
            val w = ctx.getSharedPreferences("radio", 0); if (w.getString("sound", "") == json) return
            w.edit().putString("sound", json).apply(); main.post { onSound?.invoke() }
        }
        private var onSound: (() -> Unit)? = null
        private val timer = android.os.Handler(android.os.Looper.getMainLooper())
        private var stopPlayback: (() -> Unit)? = null
        /** Trwa ponowne łączenie: program pokazuje to zamiast błędu. */
        val reconnecting: Boolean get() = recovery?.active == true
        private var recovery: Recovery? = null
        private var reserve: Reserve? = null

        private class RadioLoad(private val rule: StartRule) : androidx.media3.exoplayer.DefaultLoadControl(androidx.media3.exoplayer.upstream.DefaultAllocator(true, C.DEFAULT_BUFFER_SEGMENT_SIZE), 120_000, 240_000, 12_000, 12_000, C.LENGTH_UNSET, false, 0, false) {
            override fun shouldStartPlayback(p: androidx.media3.exoplayer.LoadControl.Parameters): Boolean = rule.ready(p.bufferedDurationUs / 1000, p.rebuffering) || super.shouldStartPlayback(p)
        }
        /** Odtwarzacz odporny na słaby zasięg: gra z zapasu, a strumień w tle łączy się ponownie. */
        internal fun buildPlayer(ctx: android.content.Context, fx: SoundFx = SoundFx(), reserveMs: () -> Int): ExoPlayer {
            val http = DefaultHttpDataSource.Factory()
                .setUserAgent("RadioByPaker/" + (try { ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName } catch (e: Exception) { "1" }))
                .setAllowCrossProtocolRedirects(false)
                .setConnectTimeoutMs(8_000).setReadTimeoutMs(8_000)
            return ExoPlayer.Builder(ctx, object : androidx.media3.exoplayer.DefaultRenderersFactory(ctx) {
                override fun buildAudioSink(c: android.content.Context, float: Boolean, params: Boolean): androidx.media3.exoplayer.audio.AudioSink =
                    androidx.media3.exoplayer.audio.DefaultAudioSink.Builder(c).setEnableFloatOutput(float).setEnableAudioTrackPlaybackParams(params).setAudioProcessors(arrayOf(fx)).build()
            })
                .setMediaSourceFactory(DefaultMediaSourceFactory(ctx).setDataSourceFactory(LiveDataSource.Factory(http)))
                .setLoadControl(RadioLoad(StartRule({ reserveMs() > 0 })))
                .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
                .setHandleAudioBecomingNoisy(true)
                .setWakeMode(C.WAKE_MODE_NETWORK)
                .build()
        }
        /** Jak długo przed końcem timera snu radio cichnie; test to skraca. */
        @Volatile internal var fadeMs = 60_000L
        private var loudness: ((Float) -> Unit)? = null
        fun sleepTimer(ms: Long) {
            timer.post {
                timer.removeCallbacksAndMessages(null); loudness?.invoke(1f)
                if (ms <= 0) return@post
                val end = android.os.SystemClock.uptimeMillis() + ms.coerceAtMost(24 * 60 * 60 * 1000L); val fade = fadeMs
                timer.postAtTime(object : Runnable { override fun run() {
                    val left = end - android.os.SystemClock.uptimeMillis()
                    if (left <= 0) { stopPlayback?.invoke(); loudness?.invoke(1f); return }
                    val g = (left.toFloat() / fade).coerceIn(0f, 1f); loudness?.invoke(g * g); timer.postDelayed(this, minOf(500L, left))
                } }, maxOf(android.os.SystemClock.uptimeMillis(), end - fade))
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
        md.setArtworkUri(LogoProvider.uri(this, name, o.optString("logo")))
        val url = o.optString("url")
        val b = MediaItem.Builder().setMediaId(o.optString("id")).setUri(url).setMediaMetadata(md.build())
        if (Regex("\\.m3u8?(\\?|$)", RegexOption.IGNORE_CASE).containsMatchIn(url) && !Regex("\\.m3u(\\?|$)", RegexOption.IGNORE_CASE).containsMatchIn(url)) b.setMimeType(androidx.media3.common.MimeTypes.APPLICATION_M3U8)
        return b.build()
    }
    /** Lista stacji dla samochodu; logo pierwszych stacji pobierają się od razu. */
    private fun items(l: List<JSONObject>): List<MediaItem> = l.map { stationItem(it) }.also { r -> LogoProvider.prepare(this, r.take(40).mapNotNull { it.mediaMetadata.artworkUri }) }
    private fun folder(id: String, title: String, icon: Int = 0): MediaItem = MediaItem.Builder().setMediaId(id)
        .setMediaMetadata(MediaMetadata.Builder().setTitle(title).setIsBrowsable(true).setIsPlayable(false).setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_RADIO_STATIONS)
            .apply { if (icon != 0) setArtworkUri(Uri.parse("android.resource://$packageName/$icon")) }.build()).build()
    /* ---------- foldery Ulubionych (te same co w programie: {list: [{id, n}], of: {id stacji: id folderu}}) ---------- */
    private class Dirs(val list: List<Pair<String, String>>, val of: Map<String, String>)
    private fun dirs(): Dirs = try {
        val o = JSONObject(getSharedPreferences("w", 0).getString("dirs", "{}").orEmpty()); val a = o.optJSONArray("list") ?: JSONArray(); val m = o.optJSONObject("of") ?: JSONObject()
        val list = (0 until a.length()).mapNotNull { a.optJSONObject(it) }.map { it.optString("id") to it.optString("n") }.filter { it.first.isNotBlank() && it.second.isNotBlank() }.distinctBy { it.first }
        val ids = list.map { it.first }.toSet()
        Dirs(list, m.keys().asSequence().map { it to m.optString(it) }.filter { it.second in ids }.toMap())
    } catch (e: org.json.JSONException) { Dirs(emptyList(), emptyMap()) }
    /** Foldery pokazane samochodowi: po zmianie odświeżamy też otwarty folder, nawet gdy właśnie go usunięto. */
    private val shown = java.util.Collections.synchronizedSet(HashSet<String>())
    private fun dirItem(d: Pair<String, String>): MediaItem { shown.add(DIR + d.first); return folder(DIR + d.first, d.second, R.drawable.auto_folder) }
    /** Ulubione w samochodzie: najpierw niepuste foldery, pod nimi stacje bez folderu. */
    private fun favItems(): List<MediaItem> {
        val d = dirs(); val favs = stations("favs"); val used = favs.mapNotNull { d.of[it.optString("id")] }.toSet()
        return d.list.filter { it.first in used }.map { dirItem(it) } + items(favs.filter { it.optString("id") !in d.of })
    }
    private fun inDir(dir: String): List<JSONObject> { val of = dirs().of; return stations("favs").filter { of[it.optString("id")] == dir } }
    /** Ulubione, po których chodzą „następna/poprzednia”: folder stacji [id] (albo stacje bez folderu); gdy jest tam sama – wszystkie. */
    private fun favLine(id: String): List<JSONObject> { val favs = stations("favs"); val of = dirs().of; return favs.filter { of[it.optString("id")] == of[id] }.takeIf { it.size > 1 } ?: favs }
    private fun folderOf(id: String): MediaItem? = if (id.startsWith(DIR)) dirs().list.firstOrNull { DIR + it.first == id }?.let { dirItem(it) } else when (id) {
        "root" -> folder("root", "Radio by Paker")
        "favs" -> folder("favs", getString(R.string.auto_favs), R.drawable.auto_favs)
        "popular" -> folder("popular", getString(R.string.auto_popular), R.drawable.auto_popular)
        "recent" -> folder("recent", getString(R.string.auto_recent), R.drawable.auto_recent)
        else -> null
    }

    /* ---------- katalog stacji w samochodzie (działa też, gdy program w telefonie nie jest otwarty) ---------- */
    private val work = java.util.concurrent.Executors.newFixedThreadPool(3)
    private fun <T> later(f: () -> T): ListenableFuture<T> {
        val r = SettableFuture.create<T>()
        try { work.execute { try { r.set(f()) } catch (e: Exception) { r.setException(e) } } } catch (e: java.util.concurrent.RejectedExecutionException) { r.setException(e) }
        return r
    }
    private fun country(): String = getSharedPreferences("w", 0).getString("cc", "").orEmpty().ifEmpty { java.util.Locale.getDefault().country }
    private fun region(): JSONObject? = try { JSONObject(getSharedPreferences("w", 0).getString("region", "").orEmpty()).takeIf { it.optString("cc") == country() } } catch (e: org.json.JSONException) { null }
    private fun place(): String = country() + "/" + region()?.optString("key").orEmpty()
    /** Szuka okładki po chwili, bo stacje potrafią zmieniać napisy co sekundę; [done] dostaje ją w głównym wątku. */
    private fun findCover(song: String, done: (Uri?) -> Unit) {
        cover = song to ""; main.removeCallbacksAndMessages(COVER)
        if (song.isEmpty() || !getSharedPreferences("radio", 0).getBoolean("covers", true)) return
        main.postAtTime({ later {
            if (cover.first != song) return@later
            val url = try { Covers.find(this, song) } catch (e: Exception) { "" }
            if (url.isNotEmpty() && cover.first == song) { cover = song to url; main.post { done(LogoProvider.uri(this, song, url)); onCover?.invoke(song, url); FloatBar.refresh(); faceSoon() } }
        } }, COVER, android.os.SystemClock.uptimeMillis() + 2_000)
    }
    private val COVER = Any()
    @Volatile private var popularFailed = false
    @Volatile private var found: List<JSONObject> = emptyList()
    private fun popularFresh(): Boolean {
        val w = getSharedPreferences("w", 0); val age = System.currentTimeMillis() - w.getLong("popularAt", 0)
        return w.getString("popularCc", null) == place() && age in 0..6 * 3600_000L && stations("popular").isNotEmpty()
    }
    /** Popularne stacje w kraju użytkownika; bez zasięgu – ostatnio pobrane. */
    private fun popular(): List<JSONObject> {
        if (popularFresh()) return stations("popular")
        val at = place()
        try {
            val l = Catalog.popular(country(), region()) { permitted(it) }
            if (l.isEmpty()) throw java.io.IOException("empty")
            getSharedPreferences("w", 0).edit().putString("popular", JSONArray(l).toString()).putString("popularCc", at).putLong("popularAt", System.currentTimeMillis()).apply()
            popularFailed = false
            return l
        } catch (e: Exception) { popularFailed = true; return stations("popular").ifEmpty { throw e } }
    }
    private fun search(q: String): List<JSONObject> = Catalog.search(q.trim(), country()) { permitted(it) }.also { found = it }

    private fun lists(): List<List<JSONObject>> = listOf(stations("favs"), stations("popular"), found, stations("recent"), stations("line"))
    private fun find(id: String): JSONObject? = lists().flatten().firstOrNull { it.optString("id") == id }
    private fun last(): JSONObject? = (try { JSONObject(stationJson).takeIf { permitted(it.optString("url")) } } catch (e: Exception) { null })
        ?: stations("recent").firstOrNull() ?: stations("favs").firstOrNull() ?: stations("popular").firstOrNull()

    /** Stację wybrano poza interfejsem programu (samochód, głos): zapamiętujemy ją, listę dla „następna/poprzednia” i mówimy o tym interfejsowi. */
    private fun chosen(o: JSONObject, keepLine: Boolean = false): MediaItem {
        val id = o.optString("id"); val w = getSharedPreferences("w", 0)
        val line = if (keepLine) stations("line") else if (stations("favs").any { it.optString("id") == id }) favLine(id) else lists().firstOrNull { l -> l.any { it.optString("id") == id } } ?: listOf(o)
        stationJson = o.toString()
        val car = try { JSONArray(w.getString("car", "[]")) } catch (e: Exception) { JSONArray() }
        val queue = ((0 until car.length()).mapNotNull { car.optJSONObject(it) }.filter { it.optString("id") != id } + o).takeLast(12)
        w.edit().putString("n", o.optString("name")).putString("line", JSONArray(line).toString()).putString("car", JSONArray(queue).toString()).apply()
        saveList(this, "recent", JSONArray((listOf(o) + stations("recent").filter { it.optString("id") != id }).take(12)).toString())
        RadioWidget.refresh(this)
        onStation?.invoke(stationJson, JSONArray(line).toString())
        return stationItem(o)
    }
    private fun playNative(o: JSONObject) {
        begin(o, true)
    }
    /** Numer ostatniego polecenia: starsze ponowne próby go nie psują. */
    private var order = 0
    /** Włącza stację spoza interfejsu programu. Android potrafi na chwilę odmówić głośnika (rozmowa, powiadomienie, program w tle), więc próbujemy jeszcze kilka razy. */
    private fun begin(o: JSONObject, keepLine: Boolean) {
        val p = basePlayer ?: return; val n = ++order
        p.setMediaItem(chosen(o, keepLine)); p.prepare(); p.play()
        if (!p.playWhenReady) insist(n, 5)
        // pierwsze połączenie utknęło i nie dało żadnego dźwięku: jeden raz zaczynamy od nowa
        main.postDelayed({ if (n == order && basePlayer === p && p.playWhenReady && p.playbackState == Player.STATE_BUFFERING && p.totalBufferedDuration == 0L && !reconnecting && p.mediaItemCount > 0) { android.util.Log.i("RadioPaker", "start again"); p.stop(); p.seekToDefaultPosition(); p.prepare() } }, 15_000L)
    }
    private fun insist(n: Int, left: Int) { main.postDelayed({
        val p = basePlayer
        if (p != null && n == order && !p.playWhenReady && p.mediaItemCount > 0) { android.util.Log.i("RadioPaker", "no audio focus, again"); if (p.playbackState == Player.STATE_IDLE) p.prepare(); p.play(); if (!p.playWhenReady && left > 1) insist(n, left - 1) }
    }, 800) }
    /** Zatrzymanie na życzenie: kasuje też zaplanowane ponowne łączenie, bo inaczej radio włączyłoby się samo. */
    private fun halt() { dodge?.off(); order++; recovery?.reset(); basePlayer?.stop() }
    /** Następna/poprzednia stacja, gdy interfejs programu nie jest uruchomiony (np. start z Android Auto). */
    private fun stepNative(d: Int) {
        val now = try { JSONObject(stationJson).optString("id") } catch (e: Exception) { "" }
        val list = stations("line").takeIf { l -> l.any { it.optString("id") == now } } ?: stations("favs").ifEmpty { stations("popular") }.ifEmpty { stations("recent") }
        if (list.isEmpty()) return
        getSharedPreferences("w", 0).edit().putString("line", JSONArray(list).toString()).apply()
        val i = list.indexOfFirst { it.optString("id") == now }
        playNative(list[((if (i < 0) 0 else i + d) % list.size + list.size) % list.size])
    }

    private fun cut(l: List<MediaItem>, page: Int, size: Int, params: LibraryParams?): LibraryResult<ImmutableList<MediaItem>> {
        val from = (page.toLong() * size).coerceIn(0, l.size.toLong()).toInt()
        return LibraryResult.ofItemList(ImmutableList.copyOf(l.drop(from).take(size)), params)
    }

    /* ---------- serduszko „Zapamiętaj utwór” w powiadomieniu, na ekranie blokady i w Android Auto ---------- */
    private val keep = SessionCommand(KEEP, android.os.Bundle.EMPTY)
    private var heart: Boolean? = null // null: nic nie gra, przycisku nie ma
    /** Granie: id stacji, jej nazwa i utwór ("" gdy stacja go nie podaje). */
    private fun nowPlaying(): Triple<String, String, String>? {
        val md = basePlayer?.currentMediaItem?.mediaMetadata ?: return null
        val station = md.station?.toString().orEmpty().ifEmpty { return null }
        val id = try { JSONObject(stationJson).optString("id") } catch (e: org.json.JSONException) { "" }
        return Triple(id, station, md.title?.toString().orEmpty().takeIf { !it.equals(station, true) }.orEmpty())
    }
    private fun layout(): ImmutableList<CommandButton> {
        val on = heart ?: return ImmutableList.of()
        return ImmutableList.of(CommandButton.Builder().setSessionCommand(keep).setIconResId(if (on) R.drawable.song_on else R.drawable.song_off)
            .setDisplayName(getString(if (on) R.string.song_drop else R.string.song_keep)).build())
    }
    private val showHeart = Runnable {
        val now = nowPlaying(); val on = now?.let { SavedSongs.has(this, it.first, it.third) }
        if (on != heart) { heart = on; session?.setCustomLayout(layout()) }
        // stacja bez tytułu: po chwili leci już coś innego, więc serduszko znowu jest puste
        if (on == true && now.third.isEmpty()) refreshHeart(SavedSongs.FRESH + 1_000)
    }
    private fun refreshHeart(ms: Long = 0) { main.removeCallbacks(showHeart); main.postDelayed(showHeart, ms) }

    /* Głośność ustawiona w programie razy ściszanie timera snu. */
    private var chosenVolume = 1f // nie „volume”: w odtwarzaczu poniżej ta nazwa oznacza jego własną głośność
    private var gain = 1f
    private fun gain(g: Float) { val p = basePlayer ?: return; if (g == gain) return; if (gain == 1f) chosenVolume = p.volume; gain = g; p.volume = chosenVolume * g }
    /* Widżety: odświeżamy je tylko wtedy, gdy zmieniło się coś, co na nich widać. */
    private val showFace = Runnable {
        val s = pilotState(); val old = face; face = s
        if (old == null || listOf("name", "logo", "title", "cover").any { old.optString(it) != s.optString(it) } || (old.optBoolean("on") || old.optBoolean("busy")) != (s.optBoolean("on") || s.optBoolean("busy"))) RadioWidget.refresh(this)
    }
    private fun faceSoon() { main.removeCallbacks(showFace); main.postDelayed(showFace, 250) }
    /* Statystyki słuchania: co pół minuty dopisujemy czas, przez który radio naprawdę grało. */
    private var heardAt = 0L
    private val count = object : Runnable { override fun run() { counted(); main.postDelayed(this, 30_000) } }
    private fun counted() {
        val t = android.os.SystemClock.elapsedRealtime(); val from = heardAt; heardAt = if (basePlayer?.isPlaying == true) t else 0L
        if (from == 0L) return; val sec = ((t - from) / 1000).toInt(); if (sec <= 0) { if (heardAt > 0) heardAt = from; return }
        heardOn?.let { Stats.add(this, it, sec) }
    }
    private var heardOn: JSONObject? = null

    private val libCallback = object : MediaLibrarySession.Callback {
        override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): MediaSession.ConnectionResult =
            MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                .setAvailableSessionCommands(MediaSession.ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS.buildUpon().add(keep).build())
                .setCustomLayout(layout()).build()
        override fun onCustomCommand(session: MediaSession, controller: MediaSession.ControllerInfo, customCommand: SessionCommand, args: android.os.Bundle): ListenableFuture<SessionResult> {
            if (customCommand.customAction != KEEP) return Futures.immediateFuture(SessionResult(SessionResult.RESULT_ERROR_NOT_SUPPORTED))
            nowPlaying()?.let { SavedSongs.toggle(this@PlaybackService, it.first, it.second, it.third) }
            return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
        }
        override fun onGetLibraryRoot(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, params: LibraryParams?): ListenableFuture<LibraryResult<MediaItem>> =
            Futures.immediateFuture(LibraryResult.ofItem(folderOf("root")!!, LibraryParams.Builder().setExtras(android.os.Bundle(params?.extras ?: android.os.Bundle.EMPTY).apply {
                // stacje jako siatka dużych logo, foldery jako lista
                putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_PLAYABLE, MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_GRID_ITEM)
                putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_BROWSABLE, MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM)
            }).build()))
        override fun onGetChildren(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, parentId: String, page: Int, pageSize: Int, params: LibraryParams?): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
            if (parentId == "popular" && !popularFresh()) return later {
                try { cut(items(popular()), page, pageSize, params) } catch (e: Exception) { LibraryResult.ofError(LibraryResult.RESULT_ERROR_IO) }
            }
            val items: List<MediaItem> = when (parentId) {
                // bez ulubionych samochód otwiera się od razu na popularnych stacjach, a nie na pustym ekranie
                "root" -> (if (stations("favs").isEmpty()) listOf("popular", "favs", "recent") else listOf("favs", "popular", "recent")).mapNotNull { folderOf(it) }
                "favs", "recent" -> (if (parentId == "favs") favItems() else items(stations(parentId))).ifEmpty { listOf(folder("popular", getString(R.string.auto_empty), R.drawable.auto_popular)) }
                "popular" -> items(stations("popular"))
                // folder opróżniony albo usunięty w telefonie prowadzi z powrotem do Ulubionych
                else -> if (parentId.startsWith(DIR)) items(inDir(parentId.removePrefix(DIR))).ifEmpty { listOf(folderOf("favs")!!) } else return Futures.immediateFuture(LibraryResult.ofError(LibraryResult.RESULT_ERROR_BAD_VALUE))
            }
            return Futures.immediateFuture(cut(items, page, pageSize, params))
        }
        // foldery też muszą tu być: bez nich odtwarzacz odrzuca subskrypcję samochodu i zmiany list do niego nie docierają
        override fun onGetItem(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, mediaId: String): ListenableFuture<LibraryResult<MediaItem>> {
            val item = folderOf(mediaId) ?: find(mediaId)?.let { stationItem(it) }
            return Futures.immediateFuture(if (item != null) LibraryResult.ofItem(item, null) else LibraryResult.ofError(LibraryResult.RESULT_ERROR_BAD_VALUE))
        }
        override fun onSearch(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, query: String, params: LibraryParams?): ListenableFuture<LibraryResult<Void>> {
            later { try { search(query).size } catch (e: Exception) { found = emptyList(); 0 } }
                .let { f -> f.addListener({ this@PlaybackService.session?.notifySearchResultChanged(browser, query, f.get(), params) }, { main.post(it) }) }
            return Futures.immediateFuture(LibraryResult.ofVoid(params))
        }
        override fun onGetSearchResult(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, query: String, page: Int, pageSize: Int, params: LibraryParams?): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> =
            Futures.immediateFuture(cut(items(found), page, pageSize, params))
        override fun onPlaybackResumption(mediaSession: MediaSession, controller: MediaSession.ControllerInfo): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
            val o = last() ?: return Futures.immediateFailedFuture(UnsupportedOperationException())
            return Futures.immediateFuture(MediaSession.MediaItemsWithStartPosition(ImmutableList.of(chosen(o)), 0, C.TIME_UNSET))
        }
        override fun onAddMediaItems(mediaSession: MediaSession, controller: MediaSession.ControllerInfo, mediaItems: MutableList<MediaItem>): ListenableFuture<MutableList<MediaItem>> {
            if (controller.packageName == packageName && mediaItems.all { it.localConfiguration != null })
                return Futures.immediateFuture(mediaItems.filter { permitted(it.localConfiguration!!.uri.toString()) }.toMutableList())
            val m = mediaItems.firstOrNull() ?: return Futures.immediateFuture(mediaItems)
            val q = m.requestMetadata.searchQuery
            // głos: „włącz Radio…” – pierwsza znaleziona stacja; samo „włącz radio” – ostatnio słuchana
            if (q == null) find(m.mediaId)?.let { return Futures.immediateFuture(mutableListOf(chosen(it))) }
            else if (q.isBlank()) last()?.let { return Futures.immediateFuture(mutableListOf(chosen(it))) }
            // nieznana stacja albo brak sieci: błąd zamiast pustej listy, żeby nie przerwać tego, co gra
            return later {
                val o = if (q == null) Catalog.byId(m.mediaId) { permitted(it) } else if (q.isBlank()) popular().firstOrNull() else search(q).firstOrNull()
                mutableListOf(chosen(o ?: throw java.io.IOException("no station")))
            }
        }
    }

    /* ---------- Telepilot: polecenia z drugiego telefonu (Telepilot.kt woła to ze swojego wątku) ---------- */
    private fun <T> onMain(f: () -> T): T? {
        val r = java.util.concurrent.FutureTask(f); main.post(r)
        return try { r.get(4, java.util.concurrent.TimeUnit.SECONDS) } catch (e: Exception) { android.util.Log.w("RadioPaker", "telepilot", e); null }
    }
    private fun pilotState(): JSONObject {
        val p = basePlayer; val now = try { JSONObject(stationJson) } catch (e: org.json.JSONException) { JSONObject() }; val song = nowPlaying()?.third.orEmpty()
        val on = p != null && p.playWhenReady && p.mediaItemCount > 0 && p.playbackState != Player.STATE_IDLE && p.playbackState != Player.STATE_ENDED
        return JSONObject().put("name", now.optString("name")).put("id", now.optString("id")).put("logo", now.optString("logo")).put("title", song).put("cover", cover.second.takeIf { song.isNotEmpty() && cover.first == song }.orEmpty())
            .put("on", on && p?.isPlaying == true).put("busy", (on && p?.isPlaying != true) || (p?.playWhenReady == true && reconnecting))
            .put("dodge", dodge?.possible() == true).put("back", dodge?.back.orEmpty()).put("hunt", dodge?.busy == true).put("none", dodge?.none == true)
    }
    private fun pilot(c: JSONObject): JSONObject? {
        val id = c.optString("id")
        if (c.optString("a") !in setOf("st", "list")) onMain { arm() }
        when (c.optString("a")) {
            "list" -> {
                val l = when (c.optString("k")) { "favs" -> stations("favs"); "recent" -> stations("recent"); "popular" -> try { popular() } catch (e: Exception) { return null }; "find" -> if (c.optString("q").isBlank()) emptyList() else try { search(c.optString("q")) } catch (e: Exception) { return null }; else -> return null }
                return JSONObject().put("first", true).put("list", JSONArray(l.take(100).map { JSONObject().put("id", it.optString("id")).put("name", it.optString("name")).put("logo", it.optString("logo")) }))
            }
            "play" -> onMain { find(id)?.let { begin(it, false) } }
            "start" -> onMain { last()?.let { begin(it, true) } }
            "stop" -> onMain { halt() }
            "next" -> onMain { session?.player?.seekToNext() }
            "prev" -> onMain { session?.player?.seekToPrevious() }
            "up", "down" -> try { (getSystemService(AUDIO_SERVICE) as android.media.AudioManager).adjustStreamVolume(android.media.AudioManager.STREAM_MUSIC, if (c.optString("a") == "up") android.media.AudioManager.ADJUST_RAISE else android.media.AudioManager.ADJUST_LOWER, android.media.AudioManager.FLAG_SHOW_UI) } catch (e: SecurityException) { /* tryb „Nie przeszkadzać” */ }
        }
        return onMain { pilotState() }
    }

    private val fx = SoundFx()
    /** Dźwięk dla granej stacji: jej własny albo wspólny. */
    private fun tune() {
        try {
            val o = JSONObject(getSharedPreferences("radio", 0).getString("sound", "").orEmpty().ifEmpty { return })
            val id = try { JSONObject(stationJson).optString("id") } catch (e: org.json.JSONException) { "" }
            val s = o.optJSONObject("st")?.optJSONObject(id) ?: o.optJSONObject("all") ?: return; val g = s.optJSONArray("g")
            fx.set(FloatArray(10) { (g?.optDouble(it, 0.0) ?: 0.0).toFloat() }, s.optBoolean("night"), s.optBoolean("level"))
        } catch (e: org.json.JSONException) { /* zostają poprzednie ustawienia */ }
    }

    /* Po zatrzymaniu radia Android zamyka program działający w tle, a z nim Telepilota (od Androida 15 nie daje mu też głośnika).
       Dlatego przy włączonym Telepilocie usługa zostaje na pierwszym planie, z powiadomieniem, najdłużej trzy godziny od ostatniego polecenia. */
    private var tired = false
    private val rest = Runnable { tired = true; restand() }
    private fun arm() { tired = false; main.removeCallbacks(rest); main.postDelayed(rest, 3 * 3600_000L) }
    private fun standing() = Telepilot.wanted(this) && !tired
    private fun quiet(): Boolean = basePlayer.let { it == null || it.mediaItemCount == 0 || it.playbackState == Player.STATE_IDLE }
    private fun sounding(): Boolean = basePlayer.let { it != null && it.playWhenReady && (it.playbackState == Player.STATE_READY || it.playbackState == Player.STATE_BUFFERING) }
    private fun restand() { session?.let { onUpdateNotification(it, sounding()) } }
    private fun standby(enter: Boolean): Boolean {
        val flag = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val off = PendingIntent.getService(this, 3, Intent(this, PlaybackService::class.java).setAction(PILOT_OFF), flag)
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), flag)
        if (android.os.Build.VERSION.SDK_INT >= 26) (getSystemService(NOTIFICATION_SERVICE) as android.app.NotificationManager).createNotificationChannel(android.app.NotificationChannel("telepilot", "Telepilot", android.app.NotificationManager.IMPORTANCE_LOW))
        val n = androidx.core.app.NotificationCompat.Builder(this, "telepilot").setSmallIcon(R.drawable.cast).setContentTitle(getString(R.string.pilot_on)).setContentText(getString(R.string.pilot_text))
            .setOngoing(true).setShowWhen(false).setContentIntent(open).addAction(0, getString(R.string.pilot_off), off).build()
        return try {
            if (enter) androidx.core.content.ContextCompat.startForegroundService(this, Intent(this, PlaybackService::class.java))
            // ten sam numer co powiadomienie odtwarzacza: jedno zastępuje drugie
            val id = androidx.media3.session.DefaultMediaNotificationProvider.DEFAULT_NOTIFICATION_ID
            if (android.os.Build.VERSION.SDK_INT >= 29) startForeground(id, n, android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK) else startForeground(id, n)
            true
        } catch (e: RuntimeException) { android.util.Log.w("RadioPaker", "standby", e); false /* program jest w tle: Android nie pozwolił */ }
    }
    override fun onUpdateNotification(session: MediaSession, startInForegroundRequired: Boolean) {
        if (startInForegroundRequired) arm()
        if (standing() && quiet() && standby(false)) return
        try { super.onUpdateNotification(session, startInForegroundRequired || standing() && !quiet()) }
        catch (e: IllegalStateException) { if (startInForegroundRequired) throw e; super.onUpdateNotification(session, false) }
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == PILOT_OFF) Telepilot.want(this, false)
        return super.onStartCommand(intent, flags, startId)
    }

    override fun onCreate() {
        super.onCreate()
        val player = buildPlayer(this, fx) { getSharedPreferences("radio", 0).getInt("reserve", 0) }
        basePlayer = player
        recovery = Recovery(player) { online() }.also { player.addListener(it) }
        val big = { getSharedPreferences("radio", 0).getInt("reserve", 0) > 0 }
        // w domu tempo zostaje bez zmian: zapas rośnie tylko na karcie SIM, po niedawnym zacięciu albo gdy ktoś go włączył
        reserve = Reserve(player, targetMs = { if (big()) 60_000L else 30_000L }) { big() || cellular || Link.troubleAt.let { it > 0 && Link.now() - it < 30 * 60_000L } }
        try { (getSystemService(CONNECTIVITY_SERVICE) as android.net.ConnectivityManager).registerDefaultNetworkCallback(network) } catch (e: Exception) { /* bez powiadomień o sieci */ }
        player.addListener(SongTitles(player, { try { JSONObject(stationJson).optString("cc") } catch (e: Exception) { "" } }, ::findCover) { try { val o = JSONObject(stationJson); LogoProvider.uri(this, o.optString("name"), o.optString("logo")) } catch (e: Exception) { null } })
        player.addListener(object : Player.Listener { override fun onMediaMetadataChanged(md: MediaMetadata) = refreshHeart() })
        SavedSongs.onChange = { refreshHeart() }
        dodge = Dodge("RadioByPaker/" + (try { packageManager.getPackageInfo(packageName, 0).versionName } catch (e: Exception) { "1" }), { try { JSONObject(stationJson).takeIf { it.optString("id").isNotBlank() } } catch (e: org.json.JSONException) { null } }, { stations("favs") },
            { player.playWhenReady && player.mediaItemCount > 0 && player.playbackState != Player.STATE_ENDED && (player.playbackState != Player.STATE_IDLE || reconnecting || player.playerError != null) }, { !player.isPlaying && player.totalBufferedDuration == 0L }, { begin(it, true) }) { say ->
            dodge?.let { d -> dodgeState = d.state().toString(); onDodge?.invoke(d.state().put("say", say).toString()) }; FloatBar.refresh()
        }
        FloatBar.attach(this, { pilotState() }) { a -> when (a) { "next" -> session?.player?.seekToNext(); "prev" -> session?.player?.seekToPrevious(); "stop" -> halt(); "start" -> last()?.let { begin(it, true) }; "dodge" -> dodge?.press() } }
        player.addListener(object : Player.Listener { override fun onEvents(p: Player, e: Player.Events) { FloatBar.refresh(); faceSoon() } })
        player.addListener(object : Player.Listener {
            override fun onIsPlayingChanged(on: Boolean) { counted(); if (on) heardOn = try { JSONObject(stationJson) } catch (e: org.json.JSONException) { null } }
        })
        main.postDelayed(count, 30_000); loudness = { gain(it) }; faceSoon()
        Recorder.rescue(this)
        player.addListener(object : Player.Listener { // nagranie kończy się razem ze słuchaniem stacji, ale nie przy chwilowym braku zasięgu
            override fun onMediaItemTransition(item: MediaItem?, reason: Int) { Recorder.stop(); tune(); fx.fresh(); dodge?.moved(try { JSONObject(stationJson).optString("id") } catch (e: org.json.JSONException) { "" }) }
            override fun onPlayWhenReadyChanged(on: Boolean, reason: Int) { if (!on) Recorder.stop() }
            override fun onPlaybackStateChanged(state: Int) { if (state == Player.STATE_IDLE && recovery?.active != true) Recorder.ended() }
        })
        stopPlayback = { halt() }
        tune(); onSound = { tune() }
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val stepper = object : ForwardingPlayer(player) {
            override fun getAvailableCommands(): Player.Commands = super.getAvailableCommands().buildUpon()
                .addAll(Player.COMMAND_SEEK_TO_NEXT, Player.COMMAND_SEEK_TO_PREVIOUS, Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM, Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM).build()
            override fun isCommandAvailable(command: Int): Boolean =
                command == Player.COMMAND_SEEK_TO_NEXT || command == Player.COMMAND_SEEK_TO_PREVIOUS ||
                command == Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM || command == Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM ||
                super.isCommandAvailable(command)
            override fun stop() { halt() }
            override fun setVolume(v: Float) { chosenVolume = v; super.setVolume(v * gain) }
            override fun seekToNext() { val f = onStep; if (f != null) f(1) else stepNative(1) }
            override fun seekToNextMediaItem() { seekToNext() }
            override fun seekToPrevious() { val f = onStep; if (f != null) f(-1) else stepNative(-1) }
            override fun seekToPreviousMediaItem() { seekToPrevious() }
        }
        session = MediaLibrarySession.Builder(this, stepper, libCallback).setSessionActivity(open).build()
        onList = { k ->
            if (k == "favs" || k == "dirs") {
                session?.notifyChildrenChanged("favs", favItems().size.coerceAtLeast(1), null)
                shown.toList().forEach { session?.notifyChildrenChanged(it, inDir(it.removePrefix(DIR)).size.coerceAtLeast(1), null) }
            } else session?.notifyChildrenChanged(k, stations(k).size.coerceAtLeast(1), null)
        }
        Telepilot.attach(this, ::pilot)
        Telepilot.onWant = { on -> main.post { if (session != null) { if (on) arm(); if (on && quiet()) standby(true) else restand() } } }
    }

    @Volatile private var cellular = false
    /** Zasięg wrócił: łączymy się od razu, nie czekając na kolejną próbę. */
    private val network = object : android.net.ConnectivityManager.NetworkCallback() {
        private var valid = false
        private var last: android.net.Network? = null
        /** Inna sieć (np. z Wi-Fi na kartę SIM): stare połączenia na niej nie zadziałają. */
        override fun onAvailable(n: android.net.Network) { if (last != null && last != n) Link.changed.incrementAndGet(); last = n }
        override fun onLost(n: android.net.Network) { valid = false }
        override fun onCapabilitiesChanged(n: android.net.Network, c: android.net.NetworkCapabilities) {
            val v = c.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED); val back = v && !valid; valid = v
            cellular = c.hasTransport(android.net.NetworkCapabilities.TRANSPORT_CELLULAR)
            if (back) timer.post { recovery?.networkBack(); if (popularFailed) onList?.invoke("popular") }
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
        counted(); main.removeCallbacks(count); main.removeCallbacks(showFace); loudness = null; face = null; RadioWidget.refresh(this)
        Telepilot.detach(); FloatBar.detach(); dodge?.release(); dodge = null; dodgeState = "{}"
        timer.removeCallbacksAndMessages(null); stopPlayback = null; onList = null; SavedSongs.onChange = null; main.removeCallbacks(showHeart); main.removeCallbacks(rest); order++; work.shutdown()
        try { (getSystemService(CONNECTIVITY_SERVICE) as android.net.ConnectivityManager).unregisterNetworkCallback(network) } catch (e: Exception) { /* nie było zgłoszone */ }
        recovery?.release(); recovery = null; reserve?.release(); reserve = null; Recorder.ended()
        session?.run { player.release(); release() }
        basePlayer = null; onSound = null
        session = null
        super.onDestroy()
    }
}
