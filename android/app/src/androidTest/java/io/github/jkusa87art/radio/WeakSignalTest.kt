@file:androidx.annotation.OptIn(markerClass = [androidx.media3.common.util.UnstableApi::class])

package io.github.jkusa87art.radio

import android.os.SystemClock
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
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
        private val born = SystemClock.elapsedRealtime()
        @Volatile private var muted = 0
        /** Dotychczasowe połączenia milkną bez błędu, jak po zmianie nadajnika. */
        fun mute() { muted = opened.get() }
        private val server = ServerSocket(port, 50, InetAddress.getByName("127.0.0.1"))
        val port = server.localPort
        private val clients = CopyOnWriteArrayList<Socket>()
        init { thread(isDaemon = true) { try { while (true) { val s = server.accept(); if (!up) s.close() else { clients.add(s); thread(isDaemon = true) { try { serve(s) } catch (_: Exception) { } } } } } catch (_: Exception) { } } }
        fun cut() { clients.forEach { try { it.setSoLinger(true, 0); it.close() } catch (_: Exception) { } }; clients.clear() }
        fun close() { up = false; cut(); server.close() }
        private fun serve(s: Socket) {
            val r = s.getInputStream().bufferedReader(); val ask = r.readLine() ?: return; while (true) { val l = r.readLine() ?: return; if (l.isEmpty()) break }
            opened.incrementAndGet(); val o = s.getOutputStream(); val meta = 4000
            o.write("HTTP/1.0 200 OK\r\nContent-Type: audio/mpeg\r\nicy-name: Test\r\nicy-br: 64\r\nicy-metaint: $meta\r\n\r\n".toByteArray())
            val me = opened.get(); var at = ((SystemClock.elapsedRealtime() - born) * 8).toInt() / meta * meta; val title = (if ("?reklama" in ask) "StreamTitle='Blok reklamowy';" else if ("?piosenka" in ask) "StreamTitle='Paker - Nowa piosenka';" else "StreamTitle='Paker - Test';").toByteArray().copyOf(48)
            while (up) {
                while (frozen || me <= muted) Thread.sleep(50)
                if (at > 4 * 8000 + (SystemClock.elapsedRealtime() - born) * 8) { Thread.sleep(30); continue }
                val b = ByteArray(meta) { sound[(at + it) % sound.size] }; o.write(b); at += meta; o.write(3); o.write(title); o.flush()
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
        val p = main { PlaybackService.buildPlayer(inst.targetContext) { reserve }.also { r = Recovery(it, online = online); it.addListener(r); it.addListener(w); it.volume = 0f; it.setMediaItem(MediaItem.fromUri("http://127.0.0.1:$port/radio")); it.prepare(); it.play() } }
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
    @Test fun reserveIsBigger() { // stacja daje od razu 4 s; większy zapas czeka najwyżej ok. 8 s
        val s = Station(sound()); run(s.port, 10_000, { true }) { p, _, _ -> val t = SystemClock.elapsedRealtime(); waitFor(20_000, "start") { p.isPlaying }; val b = main { p.totalBufferedDuration }; assertTrue("zapas $b ms", b > 8500); assertTrue(SystemClock.elapsedRealtime() - t < 14_000) }; s.close()
    }
    @Test fun reserveGrowsWhilePlaying() { // w trasie gra odrobinę wolniej, aż zbierze się zapas, potem w zwykłym tempie
        val s = Station(sound()); run(s.port, 0, { true }) { p, w, _ ->
            waitFor(15_000, "start") { p.isPlaying }; val far = java.util.concurrent.atomic.AtomicLong(60_000); val r = main { Reserve(p, 0, 1_000, { far.get() }) { true } }
            try {
                waitFor(10_000, "wolniej") { p.playbackParameters.speed == Reserve.SPEED }; Thread.sleep(3_000); val a = main { p.totalBufferedDuration }; Thread.sleep(25_000); val b = main { p.totalBufferedDuration }
                assertTrue("zapas $a -> $b ms", b > a + 150); far.set(1_000); waitFor(10_000, "zwykłe tempo") { p.playbackParameters.speed == 1f && p.isPlaying }; assertEquals(emptyList<String>(), w.errors.toList())
            } finally { main { r.release() } }
        }; s.close()
    }
    @Test fun tempoNeverJumps() { // nowa stacja gra w zwykłym tempie, a potem zwalnia po pół procenta
        val s = Station(sound()); val t = Station(sound()); run(s.port, 0, { true }) { p, _, _ ->
            val seen = CopyOnWriteArrayList<Float>()
            val r = main { p.addListener(object : Player.Listener { override fun onPlaybackParametersChanged(x: androidx.media3.common.PlaybackParameters) { seen.add(x.speed) } }); Reserve(p, 6_000, 1_000, { 60_000 }) { true } }
            try {
                waitFor(15_000, "start") { p.isPlaying }; Thread.sleep(4_000); assertEquals("początek stacji", emptyList<Float>(), seen.toList())
                waitFor(20_000, "wolniej") { p.playbackParameters.speed == Reserve.SPEED }; assertEquals("małe kroki", Reserve.STEPS, seen.size)
                (listOf(1f) + seen).zipWithNext { a, b -> assertTrue("$a -> $b", kotlin.math.abs(a - b) < Reserve.STEP * 1.1f) }
                main { p.setMediaItem(MediaItem.fromUri("http://127.0.0.1:${t.port}/radio")); p.prepare() }
                assertEquals("nowa stacja", 1f, main { p.playbackParameters.speed }, 0f)
                waitFor(15_000, "gra druga stacja") { p.isPlaying }; Thread.sleep(4_000); assertEquals("nowa stacja po chwili", 1f, main { p.playbackParameters.speed }, 0f)
            } finally { main { r.release() } }
        }; s.close(); t.close()
    }
    @Test fun changedNetworkDoesNotStopMusic() { // zmiana nadajnika: stare połączenie milknie, nowe działa – ani chwili ciszy
        val s = Station(sound()); run(s.port, 0, { true }) { p, _, _ ->
            waitFor(15_000, "start") { p.isPlaying && p.currentPosition > 1000 }; val quiet = AtomicInteger(); main { p.addListener(object : Player.Listener { override fun onIsPlayingChanged(on: Boolean) { if (!on) quiet.incrementAndGet() } }) }
            repeat(3) { s.mute(); Thread.sleep(8_000) }
            assertEquals("cisza", 0, quiet.get()); assertTrue("połączenia ${s.opened.get()}", s.opened.get() >= 4)
        }; s.close()
    }
    @Test fun stopEndsReconnecting() {
        val s = Station(sound()); run(s.port, 0, { true }) { p, _, r ->
            waitFor(15_000, "start") { p.isPlaying }; s.up = false; s.cut(); Thread.sleep(1500); main { p.stop(); p.clearMediaItems() }; s.up = true; val n = s.opened.get(); Thread.sleep(5000)
            assertEquals(n, s.opened.get()); assertTrue(!r.active)
        }; s.close()
    }
}
