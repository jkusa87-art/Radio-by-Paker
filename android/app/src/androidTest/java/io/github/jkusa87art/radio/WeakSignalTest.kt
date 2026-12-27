@file:androidx.annotation.OptIn(markerClass = [androidx.media3.common.util.UnstableApi::class])

package io.github.jkusa87art.radio

import android.os.SystemClock
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

/** Słaby zasięg: zerwane i wstrzymane połączenie, start bez zasięgu. Serwer próbny działa w samym teście. */
@RunWith(AndroidJUnit4::class)
class WeakSignalTest {
    private val inst = InstrumentationRegistry.getInstrumentation()

    /** Stacja próbna: na początku wysyła kilka sekund od razu, potem gra w czasie rzeczywistym. */
    internal class Station(val sound: ByteArray, port: Int = 0) {
        @Volatile var up = true
        @Volatile var frozen = false
        val opened = AtomicInteger()
        private val server = ServerSocket(port, 50, InetAddress.getByName("127.0.0.1"))
        val port = server.localPort
        private val clients = CopyOnWriteArrayList<Socket>()
        init { thread(isDaemon = true) { try { while (true) { val s = server.accept(); if (!up) s.close() else { clients.add(s); thread(isDaemon = true) { try { serve(s) } catch (_: Exception) { } } } } } catch (_: Exception) { } } }
        fun cut() { clients.forEach { try { it.setSoLinger(true, 0); it.close() } catch (_: Exception) { } }; clients.clear() }
        fun close() { up = false; cut(); server.close() }
        private fun serve(s: Socket) {
            val r = s.getInputStream().bufferedReader(); while (true) { val l = r.readLine() ?: return; if (l.isEmpty()) break }
            opened.incrementAndGet(); val o = s.getOutputStream(); val meta = 4000
            o.write("HTTP/1.0 200 OK\r\nContent-Type: audio/mpeg\r\nicy-name: Test\r\nicy-br: 64\r\nicy-metaint: $meta\r\n\r\n".toByteArray())
            val t0 = SystemClock.elapsedRealtime(); var at = 0; val title = "StreamTitle='Paker - Test';".toByteArray().copyOf(32)
            while (up) {
                while (frozen) Thread.sleep(50)
                if (at > 4 * 8000 + (SystemClock.elapsedRealtime() - t0) * 8) { Thread.sleep(30); continue }
                val b = ByteArray(meta) { sound[(at + it) % sound.size] }; o.write(b); at += meta; o.write(2); o.write(title); o.flush()
            }
        }
    }
    private fun <T> main(f: () -> T): T { var r: T? = null; inst.runOnMainSync { r = f() }; @Suppress("UNCHECKED_CAST") return r as T }
    private fun waitFor(ms: Long, what: String, f: () -> Boolean) { val end = SystemClock.elapsedRealtime() + ms; while (SystemClock.elapsedRealtime() < end) { if (main(f)) return; Thread.sleep(100) }; throw AssertionError(what) }
    private fun sound() = inst.context.assets.open("ton.mp3").use { it.readBytes() }

    private class Watch : Player.Listener { val errors = CopyOnWriteArrayList<String>(); val titles = CopyOnWriteArrayList<String>()
        override fun onPlayerError(e: PlaybackException) { errors.add(e.errorCodeName) }
        override fun onMediaMetadataChanged(m: androidx.media3.common.MediaMetadata) { m.title?.let { titles.add(it.toString()) } } }

    private fun run(port: Int, reserve: Int, online: () -> Boolean, body: (ExoPlayer, Watch, Recovery) -> Unit) {
        val w = Watch(); lateinit var r: Recovery
        val p = main { PlaybackService.buildPlayer(inst.targetContext) { reserve }.also { r = Recovery(it, { reserve }, online = online); it.addListener(r); it.addListener(w); it.volume = 0f; it.setMediaItem(MediaItem.fromUri("http://127.0.0.1:$port/radio")); it.prepare(); it.play() } }
        try { body(p, w, r) } finally { main { r.release(); p.release() } }
    }

    @Test fun shortBreakPlaysFromReserve() { // zerwanie na 2 s: gra z zapasu, bez błędu
        val s = Station(sound()); run(s.port, 0, { true }) { p, w, _ ->
            waitFor(15_000, "start") { p.isPlaying && p.currentPosition > 500 }
            s.up = false; s.cut(); Thread.sleep(2000); assertTrue("gra z zapasu", main { p.isPlaying }); s.up = true
            waitFor(10_000, "nowe połączenie") { s.opened.get() >= 2 }
            val at = main { p.currentPosition }; waitFor(15_000, "gra dalej") { p.isPlaying && p.currentPosition > at + 6000 }
            assertEquals(emptyList<String>(), w.errors.toList()); assertTrue("tytuły: ${w.titles}", w.titles.isNotEmpty() && w.titles.all { it == "Paker - Test" })
        }; s.close()
    }
    @Test fun longBreakResumesAlone() { // 25 s bez zasięgu: cisza, potem ta sama stacja sama wraca
        val s = Station(sound()); run(s.port, 0, { false }) { p, w, _ ->
            waitFor(15_000, "start") { p.isPlaying }
            s.up = false; s.cut(); Thread.sleep(25_000); assertTrue(main { p.playWhenReady && !p.isPlaying }); s.up = true
            waitFor(20_000, "powrót po długiej przerwie: ${w.errors}") { p.isPlaying }
        }; s.close()
    }
    @Test fun frozenConnectionIsReplaced() { // połączenie wisi bez danych
        val s = Station(sound()); run(s.port, 0, { true }) { p, w, _ ->
            waitFor(15_000, "start") { p.isPlaying }
            s.frozen = true; Thread.sleep(20_000); s.frozen = false; s.cut()
            waitFor(20_000, "powrót po zawieszeniu: ${w.errors}") { p.isPlaying }
        }; s.close()
    }
    @Test fun stuckStationIsRestarted() { // próba połączenia utknęła: strażnik zaczyna stację od nowa
        val s = Station(sound()); run(s.port, 0, { true }) { p, w, _ ->
            waitFor(15_000, "start") { p.isPlaying }; s.frozen = true; s.cut(); waitFor(40_000, "cisza") { !p.isPlaying }; val n = s.opened.get()
            waitFor(60_000, "nowe próby mimo zawieszonego serwera") { s.opened.get() >= n + 2 }; s.frozen = false
            waitFor(25_000, "powrót: ${w.errors}") { p.isPlaying }
        }; s.close()
    }
    @Test fun networkBackReconnectsAtOnce() {
        val s = Station(sound()); run(s.port, 0, { true }) { p, _, r ->
            waitFor(15_000, "start") { p.isPlaying }; s.up = false; s.cut(); waitFor(40_000, "cisza") { !p.isPlaying }; Thread.sleep(6000); s.up = true; main { r.networkBack() }
            waitFor(5_000, "powrót zaraz po zasięgu") { p.isPlaying }
        }; s.close()
    }
    @Test fun startsWhenSignalComesBack() { // włączone bez zasięgu
        val hold = ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")); val port = hold.localPort; hold.close()
        run(port, 0, { false }) { p, _, r ->
            Thread.sleep(12_000); assertTrue("czeka na zasięg", r.active || main { p.playbackState == Player.STATE_BUFFERING })
            val s = Station(sound(), port); waitFor(20_000, "start po powrocie zasięgu") { p.isPlaying }; s.close()
        }
    }
    @Test fun deadStationGivesUp() { // zasięg jest, a stacja nie działa: błąd zamiast czekania bez końca
        val hold = ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")); val port = hold.localPort; hold.close()
        run(port, 0, { true }) { p, w, r -> waitFor(60_000, "poddaje się") { p.playbackState == Player.STATE_IDLE && w.errors.isNotEmpty() && !r.active } }
    }
    @Test fun reserveIsBigger() {
        val s = Station(sound()); run(s.port, 10_000, { true }) { p, _, _ -> waitFor(30_000, "start") { p.isPlaying }; val b = main { p.totalBufferedDuration }; assertTrue("zapas $b ms", b > 8500) }; s.close()
    }
    @Test fun stopEndsReconnecting() {
        val s = Station(sound()); run(s.port, 0, { true }) { p, _, r ->
            waitFor(15_000, "start") { p.isPlaying }; s.up = false; s.cut(); Thread.sleep(1500); main { p.stop(); p.clearMediaItems() }; s.up = true; val n = s.opened.get(); Thread.sleep(5000)
            assertEquals(n, s.opened.get()); assertTrue(!r.active)
        }; s.close()
    }

    /** Tytuły nie mieszają się z dźwiękiem niezależnie od miejsca zerwania. */
    @Test fun titlesStayAligned() {
        val meta = 50; val title = "StreamTitle='x';".toByteArray() // 16 bajtów
        fun stream(): ByteArray { val o = ByteArrayOutputStream(); repeat(40) { o.write(ByteArray(meta) { 7 }); if (it % 3 == 0) { o.write(1); o.write(title) } else o.write(0) }; return o.toByteArray() }
        for (cut in 1..260) {
            var opens = 0
            class C(val end: Int) : LiveReader.Conn { val d = stream(); var at = 0; override val metaInt = meta; override val icy = true; override fun close() {}
                override fun read(b: ByteArray, off: Int, len: Int): Int { if (at >= end) throw IOException("cut"); val n = minOf(len, 13, end - at); System.arraycopy(d, at, b, off, n); at += n; return n } }
            var t = 0L; val r = LiveReader({ opens++; if (opens % 2 == 1) throw IOException("brak zasięgu"); C(d(opens, cut)) }, { t += it }, { t }); r.start(C(cut))
            val out = ByteArrayOutputStream(); val b = ByteArray(64); while (out.size() < 1500) { val n = r.read(b, 0, 64); out.write(b, 0, n) }
            val a = out.toByteArray(); var i = 0; val audio = ByteArrayOutputStream()
            while (i + meta < a.size) { audio.write(a, i, meta); i += meta; i += 1 + a[i] * 16 }
            assertArrayEquals("zerwanie po $cut", ByteArray(audio.size()) { 7 }, audio.toByteArray())
        }
    }
    private fun d(opens: Int, cut: Int) = if (opens == 2) cut + 97 else 100_000
}
