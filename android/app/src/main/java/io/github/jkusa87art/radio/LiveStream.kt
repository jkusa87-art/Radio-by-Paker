@file:androidx.annotation.OptIn(markerClass = [androidx.media3.common.util.UnstableApi::class])

package io.github.jkusa87art.radio

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.HttpDataSource
import androidx.media3.datasource.TransferListener
import java.io.IOException

/** Źródło danych odtwarzacza: strumienie MP3/AAC na żywo przechodzą przez LiveReader, cała reszta (HLS, pliki) bez zmian. */
internal class LiveDataSource(private val factory: DataSource.Factory) : DataSource {
    class Factory(private val http: DataSource.Factory) : DataSource.Factory {
        override fun createDataSource(): DataSource = LiveDataSource(http)
    }
    private val listeners = ArrayList<TransferListener>()
    private var plain: DataSource? = null
    private var reader: LiveReader? = null
    private var headers: Map<String, List<String>> = emptyMap()
    private var address: Uri? = null

    private fun create(): DataSource { val d = factory.createDataSource(); listeners.forEach { d.addTransferListener(it) }; return d }
    private fun header(h: Map<String, List<String>>, k: String): String = h.entries.firstOrNull { it.key.equals(k, true) }?.value?.firstOrNull() ?: ""
    private inner class HttpConn(val d: DataSource) : LiveReader.Conn {
        override val metaInt = header(d.responseHeaders, "icy-metaint").trim().toIntOrNull() ?: 0
        override val icy = d.responseHeaders.keys.any { it.startsWith("icy-", true) }
        override fun read(b: ByteArray, off: Int, len: Int) = d.read(b, off, len)
        override fun close() = d.close()
    }

    override fun addTransferListener(l: TransferListener) { listeners.add(l); plain?.addTransferListener(l) }
    override fun open(spec: DataSpec): Long {
        val d = create(); plain = d
        val length = d.open(spec)
        headers = d.responseHeaders; address = d.uri
        val live = length == C.LENGTH_UNSET.toLong() && spec.position == 0L && spec.httpRequestHeaders.keys.any { it.equals("Icy-MetaData", true) } &&
            Regex("audio/(mpeg|mp3|aac|aacp|x-aac|x-mpeg)\\b", RegexOption.IGNORE_CASE).containsMatchIn(header(headers, "Content-Type"))
        if (live) {
            val rec = Recorder.opened(spec.uri.toString(), header(headers, "Content-Type"), Regex("\\d+").find(header(headers, "icy-br"))?.value?.toIntOrNull() ?: 0)
            reader = LiveReader({
                val n = factory.createDataSource() // bez słuchaczy: zapasowe połączenia otwierają się w innych wątkach
                try { n.open(spec) } catch (e: HttpDataSource.InvalidResponseCodeException) { closeQuietly(n); throw LiveReader.Refused(e) } catch (e: IOException) { closeQuietly(n); throw e }
                HttpConn(n)
            }, tap = { b, off, n -> Recorder.feed(rec, b, off, n) }).also { it.start(HttpConn(d)) }
            Link.live.incrementAndGet()
        }
        return length
    }
    private fun closeQuietly(d: DataSource) { try { d.close() } catch (_: Exception) { } }
    override fun read(b: ByteArray, off: Int, len: Int): Int = reader?.read(b, off, len) ?: plain!!.read(b, off, len)
    override fun getUri(): Uri? = address
    override fun getResponseHeaders(): Map<String, List<String>> = headers
    override fun close() { val r = reader; val p = plain; reader = null; plain = null; address = null; if (r != null) { Link.live.decrementAndGet(); r.close() } else p?.close() }
}

/** Gdy odtwarzacz mimo to się podda (np. start bez zasięgu, stacje HLS), uruchamia tę samą stację ponownie, aż zagra albo użytkownik ją zatrzyma. */
internal class Recovery(private val player: Player, private val stuckMs: Long = 15_000L, private val online: () -> Boolean) : Player.Listener {
    @Volatile var active = false
        private set
    private val main = Handler(Looper.getMainLooper())
    private var played = false
    private var tries = 0
    private var since = 0L
    private val again = Runnable {
        if (player.playWhenReady && player.mediaItemCount > 0) { player.seekToDefaultPosition(); player.prepare() } else reset()
    }
    /** Strażnik: stacja, która już grała, stoi za długo w ciszy (np. próba połączenia utknęła w martwej sieci) – zaczynamy ją od nowa. */
    private var quiet = 0L
    private var had = 0L
    private val guard = object : Runnable { override fun run() {
        val t = SystemClock.elapsedRealtime(); val waits = player.playWhenReady && player.mediaItemCount > 0 && played && player.playbackState == Player.STATE_BUFFERING
        // dźwięk przybywa, choćby powoli: nie wolno go wyrzucać i zaczynać od zera
        val has = player.totalBufferedDuration; val grows = has > had; had = has
        if (!waits) quiet = 0L else if (quiet == 0L || grows) quiet = t else if (t - quiet > stuckMs) restart()
        main.postDelayed(this, 1000)
    } }
    init { main.postDelayed(guard, 1000) }
    private fun restart() {
        val t = SystemClock.elapsedRealtime(); if (since == 0L) since = t
        if (t - since > 60 * 60_000L) return
        android.util.Log.i("RadioPaker", "station restarted"); quiet = 0L; active = true
        player.stop(); main.removeCallbacks(again); main.post(again)
    }
    fun networkBack() {
        Link.changed.incrementAndGet()
        if (!player.playWhenReady || player.mediaItemCount == 0 || player.isPlaying) return
        // strumień na żywo sam otwiera nowe połączenie (Link.changed), a to, co już pobrał, zostaje
        if (active || played && player.playbackState == Player.STATE_BUFFERING && Link.live.get() == 0) { tries = 0; restart() }
    }
    fun reset() { main.removeCallbacks(again); active = false; tries = 0; since = 0 }
    fun release() { reset(); main.removeCallbacks(guard); player.removeListener(this) }

    override fun onMediaItemTransition(item: MediaItem?, reason: Int) { reset(); played = false }
    override fun onPlayWhenReadyChanged(on: Boolean, reason: Int) { if (!on) reset() }
    override fun onIsPlayingChanged(on: Boolean) { if (on) { played = true; reset() } }
    override fun onPlaybackStateChanged(state: Int) {
        // stacja nadaje bez końca, więc „koniec” oznacza zerwane połączenie
        if (state == Player.STATE_ENDED && played && player.playWhenReady && player.duration == C.TIME_UNSET) { if (retry(1000)) player.stop() }
        else if (state == Player.STATE_IDLE && player.playerError == null && !active) reset()
    }
    override fun onPlayerError(e: PlaybackException) {
        if (!player.playWhenReady || player.mediaItemCount == 0) return reset()
        val net = e.errorCode in listOf(PlaybackException.ERROR_CODE_IO_UNSPECIFIED, PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED, PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT)
        // stacja już grała: sieć w trasie potrafi zwracać różne błędy, więc próbujemy długo, zamiast ją wyłączać
        val ok = if (played) net || e.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW || tries < 8 || SystemClock.elapsedRealtime() - since < 10 * 60_000L else net && (!online() || since == 0L || SystemClock.elapsedRealtime() - since < 30_000)
        if (!ok || !retry(minOf(3000L, 500L + 500L * tries))) reset()
    }
    private fun retry(delay: Long): Boolean {
        val t = SystemClock.elapsedRealtime(); if (since == 0L) since = t
        if (t - since > 60 * 60_000L) return false
        active = true; tries++; main.removeCallbacks(again); main.postDelayed(again, delay); return true
    }
}

/** Zapas dźwięku rośnie w trakcie słuchania: w trasie stacja gra do 2% wolniej, aż zbierze się zapas na dziury w zasięgu. Potem wraca zwykłe tempo.
 *  Stacja nadaje na żywo, więc inaczej zapasu nie da się powiększyć bez czekania w ciszy.
 *  Nagłe zwolnienie słychać, zwłaszcza zaraz po zmianie stacji. Dlatego nowa stacja zaczyna w zwykłym tempie, a zmienia się ono dopiero po chwili i po pół procenta. */
internal class Reserve(private val player: Player, private val calmMs: Long = 20_000, private val stepMs: Long = 6_000, private val targetMs: () -> Long, private val travelling: () -> Boolean) {
    private val main = Handler(Looper.getMainLooper())
    private var slow = false
    private var level = 0
    private var played = 0L
    private var held = 0L
    private val newStation = object : Player.Listener { override fun onMediaItemTransition(item: androidx.media3.common.MediaItem?, reason: Int) { slow = false; played = 0; held = 0; level = 0; apply() } }
    private val step = object : Runnable { override fun run() {
        if (player.isPlaying) {
            played += TICK; held += TICK
            val target = targetMs(); val has = player.totalBufferedDuration
            slow = Link.live.get() > 0 && played >= calmMs && travelling() && has < (if (slow) target else target - 5_000)
            val want = if (slow) STEPS else 0
            if (level != want && held >= stepMs) { level += if (want > level) 1 else -1; held = 0; apply() }
        }
        main.postDelayed(this, TICK)
    } }
    private fun apply() { val v = 1f - level * STEP; if (player.playbackParameters.speed != v) player.playbackParameters = PlaybackParameters(v, v) }
    init { player.addListener(newStation); main.postDelayed(step, TICK) }
    fun release() { main.removeCallbacks(step); player.removeListener(newStation) }
    companion object { const val STEP = 0.005f; const val STEPS = 4; const val SPEED = 1f - STEPS * STEP; private const val TICK = 1000L }
}

/** Kiedy zacząć grać: krótko po włączeniu stacji, a po przerwie w zasięgu – gdy zbierze się rozsądny zapas albo gdy dłużej nie ma na co czekać. */
internal class StartRule(private val bigReserve: () -> Boolean, private val now: () -> Long = { SystemClock.elapsedRealtime() }) {
    private var since = 0L
    private var asked = 0L
    fun ready(bufferedMs: Long, again: Boolean): Boolean {
        val t = now(); if (since == 0L || t - asked > 3_000) since = t
        asked = t; val waited = t - since
        val ok = if (bigReserve()) bufferedMs >= 12_000 || bufferedMs >= 3_000 && waited >= 8_000
            else if (again) bufferedMs >= 5_000 || bufferedMs >= 2_500 && waited >= 3_000 else bufferedMs >= 2_500
        if (ok) since = 0L
        return ok
    }
}
