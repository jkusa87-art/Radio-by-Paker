package io.github.jkusa87art.radio

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.log10
import kotlin.math.sin
import kotlin.math.sqrt

class SoundFxTest {
    private val r = 44100
    private fun tone(sec: Double, hz: Double, amp: (Double) -> Double) = ShortArray((sec * r).toInt() * 2) { i -> val t = (i / 2) / r.toDouble(); (amp(t) * 32767 * sin(2 * PI * hz * t)).toInt().toShort() }
    private fun fx(g: FloatArray = FloatArray(10), night: Boolean = false, level: Boolean = false) = SoundFx().apply { set(g, night, level); configure(AudioProcessor.AudioFormat(r, 2, C.ENCODING_PCM_16BIT)); flush() }
    private fun play(f: SoundFx, x: ShortArray): ShortArray {
        val y = ShortArray(x.size); var n = 0; var at = 0
        while (at < x.size) {
            val k = minOf(2048, x.size - at); val b = ByteBuffer.allocateDirect(k * 2).order(ByteOrder.nativeOrder()); for (i in 0 until k) b.putShort(x[at + i]); b.flip(); at += k
            f.queueInput(b); assertTrue(!b.hasRemaining()); val o = f.output; while (o.hasRemaining()) y[n++] = o.getShort()
        }
        assertEquals(x.size, n); return y
    }
    private fun db(a: ShortArray, from: Double, to: Double): Double { val s = (from * r).toInt() * 2; val e = (to * r).toInt() * 2; var q = 0.0; for (i in s until e) q += a[i].toDouble() * a[i]; return 20 * log10(sqrt(q / (e - s)) / 32768) }
    private fun peak(a: ShortArray) = a.maxOf { abs(it.toInt()) }

    @Test fun wylaczoneNicNieZmienia() { val x = tone(1.0, 440.0) { 0.9 }; assertArrayEquals(x, play(fx(), x)) }
    @Test fun korektor() {
        val g = FloatArray(10).also { it[5] = 6f }
        val mid = tone(1.0, 1000.0) { 0.5 }; val low = tone(1.0, 60.0) { 0.5 }
        assertEquals(0.0, db(play(fx(g), mid), 0.5, 0.9) - db(mid, 0.5, 0.9), 0.3) // podbicie zrównoważone ściszeniem całości
        assertEquals(-6.0, db(play(fx(g), low), 0.5, 0.9) - db(low, 0.5, 0.9), 0.4)
    }
    @Test fun rownaGlosnosc() {
        val quiet = play(fx(level = true), tone(8.0, 440.0) { 0.08 }); val loud = play(fx(level = true), tone(8.0, 440.0) { 0.5 })
        val a = db(quiet, 6.0, 8.0); val b = db(loud, 6.0, 8.0); assertTrue("cicha $a, głośna $b", abs(a - b) < 1.5 && abs(a + 18) < 2)
        val gap = play(fx(level = true), tone(9.0, 440.0) { if (it in 4.0..7.0) 0.0005 else 0.2 }) // przerwa nie podbija głośności
        assertEquals(db(gap, 3.0, 4.0), db(gap, 7.1, 7.6), 1.0)
    }
    @Test fun nowaStacjaUstalaSieSzybko() {
        val f = fx(level = true); play(f, tone(8.0, 440.0) { 0.08 }); f.fresh(); val y = play(f, tone(4.0, 440.0) { 0.7 })
        assertEquals(-18.0, db(y, 2.0, 4.0), 2.0); assertTrue(peak(y) < 32767)
    }
    @Test fun trybNocny() {
        val q = tone(1.0, 440.0) { 0.02 }; val l = tone(1.0, 440.0) { 0.95 }; val yq = play(fx(night = true), q); val yl = play(fx(night = true), l)
        assertTrue(db(yq, 0.6, 0.95) - db(q, 0.6, 0.95) > 6); assertTrue(db(yl, 0.6, 0.95) - db(l, 0.6, 0.95) < -4); assertTrue(peak(yl) < 32767)
    }
    @Test fun zmianaTempaNieStuka() {
        val x = tone(2.0, 440.0) { 0.5 }; val g = FloatArray(10) { 4f }; val whole = play(fx(g, true, true), x)
        val f = fx(g, true, true); val half = x.size / 2; val y = play(f, x.copyOf(half)) + f.run { flush(); play(this, x.copyOfRange(half, x.size)) }
        assertArrayEquals(whole, y)
    }
}
