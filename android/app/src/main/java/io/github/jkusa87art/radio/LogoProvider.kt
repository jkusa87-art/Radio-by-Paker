package io.github.jkusa87art.radio

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.os.ParcelFileDescriptor
import org.json.JSONArray
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/** Logo stacji dla Android Auto: samochód nie wczytuje obrazków z internetu, tylko od programu (content://).
 *  Każde logo jest równym kwadratem na dobranym tle, a stacja bez logo dostaje kafelek z inicjałami.
 *  Wydaje obrazki tylko znanych stacji; obca aplikacja nie może podać własnego adresu. */
class LogoProvider : ContentProvider() {
    companion object {
        private const val SIZE = 320
        private const val MAX = 3 * 1024 * 1024
        private const val DAY = 24 * 3600_000L
        private class Station(val name: String, val logo: String)
        private val known = ConcurrentHashMap<String, Station>()
        private val locks = Array(16) { Any() }
        private val ahead = Executors.newFixedThreadPool(4) { r -> Thread(r, "logo").apply { isDaemon = true; priority = Thread.MIN_PRIORITY } }

        private fun key(name: String, logo: String) = MessageDigest.getInstance("SHA-1").digest("1|$name|$logo".toByteArray()).joinToString("") { "%02x".format(it) }
        fun uri(ctx: Context, name: String, logo: String): Uri {
            val k = key(name, logo); known[k] = Station(name, logo)
            return Uri.parse("content://${ctx.packageName}.logo/$k")
        }
        /** Pobiera logo z wyprzedzeniem, żeby lista w samochodzie nie czekała. */
        fun prepare(ctx: Context, uris: List<Uri>) {
            val c = ctx.applicationContext
            for (u in uris) { val k = u.lastPathSegment ?: continue; val s = known[k] ?: continue; if (ready(c, k) == null) ahead.execute { try { file(c, k, s) } catch (e: Exception) { /* spróbujemy przy wyświetlaniu */ } } }
        }

        /** Obrazek jest już w telefonie. */
        internal fun saved(ctx: Context, u: Uri): Boolean = u.lastPathSegment?.let { ready(ctx.applicationContext, it) } != null
        /** Pobiera obrazek i mówi, czy naprawdę jest (a nie kafelek zastępczy). */
        internal fun has(ctx: Context, u: Uri): Boolean { val k = u.lastPathSegment ?: return false; val s = known[k] ?: return false; return try { !file(ctx.applicationContext, k, s).name.endsWith(".t.png") } catch (e: Exception) { false } }
        private fun dir(ctx: Context) = File(ctx.cacheDir, "logo").apply { mkdirs() }
        private fun ready(ctx: Context, k: String): File? {
            val d = dir(ctx); val now = System.currentTimeMillis()
            File(d, "$k.png").let { if (it.isFile && now - it.lastModified() < 30 * DAY) return it }
            File(d, "$k.t.png").let { if (it.isFile && now - it.lastModified() < DAY / 4) return it } // kafelek zastępczy: niedługo spróbujemy znowu
            return null
        }
        private fun file(ctx: Context, k: String, s: Station): File = synchronized(locks[k.hashCode() and 15]) {
            ready(ctx, k)?.let { return it }
            val http = ctx.getSharedPreferences("radio", 0).getBoolean("allowHttp", false)
            val art = try { if (s.logo.isEmpty()) null else decode(download(s.logo, http)) } catch (e: Exception) { null } catch (e: OutOfMemoryError) { null }
            val out = if (art != null) framed(art) else tile(s.name)
            val d = dir(ctx); val f = File(d, if (art != null || s.logo.isEmpty()) "$k.png" else "$k.t.png"); val tmp = File(d, "$k.tmp")
            tmp.outputStream().use { out.compress(Bitmap.CompressFormat.PNG, 100, it) }
            if (!tmp.renameTo(f)) throw IOException("rename")
            if (f.name == "$k.png") File(d, "$k.t.png").delete()
            d.listFiles()?.takeIf { it.size > 600 }?.sortedBy { it.lastModified() }?.take(200)?.forEach { it.delete() }
            f
        }

        private fun download(start: String, http: Boolean): ByteArray {
            var at = start
            repeat(5) {
                if (!StreamPolicy.allowed(at, http)) throw IOException("address")
                val c = URL(at).openConnection() as HttpURLConnection
                try {
                    c.instanceFollowRedirects = false; c.connectTimeout = 4_000; c.readTimeout = 5_000
                    c.setRequestProperty("User-Agent", "RadioByPaker"); c.setRequestProperty("Accept", "image/png,image/jpeg,image/webp,image/*;q=0.8")
                    val code = c.responseCode
                    if (code in 300..399) { at = URL(URL(at), c.getHeaderField("Location") ?: throw IOException("redirect")).toString().substringBefore('#').replace(Regex("^http://(?=(?:[\\w-]+\\.)*archive\\.org/)"), "https://") }
                    else {
                        if (code != 200) throw IOException("HTTP $code")
                        val out = ByteArrayOutputStream(); val b = ByteArray(16_384); val end = System.currentTimeMillis() + 10_000
                        c.inputStream.use { i -> while (true) { val n = i.read(b); if (n < 0) break; out.write(b, 0, n); if (out.size() > MAX || System.currentTimeMillis() > end) throw IOException("too big") } }
                        return out.toByteArray()
                    }
                } finally { c.disconnect() }
            }
            throw IOException("redirects")
        }
        private fun decode(b: ByteArray): Bitmap? {
            val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }; BitmapFactory.decodeByteArray(b, 0, b.size, o)
            val w = o.outWidth; val h = o.outHeight
            if (w < 32 || h < 16 || w > 12_000 || h > 12_000) return null // ikonka 16×16 rozmazałaby się na ekranie: ładniejszy jest kafelek
            var s = 1; while (maxOf(w, h) / (s * 2) >= SIZE) s *= 2
            return BitmapFactory.decodeByteArray(b, 0, b.size, BitmapFactory.Options().apply { inSampleSize = s })
        }

        /** Obcina puste, przezroczyste marginesy, żeby logo było jak największe. */
        private fun trimmed(b: Bitmap): Bitmap {
            if (!b.hasAlpha()) return b
            val w = b.width; val h = b.height; val row = IntArray(w); var x0 = w; var x1 = -1; var y0 = h; var y1 = -1
            for (y in 0 until h) { b.getPixels(row, 0, w, 0, y, w, 1); for (x in 0 until w) if (Color.alpha(row[x]) > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y } }
            return if (x1 - x0 < 8 || y1 - y0 < 8 || x0 == 0 && y0 == 0 && x1 == w - 1 && y1 == h - 1) b else Bitmap.createBitmap(b, x0, y0, x1 - x0 + 1, y1 - y0 + 1)
        }

        /** Logo na kwadracie: tło w kolorze brzegu, a pod przezroczystym logo jasne albo ciemne – tak, żeby było je widać. */
        internal fun framed(whole: Bitmap): Bitmap {
            val art = trimmed(whole)
            val w = art.width; val h = art.height
            val edge = (0 until 32).flatMap { i -> val x = (w - 1) * i / 31; val y = (h - 1) * i / 31; listOf(art.getPixel(x, 0), art.getPixel(x, h - 1), art.getPixel(0, y), art.getPixel(w - 1, y)) }
            val solid = edge.all { Color.alpha(it) > 240 }
            val bg: Int; var pad = 0.12f
            if (solid) {
                val c = Color.rgb(edge.map { Color.red(it) }.sorted()[64], edge.map { Color.green(it) }.sorted()[64], edge.map { Color.blue(it) }.sorted()[64]); bg = c
                val even = edge.count { Math.abs(Color.red(it) - Color.red(c)) + Math.abs(Color.green(it) - Color.green(c)) + Math.abs(Color.blue(it) - Color.blue(c)) < 36 } > 115
                pad = if (even && w != h) 0.06f else 0f
            } else {
                var light = 0.0; var sum = 0.0
                for (i in 0 until 48) for (j in 0 until 48) { val p = art.getPixel((w - 1) * i / 47, (h - 1) * j / 47); val a = Color.alpha(p) / 255.0; sum += a; light += a * (0.299 * Color.red(p) + 0.587 * Color.green(p) + 0.114 * Color.blue(p)) }
                bg = if (sum > 0 && light / sum > 190) Color.rgb(31, 41, 55) else Color.WHITE
            }
            val out = Bitmap.createBitmap(SIZE, SIZE, Bitmap.Config.ARGB_8888); val c = Canvas(out); c.drawColor(bg)
            val room = SIZE * (1 - 2 * pad); val k = minOf(room / w, room / h, 5f)
            val dw = w * k / 2; val dh = h * k / 2; val m = SIZE / 2f
            c.drawBitmap(art, Rect(0, 0, w, h), RectF(m - dw, m - dh, m + dw, m + dh), Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG))
            return out
        }

        internal fun initials(name: String): String {
            val all = name.split(Regex("[^\\p{L}\\p{N}]+")).filter { it.isNotEmpty() }
            val words = all.filter { it.lowercase(Locale.ROOT) !in setOf("radio", "fm", "the", "радио", "радіо") }.ifEmpty { all }
            val f = words.firstOrNull() ?: return "♪"
            val next = words.getOrNull(1)
            fun first(s: String, n: Int = 1) = s.substring(0, s.offsetByCodePoints(0, minOf(n, s.codePointCount(0, s.length))))
            val number = next?.takeIf { it.length <= 3 && it.all { c -> c.isDigit() } } // „WDR 2” i „WDR 4” muszą się różnić
            val short = f.length <= 5 && f.any { it.isDigit() } || f.length in 2..4 && f == f.uppercase(Locale.ROOT)
            return (if (short) f + (if (number != null && f.length <= 4) " $number" else "") else if (next == null) first(f, 2) else first(f) + (number ?: first(next))).uppercase(Locale.ROOT)
        }
        private val COLORS = listOf("#B4530A", "#0F766E", "#1D4ED8", "#7E22CE", "#BE123C", "#15803D", "#0E7490", "#A21CAF", "#4338CA", "#9A3412")
        internal fun tile(name: String): Bitmap {
            val out = Bitmap.createBitmap(SIZE, SIZE, Bitmap.Config.ARGB_8888); val c = Canvas(out)
            c.drawColor(Color.parseColor(COLORS[(name.lowercase(Locale.ROOT).hashCode() and 0x7fffffff) % COLORS.size]))
            val p = Paint(Paint.ANTI_ALIAS_FLAG); p.style = Paint.Style.STROKE; p.strokeWidth = SIZE / 28f; p.color = Color.argb(38, 255, 255, 255)
            for (i in 1..3) c.drawCircle(SIZE * .5f, SIZE * .5f, SIZE * (.24f + .14f * i), p) // delikatne fale radiowe
            val t = initials(name); p.style = Paint.Style.FILL; p.color = Color.WHITE; p.textAlign = Paint.Align.CENTER; p.typeface = Typeface.DEFAULT_BOLD
            p.textSize = SIZE * .46f; val w = p.measureText(t); if (w > SIZE * .72f) p.textSize *= SIZE * .72f / w
            c.drawText(t, SIZE / 2f, SIZE / 2f - (p.ascent() + p.descent()) / 2, p)
            return out
        }
    }

    override fun onCreate() = true
    override fun getType(uri: Uri) = "image/png"
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        val ctx = context ?: throw FileNotFoundException()
        val k = uri.lastPathSegment.orEmpty()
        if (mode != "r" || uri.pathSegments.size != 1 || !Regex("[0-9a-f]{40}").matches(k)) throw FileNotFoundException()
        val s = known[k] ?: saved(ctx, k) ?: throw FileNotFoundException()
        val id = android.os.Binder.clearCallingIdentity()
        try { return ParcelFileDescriptor.open(file(ctx, k, s), ParcelFileDescriptor.MODE_READ_ONLY) }
        catch (e: IOException) { throw FileNotFoundException() } finally { android.os.Binder.restoreCallingIdentity(id) }
    }
    /** Samochód pyta o logo z zapamiętanej listy, a program dopiero wstał. */
    private fun saved(ctx: Context, k: String): Station? {
        val w = ctx.getSharedPreferences("w", 0)
        for (l in listOf("favs", "popular", "recent", "line")) try {
            val a = JSONArray(w.getString(l, "[]"))
            for (i in 0 until a.length()) { val o = a.optJSONObject(i) ?: continue; val s = Station(o.optString("name"), o.optString("logo")); if (key(s.name, s.logo) == k) { known[k] = s; return s } }
        } catch (e: Exception) { /* pusta lista */ }
        return null
    }
    override fun query(u: Uri, p: Array<out String>?, s: String?, a: Array<out String>?, o: String?): Cursor? = null
    override fun insert(u: Uri, v: ContentValues?): Uri? = null
    override fun delete(u: Uri, s: String?, a: Array<out String>?) = 0
    override fun update(u: Uri, v: ContentValues?, s: String?, a: Array<out String>?) = 0
}
