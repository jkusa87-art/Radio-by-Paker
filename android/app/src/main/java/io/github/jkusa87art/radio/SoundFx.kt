@file:androidx.annotation.OptIn(markerClass = [androidx.media3.common.util.UnstableApi::class])

package io.github.jkusa87art.radio

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import java.nio.ByteBuffer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Korektor 10 pasm, równa głośność stacji i tryb nocny liczone w odtwarzaczu: działają tak samo na każdym telefonie i w Android Auto.
 * Te same wzory co na komputerze (shared/sound.js). Wyłączone nie zmieniają ani jednej próbki.
 */
class SoundFx : BaseAudioProcessor() {
    private class Want(val g: FloatArray, val night: Boolean, val level: Boolean)
    @Volatile private var want = Want(FloatArray(10), false, false)
    @Volatile private var renew = false

    fun set(gains: FloatArray, night: Boolean, level: Boolean) { want = Want(FloatArray(10) { gains.getOrElse(it) { 0f }.let { v -> if (v.isFinite()) v.coerceIn(-12f, 12f) else 0f } }, night, level) }
    /** Nowa stacja: głośność ustala się od nowa, szybciej. */
    fun fresh() { renew = true }

    private companion object {
        val F = doubleArrayOf(31.0, 62.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0)
        const val Q = 1.4; const val GOAL = -18.0; const val SPAN = 10.0; const val BLOCK = 256
        val GATE = 10.0.pow(-5.0)
    }
    /** Jedno pasmo korektora; pamięć osobna dla każdego kanału. */
    private class Band(val b0: Double, val b1: Double, val b2: Double, val a1: Double, val a2: Double, ch: Int) {
        val z1 = DoubleArray(ch); val z2 = DoubleArray(ch)
        fun next(c: Int, x: Double): Double { val y = b0 * x + z1[c]; z1[c] = b1 * x - a1 * y + z2[c]; z2[c] = b2 * x - a2 * y; return y }
    }
    private var bands = emptyArray<Band>(); private var made: Want? = null; private var pre = 1.0
    private var rate = 0; private var ch = 0
    private var mean = 0.0; private var age = 0.0; private var sum = 0.0; private var count = 0; private var goal = 1.0
    private var lift = 1.0; private var dusk = 0.0; private var env = 0.0
    private var attack = 0.0; private var release = 0.0; private var glide = 0.0; private var slow = 0.0

    private fun band(i: Int, gain: Double): Band {
        val a = 10.0.pow(gain / 40); val w = 2 * PI * F[i] / rate; val c = cos(w); val s = sin(w)
        val b: DoubleArray; val d: DoubleArray
        if (i in 1..8) { val al = s / (2 * Q); b = doubleArrayOf(1 + al * a, -2 * c, 1 - al * a); d = doubleArrayOf(1 + al / a, -2 * c, 1 - al / a) } else {
            val k = 2 * sqrt(a) * (s / 2) * sqrt(2.0); val e = if (i == 0) 1.0 else -1.0
            b = doubleArrayOf(a * (a + 1 - e * (a - 1) * c + k), e * 2 * a * (a - 1 - e * (a + 1) * c), a * (a + 1 - e * (a - 1) * c - k))
            d = doubleArrayOf(a + 1 + e * (a - 1) * c + k, e * -2 * (a - 1 + e * (a + 1) * c), a + 1 + e * (a - 1) * c - k)
        }
        return Band(b[0] / d[0], b[1] / d[0], b[2] / d[0], d[1] / d[0], d[2] / d[0], ch)
    }
    private fun prepare(w: Want) {
        if (made === w) return
        val same = made?.g?.contentEquals(w.g) == true; made = w; if (same) return
        bands = (0 until 10).filter { w.g[it] != 0f && F[it] < rate * 0.45 }.map { band(it, w.g[it].toDouble()) }.toTypedArray()
        pre = 10.0.pow(-max(0f, w.g.max()) / 20.0)
    }

    override fun onConfigure(f: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        if (f.encoding != C.ENCODING_PCM_16BIT) throw AudioProcessor.UnhandledAudioFormatException(f)
        return f
    }

    override fun onFlush() {
        val r = inputAudioFormat.sampleRate; val n = inputAudioFormat.channelCount
        if (r <= 0 || r == rate && n == ch) return // zmiana tempa w trasie też tu trafia: filtry grają dalej, bez stuknięcia
        rate = r; ch = n
        fun k(ms: Double) = 1 - exp(-1000.0 / (ms * rate))
        attack = k(8.0); release = k(220.0); glide = k(25.0); slow = k(400.0); env = 0.0; made = null; sum = 0.0; count = 0
    }

    /** Średnia moc bloku → docelowe wzmocnienie. Cisza między utworami niczego nie zmienia. */
    private fun measure(level: Boolean) {
        val p = sum / count; sum = 0.0; val dt = count.toDouble() / rate; count = 0
        if (renew) { renew = false; mean = 0.0; age = 0.0 }
        if (!level) { goal = 1.0; mean = 0.0; age = 0.0; return }
        if (p > GATE) { age += dt; mean = if (mean == 0.0) p else mean + (p - mean) * (1 - exp(-dt / min(4.0, max(0.3, age)))) }
        if (mean > 0) goal = 10.0.pow((GOAL - 10 * log10(mean)).coerceIn(-SPAN, SPAN) / 20)
    }

    override fun queueInput(input: ByteBuffer) {
        val size = input.remaining(); if (size == 0) return
        val out = replaceOutputBuffer(size); val w = want; prepare(w); val nt = if (w.night) 1.0 else 0.0
        if (bands.isEmpty() && !w.night && !w.level && dusk < 0.001 && abs(lift - 1) < 0.001) { dusk = 0.0; lift = 1.0; mean = 0.0; out.put(input); out.flip(); return }
        val x = DoubleArray(ch); val hold = w.night || w.level
        while (input.remaining() >= 2 * ch) {
            var top = 0.0; var q = 0.0
            for (c in 0 until ch) { var v = input.getShort() / 32768.0 * pre; for (b in bands) v = b.next(c, v); q += v * v; v *= lift; x[c] = v; top = max(top, abs(v)) }
            sum += q / ch; if (++count >= BLOCK) measure(w.level)
            lift += (goal - lift) * slow; dusk += (nt - dusk) * glide; env += (top - env) * if (top > env) attack else release
            val g = if (dusk > 0.001) 1 + (night(env) - 1) * dusk else 1.0
            for (c in 0 until ch) { val v = x[c] * g; out.putShort(((if (hold) soft(v) else v.coerceIn(-1.0, 1.0)) * 32767).toInt().toShort()) }
        }
        input.position(input.limit()); out.flip()
    }

    /** Powyżej progu głośność rośnie cztery razy wolniej, a całość jest podniesiona. */
    private fun night(e: Double): Double { val over = 20 * log10(max(e, 1e-5)) + 26; return 10.0.pow(((if (over > 0) -over * 0.75 else 0.0) + 11) / 20) }
    /** Łagodne ograniczenie szczytów zamiast trzasku. */
    private fun soft(v: Double): Double { val a = abs(v); if (a <= 0.8) return v; val y = 0.8 + 0.2 * (1 - exp(-(a - 0.8) / 0.2)); return if (v < 0) -y else y }
}
