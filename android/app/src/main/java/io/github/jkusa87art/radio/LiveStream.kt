@file:androidx.annotation.OptIn(markerClass = [androidx.media3.common.util.UnstableApi::class])

package io.github.jkusa87art.radio

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.HttpDataSource
import androidx.media3.datasource.TransferListener
import java.io.IOException
import java.io.InterruptedIOException

/** Czyta strumień stacji i po zerwaniu połączenia sam łączy się ponownie, a odtwarzacz w tym czasie gra z zapasu.
 *  Pilnuje położenia tytułów wplecionych w dźwięk (co metaInt bajtów), żeby po przerwie nie trafiły do głośnika. */
internal class LiveReader(
    private val open: () -> Conn,
    private val sleep: (Long) -> Unit = { Thread.sleep(it) },
    private val now: () -> Long = { SystemClock.elapsedRealtime() },
    private val maxOutageMs: Long = 60 * 60_000L,
    /** Sam dźwięk (bez tytułów) dla nagrywania. */
    private val tap: ((ByteArray, Int, Int) -> Unit)? = null,
) {
    interface Conn {
        val metaInt: Int
        val icy: Boolean
        fun read(b: ByteArray, off: Int, len: Int): Int
        fun close()
    }
    /** Serwer odpowiedział, ale odmówił (np. 404). */
    class Refused(cause: IOException) : IOException(cause)

    private var conn: Conn? = null
    private var metaInt = 0
    private var audioLeft = 0
    private var metaLeft = 0
    private var filler = 0
    private var openedAt = 0L
    private var delivered = 0L
    private var progressAt = 0L
    private var attempts = 0
    private var refused = 0
    private var held: ByteArray? = null
    private var heldAt = 0
    private var hold = 0
    private var holdUntil = 0L

    fun start(first: Conn, holdBytes: Int = 0, holdMs: Long = 0) {
        conn = first; metaInt = first.metaInt; audioLeft = metaInt; openedAt = now(); progressAt = openedAt
        hold = holdBytes; holdUntil = openedAt + holdMs
    }

    fun read(b: ByteArray, off: Int, len: Int): Int {
        if (len == 0) return 0
        if (hold > 0) fill()
        val h = held
        if (h != null) {
            val n = minOf(len, h.size - heldAt)
            System.arraycopy(h, heldAt, b, off, n); heldAt += n
            if (heldAt >= h.size) held = null
            return n
        }
        return next(b, off, len)
    }

    /** Większy zapas: zanim odtwarzacz dostanie pierwszy dźwięk, zbieramy go na zadany czas. */
    private fun fill() {
        val out = java.io.ByteArrayOutputStream(hold); val b = ByteArray(8192)
        while (out.size() < hold && now() < holdUntil) { val n = next(b, 0, b.size); if (n < 0) break; out.write(b, 0, n) }
        hold = 0
        if (out.size() > 0) { held = out.toByteArray(); heldAt = 0 }
    }

    private fun next(b: ByteArray, off: Int, len: Int): Int {
        while (true) {
            if (filler > 0) { // przerwany tytuł dopełniamy zerami, odtwarzacz go pominie
                val n = minOf(len, filler); java.util.Arrays.fill(b, off, off + n, 0); filler -= n; consume(b, off, n); return n
            }
            val c = conn ?: connect()
            val n = try { c.read(b, off, len) } catch (e: InterruptedIOException) { if (Thread.currentThread().isInterrupted) throw e; drop(); continue } catch (e: IOException) { drop(); continue }
            if (n < 0) { if (!c.icy && now() - openedAt < 10_000) return -1; drop(); continue }
            if (n == 0) continue
            consume(b, off, n); delivered += n
            if (delivered > 16_384) { attempts = 0; refused = 0; progressAt = now() }
            return n
        }
    }

    private fun drop() { try { conn?.close() } catch (_: Exception) { }; conn = null; filler = metaLeft }

    private fun connect(): Conn {
        while (true) {
            if (now() - progressAt > maxOutageMs) throw IOException("stream lost")
            val wait = minOf(3000L, 400L * attempts); attempts++
            if (wait > 0) try { sleep(wait) } catch (e: InterruptedException) { Thread.currentThread().interrupt(); throw InterruptedIOException() }
            var c: Conn? = null
            try {
                c = open()
                if (c.metaInt != metaInt) { refused = 99; throw Refused(IOException("stream changed")) }
                var skip = if (metaInt > 0) metaInt - audioLeft else 0; val t = ByteArray(4096)
                while (skip > 0) { val n = c.read(t, 0, minOf(skip, t.size)); if (n < 0) throw IOException("end"); skip -= n }
                conn = c; openedAt = now(); delivered = 0; return c
            } catch (e: IOException) {
                try { c?.close() } catch (_: Exception) { }
                if (Thread.currentThread().isInterrupted) throw InterruptedIOException()
                if (e is Refused && ++refused >= 8) throw e
            }
        }
    }

    private fun consume(b: ByteArray, start: Int, count: Int) {
        if (metaInt <= 0) { tap?.invoke(b, start, count); return }
        var off = start; var n = count
        while (n > 0) {
            if (metaLeft > 0) { val k = minOf(n, metaLeft); metaLeft -= k; off += k; n -= k; if (metaLeft == 0) audioLeft = metaInt }
            else if (audioLeft > 0) { val k = minOf(n, audioLeft); tap?.invoke(b, off, k); audioLeft -= k; off += k; n -= k }
            else { metaLeft = (b[off].toInt() and 255) * 16; off++; n--; if (metaLeft == 0) audioLeft = metaInt }
        }
    }

    fun close() { val c = conn; conn = null; held = null; c?.close() }
}

/** Źródło danych odtwarzacza: strumienie MP3/AAC na żywo przechodzą przez LiveReader, cała reszta (HLS, pliki) bez zmian. */
internal class LiveDataSource(private val factory: DataSource.Factory, private val reserveMs: () -> Int) : DataSource {
    class Factory(private val http: DataSource.Factory, private val reserveMs: () -> Int) : DataSource.Factory {
        override fun createDataSource(): DataSource = LiveDataSource(http, reserveMs)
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
            val rate = (Regex("\\d+").find(header(headers, "icy-br"))?.value?.toIntOrNull() ?: 128).coerceIn(32, 320); val ms = reserveMs()
            val rec = Recorder.opened(spec.uri.toString(), header(headers, "Content-Type"), Regex("\\d+").find(header(headers, "icy-br"))?.value?.toIntOrNull() ?: 0)
            reader = LiveReader({
                val n = create()
                try { n.open(spec) } catch (e: HttpDataSource.InvalidResponseCodeException) { closeQuietly(n); throw LiveReader.Refused(e) } catch (e: IOException) { closeQuietly(n); throw e }
                HttpConn(n)
            }, tap = { b, off, n -> Recorder.feed(rec, b, off, n) }).also { it.start(HttpConn(d), rate * 125 * (ms / 1000), ms * 3L / 2) }
        }
        return length
    }
    private fun closeQuietly(d: DataSource) { try { d.close() } catch (_: Exception) { } }
    override fun read(b: ByteArray, off: Int, len: Int): Int = reader?.read(b, off, len) ?: plain!!.read(b, off, len)
    override fun getUri(): Uri? = address
    override fun getResponseHeaders(): Map<String, List<String>> = headers
    override fun close() { val r = reader; val p = plain; reader = null; plain = null; address = null; if (r != null) r.close() else p?.close() }
}

/** Gdy odtwarzacz mimo to się podda (np. start bez zasięgu, stacje HLS), uruchamia tę samą stację ponownie, aż zagra albo użytkownik ją zatrzyma. */
internal class Recovery(private val player: Player, private val reserveMs: () -> Int = { 0 }, private val stuckMs: Long = 15_000L, private val online: () -> Boolean) : Player.Listener {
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
    private val guard = object : Runnable { override fun run() {
        val t = SystemClock.elapsedRealtime(); val waits = player.playWhenReady && player.mediaItemCount > 0 && played && player.playbackState == Player.STATE_BUFFERING
        if (!waits) quiet = 0L else if (quiet == 0L) quiet = t else if (t - quiet > stuckMs + reserveMs() * 3L / 2) restart()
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
        if (!player.playWhenReady || player.mediaItemCount == 0 || player.isPlaying) return
        if (active || played && player.playbackState == Player.STATE_BUFFERING) { tries = 0; restart() }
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
