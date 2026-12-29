package io.github.jkusa87art.radio

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.OutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Nagrywa graną stację (MP3/AAC) do Muzyka/Radio by Paker. Zapisuje te same dane, które dostaje odtwarzacz, więc nie zużywa dodatkowego internetu.
 *  Ostatnie sekundy trzyma w pamięci: odtwarzacz pobiera dźwięk z wyprzedzeniem, a nagranie ma się zacząć od tego, co właśnie słychać. */
internal object Recorder {
    const val FOLDER = "Radio by Paker"
    private const val KEEP = 3 * 1024 * 1024
    @Volatile var onChange: ((JSONObject) -> Unit)? = null

    private val past = ArrayDeque<ByteArray>()
    private var pastBytes = 0
    private var token = 0
    private var address = ""
    private var ext = ""
    private var rate = 0 // kb/s z nagłówka stacji; 0 = nieznane

    private class Save(val out: OutputStream, val name: String, val uri: Uri?, val file: File?) { var bytes = 0L }
    private var save: Save? = null
    private var last = JSONObject().put("on", false)
    private var lastUri: Uri? = null
    private var app: Context? = null

    /** Otwarto strumień stacji; ponowne połączenie z tą samą stacją dopisuje dalej. */
    @Synchronized fun opened(url: String, contentType: String, kbps: Int): Int {
        if (url != address) { finish(0); forget() }
        address = url; ext = if (contentType.contains("aac", true)) "aac" else "mp3"; rate = kbps
        return ++token
    }
    /** Sam dźwięk, bez wplecionych tytułów. */
    @Synchronized fun feed(t: Int, b: ByteArray, off: Int, n: Int) {
        if (t != token || n <= 0) return
        past.addLast(b.copyOfRange(off, off + n)); pastBytes += n
        while (pastBytes > KEEP) pastBytes -= past.removeFirst().size
        val s = save ?: return
        try { s.out.write(b, off, n); s.bytes += n } catch (e: IOException) { finish(1) }
    }
    private fun forget() { past.clear(); pastBytes = 0; address = ""; token++ }
    /** Radio zatrzymane albo zmieniona stacja. */
    @Synchronized fun ended() { finish(0); forget() }

    @Synchronized fun state(): JSONObject = JSONObject(last.toString())
    @Synchronized fun recording(): Uri? = lastUri

    /** [aheadMs] – o ile pobrany dźwięk wyprzedza to, co słychać; [kbps] – jakość podana przez odtwarzacz albo 0. */
    @Synchronized fun start(ctx: Context, station: String, aheadMs: Long, kbps: Int) {
        if (save != null) return
        if (address.isEmpty() || past.isEmpty()) { tell(JSONObject().put("on", false).put("error", 3)); return }
        val s = try { create(ctx.applicationContext, fileName(station, ext)) } catch (e: Exception) { android.util.Log.w("RadioPaker", "recording not started", e); tell(JSONObject().put("on", false).put("error", 1)); return }
        app = ctx.applicationContext; save = s; lastUri = null
        val want = (maxOf(kbps, rate).let { if (it <= 0) 128 else it } * 125L * (aheadMs.coerceIn(0, 240_000) + 3_000) / 1000).coerceAtMost(pastBytes.toLong())
        var skip = pastBytes - want.toInt()
        try {
            for (p in past) { if (skip >= p.size) { skip -= p.size; continue }; s.out.write(p, skip, p.size - skip); s.bytes += p.size - skip; skip = 0 }
        } catch (e: IOException) { finish(1); return }
        tell(JSONObject().put("on", true).put("file", s.name))
    }
    @Synchronized fun stop() = finish(0)

    private fun finish(error: Int) {
        val s = save ?: return
        save = null
        try { s.out.close() } catch (e: IOException) { /* zapisane tyle, ile się dało */ }
        val c = app ?: return
        if (s.uri != null) { publish(c, s.uri); lastUri = s.uri }
        else if (s.file != null) android.media.MediaScannerConnection.scanFile(c, arrayOf(s.file.path), null) { _, u -> synchronized(this) { lastUri = u } }
        val o = JSONObject().put("on", false).put("file", s.name).put("bytes", s.bytes)
        if (error != 0) o.put("error", 4)
        tell(o)
    }
    private fun tell(o: JSONObject) { last = JSONObject(o.toString()).apply { remove("error") }; onChange?.invoke(o) }

    internal fun fileName(station: String, ext: String): String {
        val n = station.replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]+"), " ").replace(Regex("\\s+"), " ").trim().trim('.').take(60).trim().ifEmpty { "radio" }
        return n + " " + SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date()) + "." + ext
    }
    private fun create(c: Context, name: String): Save {
        val shown = Environment.DIRECTORY_MUSIC + "/" + FOLDER + "/" + name
        if (Build.VERSION.SDK_INT >= 29) {
            val v = ContentValues()
            v.put(MediaStore.Audio.Media.DISPLAY_NAME, name)
            v.put(MediaStore.Audio.Media.MIME_TYPE, MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.')) ?: "audio/mpeg")
            v.put(MediaStore.Audio.Media.RELATIVE_PATH, Environment.DIRECTORY_MUSIC + "/" + FOLDER)
            v.put(MediaStore.Audio.Media.IS_PENDING, 1)
            val u = c.contentResolver.insert(MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), v) ?: throw IOException("insert")
            val out = try { c.contentResolver.openOutputStream(u) } catch (e: Exception) { null }
            if (out == null) { c.contentResolver.delete(u, null, null); throw IOException("open") }
            c.getSharedPreferences("radio", 0).edit().putString("recUri", u.toString()).apply()
            return Save(out, shown, u, null)
        }
        @Suppress("DEPRECATION") val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC), FOLDER)
        if (!dir.isDirectory && !dir.mkdirs()) throw IOException("dir")
        val f = File(dir, name)
        return Save(FileOutputStream(f), shown, null, f)
    }
    /** Do tej chwili plik był ukryty przed innymi programami. */
    private fun publish(c: Context, u: Uri) {
        if (Build.VERSION.SDK_INT < 29) return
        try { c.contentResolver.update(u, ContentValues().apply { put(MediaStore.Audio.Media.IS_PENDING, 0) }, null, null) } catch (e: Exception) { /* plik usunięty w trakcie */ }
        c.getSharedPreferences("radio", 0).edit().remove("recUri").apply()
    }
    /** System zamknął program w trakcie nagrywania: odsłaniamy to, co zdążyło się zapisać. */
    @Synchronized fun rescue(c: Context) {
        if (save != null) return
        val u = c.getSharedPreferences("radio", 0).getString("recUri", null) ?: return
        publish(c.applicationContext, Uri.parse(u))
    }
}
