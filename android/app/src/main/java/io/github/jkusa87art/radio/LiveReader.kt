package io.github.jkusa87art.radio

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InterruptedIOException
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

/** Co wiadomo o łączu: korzysta z tego zapas dźwięku (Reserve) i czytnik strumienia. */
internal object Link {
    /** Ile strumieni na żywo jest teraz czytanych. */
    val live = AtomicInteger()
    /** Rośnie, gdy telefon przeszedł na inną sieć albo zasięg wrócił: stare połączenie najpewniej jest martwe. */
    val changed = AtomicInteger()
    /** Kiedy ostatnio strumień się zaciął (0 = jeszcze nie). */
    @Volatile var troubleAt = 0L
    fun now(): Long = System.nanoTime() / 1_000_000 + 1
}

/** Czyta strumień stacji tak, żeby zmiana nadajnika nie była słyszalna.
 *  Gdy dane przestają płynąć, od razu otwiera zapasowe połączenie, a stare trzyma – gra to, które pierwsze się odezwie.
 *  Stacja na nowym połączeniu powtarza ostatnie sekundy, więc odszukujemy w nich miejsce, w którym skończyliśmy, i sklejamy dźwięk bez powtórki i bez przerwy.
 *  Tytuły wplecione w dźwięk (co metaInt bajtów) są układane od nowa, żeby nigdy nie trafiły do głośnika. */
internal class LiveReader(
    private val open: () -> Conn,
    /** Tyle ciszy na łączu wystarczy, żeby otworzyć zapasowe połączenie. */
    private val stallMs: Long = 2_000,
    /** Zapasowe połączenie też nie odpowiada: po tym czasie próbujemy następnym, równolegle. */
    private val againMs: Long = 2_500,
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

    private companion object {
        const val PROBE = 1024
        const val TAIL = 1 shl 20 // ponad minuta przy 128 kb/s
        const val QUEUE = 512 * 1024
        const val SPARES = 3
    }
    private class Item(val audio: ByteArray?, val title: ByteArray?)
    private val lock = Object()
    private var closed = false

    /** Jedno połączenie, czytane we własnym wątku, żeby zawieszone nie blokowało następnych. */
    private inner class Flow(private val first: Conn?) {
        private val items = ArrayDeque<Item>()
        private var queued = 0
        private var stopped = false
        val startedAt = Link.now()
        var got = 0L; private set
        var ended = false; private set
        var refused = false; private set
        /** Serwer sam zakończył krótki, zwykły plik – to nie jest stacja na żywo. */
        var file = false; private set
        val empty get() = items.isEmpty()

        fun start() { thread(isDaemon = true, name = "radio-stream") { run() } }
        fun stop() { stopped = true; items.clear(); queued = 0; lock.notifyAll() }
        fun poll(): Item? { val i = items.removeFirstOrNull() ?: return null; queued -= i.audio?.size ?: 0; lock.notifyAll(); return i }
        /** Pierwsze bajty dźwięku, do znalezienia miejsca sklejenia; null, gdy jeszcze ich za mało. */
        fun head(): ByteArray? {
            if (got < PROBE) return null
            val o = ByteArrayOutputStream(PROBE)
            for (i in items) { val a = i.audio ?: continue; o.write(a, 0, minOf(a.size, PROBE - o.size())); if (o.size() == PROBE) break }
            return o.toByteArray()
        }
        /** Zwraca false, gdy połączenie jest już niepotrzebne. */
        private fun push(audio: ByteArray?, title: ByteArray?): Boolean = synchronized(lock) {
            while (!stopped && queued > QUEUE) lock.wait()
            if (stopped) return false
            items.addLast(Item(audio, title)); if (audio != null) { queued += audio.size; got += audio.size }
            lock.notifyAll(); true
        }
        private fun run() {
            var c: Conn? = first; var no = false; var eof = false
            try {
                val conn = c ?: open().also { c = it }
                val b = ByteArray(8192); val meta = conn.metaInt; var audio = meta; var title: ByteArray? = null; var at = 0
                while (!synchronized(lock) { stopped }) {
                    val t = title
                    val n = if (t != null) conn.read(t, at, t.size - at) else conn.read(b, 0, if (meta <= 0) b.size else if (audio == 0) 1 else minOf(b.size, audio))
                    if (n < 0) { eof = true; break }
                    if (n == 0) continue
                    if (t != null) { at += n; if (at == t.size) { title = null; audio = meta; if (!push(null, t)) break } }
                    else if (meta > 0 && audio == 0) { val size = (b[0].toInt() and 255) * 16; if (size == 0) audio = meta else { title = ByteArray(size); at = 0 } }
                    else { if (meta > 0) audio -= n; if (!push(b.copyOf(n), null)) break }
                }
            } catch (e: Refused) { no = true } catch (e: IOException) { /* zerwane */ } catch (e: RuntimeException) { /* sterownik sieci w trakcie zmiany łącza */ }
            try { c?.close() } catch (e: Exception) { /* i tak zamknięte */ }
            synchronized(lock) { ended = true; refused = no; file = eof && first?.icy == false && Link.now() - startedAt < 10_000; lock.notifyAll() }
        }
    }

    private var current: Flow? = null
    private val spares = ArrayList<Flow>()
    private var nextTry = 0L
    private var fails = 0
    private var refusals = 0
    private var seen = 0
    private var skip = 0

    // to, co już dostał odtwarzacz
    private val tail = ByteArray(TAIL)
    private var tailAt = 0
    private var tailSize = 0

    // układanie tytułów na nowo
    private var metaInt = 0
    private var audioLeft = 0
    private var chunk = ByteArray(0)
    private var chunkAt = 0
    private var title: ByteArray? = null
    private var block: ByteArray? = null
    private var blockAt = 0

    fun start(first: Conn) {
        metaInt = first.metaInt; audioLeft = metaInt; seen = Link.changed.get()
        current = Flow(first).also { it.start() }
    }

    fun read(b: ByteArray, off: Int, len: Int): Int {
        if (len == 0) return 0
        if (block == null) {
            if (!fetch()) return -1
            if (metaInt > 0 && audioLeft == 0) {
                val t = title; title = null; audioLeft = metaInt; blockAt = 0
                block = if (t == null) ByteArray(1) else byteArrayOf((t.size / 16).toByte()) + t
            }
        }
        val m = block
        if (m != null) {
            val n = minOf(len, m.size - blockAt); System.arraycopy(m, blockAt, b, off, n); blockAt += n
            if (blockAt == m.size) block = null
            return n
        }
        val n = minOf(len, chunk.size - chunkAt, if (metaInt > 0) audioLeft else Int.MAX_VALUE)
        System.arraycopy(chunk, chunkAt, b, off, n); chunkAt += n; if (metaInt > 0) audioLeft -= n
        remember(b, off, n); tap?.invoke(b, off, n)
        return n
    }

    /** Pilnuje, żeby był następny kawałek dźwięku; false = koniec pliku. */
    private fun fetch(): Boolean {
        while (chunkAt >= chunk.size) {
            val i = take() ?: return false
            if (i.title != null) title = i.title
            val a = i.audio ?: continue
            if (skip >= a.size) { skip -= a.size; continue }
            chunk = a; chunkAt = skip; skip = 0
        }
        return true
    }

    private fun take(): Item? = synchronized(lock) {
        val since = Link.now(); var hurry = false
        while (true) {
            if (closed) throw InterruptedIOException()
            val c = current
            c?.poll()?.let { i ->
                if (spares.isNotEmpty()) { spares.forEach { it.stop() }; spares.clear() } // odezwało się pierwsze
                if (c.got > 16_384) { fails = 0; refusals = 0; nextTry = 0 }
                return i
            }
            val t = Link.now()
            if (t - since > maxOutageMs) throw IOException("stream lost")
            if (c != null && c.ended) { if (c.file) return null; current = null }
            val ready = spares.firstOrNull { it.head() != null }
            if (ready != null) { spares.remove(ready); current?.stop(); current = ready; join(ready.head()!!); continue }
            for (s in spares.filter { it.ended }) {
                spares.remove(s); fails++; if (s.refused) refusals++ else refusals = 0
                if (refusals >= 8) throw IOException("station refused")
                nextTry = minOf(nextTry, t + minOf(3_000L, 400L * (fails - 1)))
            }
            val net = Link.changed.get(); if (net != seen) { seen = net; nextTry = t; fails = 0; hurry = true }
            if (current == null || t - since >= (if (hurry) 300 else stallMs)) {
                Link.troubleAt = t
                if (t >= nextTry) {
                    // wszystkie próby wiszą: najstarsza ustępuje miejsca nowej
                    if (spares.size >= SPARES) spares.removeAt(0).stop()
                    spares.add(Flow(null).also { it.start() }); nextTry = t + if (spares.size < SPARES) againMs else againMs * 3 // przy bardzo wolnym łączu dajemy próbom czas
                }
            }
            try { lock.wait(100) } catch (e: InterruptedException) { Thread.currentThread().interrupt(); throw InterruptedIOException() }
        }
        @Suppress("UNREACHABLE_CODE") null
    }

    private fun remember(b: ByteArray, off: Int, n: Int) {
        var o = off; var left = n
        while (left > 0) { val k = minOf(left, TAIL - tailAt); System.arraycopy(b, o, tail, tailAt, k); tailAt = (tailAt + k) % TAIL; o += k; left -= k }
        tailSize = minOf(TAIL, tailSize + n)
    }
    /** Szuka początku nowego połączenia w tym, co już zagrane, i pomija powtórkę. */
    private fun join(head: ByteArray) {
        skip = 0; val from = tailAt - tailSize + TAIL
        for (back in PROBE..tailSize) {
            var i = 0; val p = from + tailSize - back
            while (i < PROBE && tail[(p + i) % TAIL] == head[i]) i++
            if (i == PROBE) { skip = back; return }
        }
    }

    fun close() = synchronized(lock) {
        closed = true; current?.stop(); current = null; spares.forEach { it.stop() }; spares.clear()
        lock.notifyAll()
    }
}
