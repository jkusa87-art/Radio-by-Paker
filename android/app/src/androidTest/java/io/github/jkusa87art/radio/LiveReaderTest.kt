package io.github.jkusa87art.radio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InterruptedIOException
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

/** Sklejanie strumienia po zmianie nadajnika. Stacja próbna gra tu 10 razy szybciej niż w życiu i jak prawdziwa zaczyna od kilku ostatnich sekund. */
class LiveReaderTest {
    /** Dźwięk stacji: bajt o numerze i jest zawsze taki sam, więc widać każdą powtórkę i każdą dziurę. */
    private val sound = java.util.Random(7).let { r -> ByteArray(4_000_000).also { r.nextBytes(it) } }

    private inner class Air(val rate: Int = 160, val burst: Int = 96_000) { // 160 bajtów/ms
        val t0 = Link.now()
        val opened = AtomicInteger()
        @Volatile var dead = 0 // połączenia o numerach do tego włącznie milczą
        @Volatile var down = false
        fun live() = 400_000 + ((Link.now() - t0) * rate).toInt()
        fun open(meta: Int, title: String = "x"): LiveReader.Conn {
            val nr = opened.incrementAndGet()
            if (down) throw IOException("brak zasięgu")
            return object : LiveReader.Conn {
                override val metaInt = meta
                override val icy = true
                var at = live() - burst; var left = meta; var closed = false
                val waiting = java.io.ByteArrayOutputStream(); var extra = ByteArray(0); var extraAt = 0; var first = true
                override fun close() { closed = true }
                override fun read(b: ByteArray, off: Int, len: Int): Int {
                    while (true) {
                        if (closed) throw IOException("closed")
                        if (nr <= dead || down) { Thread.sleep(5); if (down && nr > dead) throw IOException("cut"); continue }
                        if (extraAt < extra.size) { val n = minOf(len, 7, extra.size - extraAt); System.arraycopy(extra, extraAt, b, off, n); extraAt += n; return n }
                        if (meta > 0 && left == 0) {
                            left = meta; extraAt = 0; val t = "StreamTitle='$title';".toByteArray()
                            extra = if (first) byteArrayOf(((t.size + 15) / 16).toByte()) + t.copyOf((t.size + 15) / 16 * 16) else ByteArray(1); first = false; continue
                        }
                        val n = minOf(len, live() - at, if (meta > 0) left else len)
                        if (n <= 0) { Thread.sleep(2); continue }
                        System.arraycopy(sound, at, b, off, n); at += n; left -= n; return n
                    }
                }
            }
        }
    }
    private class Out(val audio: ByteArray, val titles: List<String>, val longest: Long)
    /** Czyta jak odtwarzacz i rozdziela dźwięk od tytułów. */
    private fun listen(r: LiveReader, meta: Int, ms: Long): Out {
        val a = ByteArrayOutputStream(); val titles = ArrayList<String>(); val b = ByteArray(5000); val end = Link.now() + ms; var last = Link.now(); var longest = 0L
        fun some(max: Int): Int { val n = r.read(b, 0, minOf(max, b.size)); val t = Link.now(); longest = maxOf(longest, t - last); last = t; return n }
        while (Link.now() < end) {
            var left = meta; while (left > 0) { val n = some(left); a.write(b, 0, n); left -= n }
            some(1); var t = (b[0].toInt() and 255) * 16; val s = ByteArrayOutputStream(); while (t > 0) { val n = some(t); s.write(b, 0, n); t -= n }
            if (s.size() > 0) titles.add(String(s.toByteArray()).trimEnd('\u0000'))
        }
        return Out(a.toByteArray(), titles, longest)
    }
    private fun at(a: ByteArray): Int { outer@ for (i in 0 until sound.size - 64) { for (k in 0 until 64) if (sound[i + k] != a[k]) continue@outer; return i }; return -1 }
    private fun whole(o: Out) { val s = at(o.audio); assertTrue("początek", s >= 0); for (i in o.audio.indices) if (o.audio[i] != sound[s + i]) throw AssertionError("powtórka albo dziura po ${i} bajtach z ${o.audio.size}") }
    private fun reader(air: Air, meta: Int, again: Int = meta) = LiveReader({ air.open(again, "nowy") }, 200, 400).also { it.start(air.open(meta)) }

    @Test fun silentConnectionIsReplacedWithoutGap() { // zmiana nadajnika: stare połączenie milknie bez błędu
        val air = Air(); val r = reader(air, 4000)
        thread { Thread.sleep(700); air.dead = 1; Thread.sleep(1200); air.dead = 2 }
        val o = listen(r, 4000, 3000); r.close()
        whole(o); assertEquals(3, air.opened.get()); assertTrue("cisza na łączu ${o.longest} ms", o.longest < 450); assertEquals("StreamTitle='x';", o.titles.first()); assertTrue(o.titles.contains("StreamTitle='nowy';"))
    }
    @Test fun cutConnectionIsJoined() { // zerwanie i chwila bez zasięgu
        val air = Air(); val r = reader(air, 1024)
        thread { repeat(4) { Thread.sleep(500); air.down = true; Thread.sleep(200); air.down = false } }
        val o = listen(r, 1024, 3500); r.close(); whole(o); assertTrue("dalej na żywo", o.audio.size > 3_000 * 160)
    }
    @Test fun otherTitleSpacingIsAccepted() { val air = Air(); val r = reader(air, 4000, 1000); thread { Thread.sleep(500); air.dead = 1 }; whole(listen(r, 4000, 1500)); r.close() }
    @Test fun hangingAttemptsDoNotBlock() { // dwie kolejne próby też wiszą, trzecia działa
        val air = Air(burst = 240_000); val r = reader(air, 4000); thread { Thread.sleep(500); air.dead = 3 }
        whole(listen(r, 4000, 2500)); assertEquals(4, air.opened.get()); r.close()
    }
    @Test fun longOutageSkipsToLive() { // przerwa dłuższa niż to, co stacja powtarza: dźwięku nie da się odzyskać, ale układ tytułów zostaje
        val air = Air(burst = 32_000); val r = reader(air, 4000); thread { Thread.sleep(500); air.down = true; Thread.sleep(900); air.down = false }
        val o = listen(r, 4000, 2500); r.close(); val s = at(o.audio); var i = 0; while (o.audio[i] == sound[s + i]) i++
        val rest = o.audio.copyOfRange(i, o.audio.size); val s2 = at(rest); assertTrue(s2 > s + i); for (k in rest.indices) assertEquals(sound[s2 + k], rest[k])
    }
    @Test fun changedNetworkIsNoticedAtOnce() {
        val air = Air(); val r = LiveReader({ air.open(4000) }, 5_000, 5_000).also { it.start(air.open(4000)) }
        thread { Thread.sleep(500); air.dead = 1; Link.changed.incrementAndGet() }
        val o = listen(r, 4000, 2000); r.close(); whole(o); assertTrue("${o.longest} ms", o.longest < 600)
    }
    @Test fun closeWakesReader() {
        val air = Air(); val r = reader(air, 4000); thread { Thread.sleep(300); air.down = true; Thread.sleep(300); r.close() }
        try { listen(r, 4000, 5000); throw AssertionError("czyta dalej") } catch (e: InterruptedIOException) { }
        val n = air.opened.get(); Thread.sleep(700); assertEquals(n, air.opened.get())
    }
    @Test fun refusingStationGivesUp() {
        val air = Air(); val r = LiveReader({ throw LiveReader.Refused(IOException("404")) }, 100, 100).also { it.start(air.open(4000)) }; thread { Thread.sleep(200); air.down = true }
        try { listen(r, 4000, 60_000); throw AssertionError("nie poddał się") } catch (e: IOException) { assertEquals("station refused", e.message) }
    }
    @Test fun plainFileEnds() {
        var left = 10_000; val r = LiveReader({ throw AssertionError("plik się skończył") }); val b = ByteArray(999); var n = 0
        r.start(object : LiveReader.Conn { override val metaInt = 0; override val icy = false; override fun close() {}
            override fun read(b: ByteArray, off: Int, len: Int): Int { if (left == 0) return -1; val k = minOf(len, left); left -= k; return k } })
        while (true) { val k = r.read(b, 0, b.size); if (k < 0) break; n += k }; assertEquals(10_000, n); r.close()
    }

    @Test fun startRule() {
        var t = 1L; var big = false; val s = StartRule({ big }, { t })
        assertTrue(!s.ready(2_000, false)); assertTrue(s.ready(2_500, false))
        assertTrue(!s.ready(3_000, true)); t += 2_900; assertTrue(!s.ready(3_000, true)); t += 200; assertTrue(s.ready(3_000, true))
        big = true; t += 60_000; assertTrue(!s.ready(6_000, false)); assertTrue(s.ready(12_000, false)) // Eska daje od razu 6 s
        assertTrue(!s.ready(6_000, false)); for (i in 1..4) { t += 2_000; assertEquals(i == 4, s.ready(6_000, false)) }
    }
}
