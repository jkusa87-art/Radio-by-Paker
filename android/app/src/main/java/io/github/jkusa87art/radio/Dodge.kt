@file:androidx.annotation.OptIn(markerClass = [androidx.media3.common.util.UnstableApi::class])

package io.github.jkusa87art.radio

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.DefaultHttpDataSource
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.Callable
import java.util.concurrent.ExecutorCompletionService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * „Ucieknij od reklam”: szuka wśród ulubionych stacji, na której leci piosenka, włącza ją, a po trzech minutach wraca.
 * O tym, co leci, mówi sama stacja: z każdej czytamy tylko początek strumienia z wykonawcą i tytułem.
 * Działa w usłudze radia, więc także przy wygaszonym ekranie i z paska nad mapą. Poza czytaniem stacji wszystko dzieje się w głównym wątku.
 */
internal class Dodge(private val agent: String, private val now: () -> JSONObject?, private val favs: () -> List<JSONObject>, private val wanted: () -> Boolean, private val silent: () -> Boolean, private val play: (JSONObject) -> Unit, private val changed: (String) -> Unit) {
    private val main = Handler(Looper.getMainLooper())
    private var from: JSONObject? = null
    private var to = ""
    private var last = ""
    private var start = ""
    private var turn = 0
    private var noneAt = 0L
    var busy = false
        private set
    /** Nazwa stacji, na którą wrócimy; pusta, gdy nie uciekamy. */
    val back: String get() = from?.optString("name").orEmpty()
    /** Przed chwilą nie znaleźliśmy żadnej piosenki. */
    val none: Boolean get() = noneAt > 0 && SystemClock.elapsedRealtime() - noneAt < NOTE_MS
    private fun others(id: String): List<JSONObject> {
        val l = favs(); val i = l.indexOfFirst { it.optString("id") == last }
        return (l.drop(i + 1) + l.take(i + 1)).filter { it.optString("id") != id && !HLS.containsMatchIn(it.optString("url")) }.take(24)
    }
    fun possible(): Boolean = from != null || wanted() && others(now()?.optString("id").orEmpty()).isNotEmpty()
    fun state(): JSONObject = JSONObject().put("back", back).put("busy", busy)

    fun press() { if (from != null) home() else if (!busy) hunt() }
    private fun home() { val s = from ?: return; val on = wanted(); clear(); if (on) play(s); changed("") }
    private fun clear() { turn++; main.removeCallbacks(homeward); main.removeCallbacks(check); from = null; to = ""; busy = false }
    /** Ktoś zatrzymał radio albo sam wybrał stację: nie ma dokąd wracać. */
    fun off() { if (from == null && !busy) return; clear(); changed("") }
    /** Odtwarzacz dostał stację [id]. */
    fun moved(id: String) { if (from != null && id != to || busy && id != start) off() }

    private val homeward = Runnable { home() }
    /** Stacja, na którą uciekliśmy, nie gra: wracamy od razu. */
    private val check = Runnable { if (from != null && wanted() && silent()) home() }
    private fun hunt() {
        val cur = now() ?: return; if (!wanted()) return
        start = cur.optString("id"); val list = others(start); val n = ++turn; busy = true; noneAt = 0; changed("")
        Thread {
            val pool = Executors.newFixedThreadPool(4); val done = ExecutorCompletionService<JSONObject?>(pool); val end = SystemClock.elapsedRealtime() + 12_000; var hit: JSONObject? = null
            try {
                list.forEach { s -> done.submit(Callable { if (SongTitles.isSong(title(s.optString("url"), s.optString("cc")), s.optString("name"))) s else null }) }
                for (i in list.indices) { val f = done.poll(maxOf(1L, end - SystemClock.elapsedRealtime()), TimeUnit.MILLISECONDS) ?: break; hit = try { f.get() } catch (e: java.util.concurrent.ExecutionException) { null }; if (hit != null) break }
            } catch (e: InterruptedException) { /* bez wyniku */ } finally { pool.shutdownNow() }
            val s = hit
            main.post {
                if (n != turn) return@post
                busy = false
                if (s == null || !wanted()) { noneAt = SystemClock.elapsedRealtime(); changed("none"); main.postDelayed({ changed("") }, NOTE_MS + 50); return@post }
                from = cur; to = s.optString("id"); last = to
                main.postDelayed(homeward, stayMs); main.postDelayed(check, 12_000)
                play(s); changed("go")
            }
        }.start()
    }
    /** Pierwszy napis ze strumienia stacji; niektóre zaczynają od pustego. */
    private fun title(url: String, cc: String): String {
        val d = DefaultHttpDataSource.Factory().setUserAgent(agent).setAllowCrossProtocolRedirects(false).setConnectTimeoutMs(5_000).setReadTimeoutMs(5_000).createDataSource()
        try {
            d.open(DataSpec.Builder().setUri(Uri.parse(url)).setHttpRequestHeaders(mapOf("Icy-MetaData" to "1")).build())
            val gap = d.responseHeaders.entries.firstOrNull { it.key.equals("icy-metaint", true) }?.value?.firstOrNull()?.trim()?.toIntOrNull() ?: return ""
            if (gap !in 1..512_000) return ""
            val b = ByteArray(maxOf(gap, 255 * 16))
            fun fill(n: Int) { var at = 0; while (at < n) { val r = d.read(b, at, n - at); if (r < 0) throw IOException("end"); at += r } }
            for (i in 0 until if (gap > 64_000) 1 else 3) { fill(gap); fill(1); val n = (b[0].toInt() and 255) * 16; if (n > 0) { fill(n); return SongTitles.tidy(SongTitles.fromIcy(b.copyOf(n), cc).orEmpty()) } }
            return ""
        } finally { try { d.close() } catch (e: IOException) { /* już zamknięte */ } }
    }
    fun release() { clear(); main.removeCallbacksAndMessages(null) }
    companion object {
        /** Po jakim czasie radio wraca; test go skraca. */
        @Volatile var stayMs = 180_000L
        private const val NOTE_MS = 4_000L
        private val HLS = Regex("\\.m3u8(\\?|$)", RegexOption.IGNORE_CASE)
    }
}
