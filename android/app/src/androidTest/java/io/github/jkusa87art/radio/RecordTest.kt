package io.github.jkusa87art.radio

import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.MediaStore
import android.view.ViewGroup
import android.webkit.WebView
import androidx.media3.session.MediaController
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** Nagrywanie granej stacji do folderu Muzyka. */
@RunWith(AndroidJUnit4::class)
class RecordTest {
    private val inst = InstrumentationRegistry.getInstrumentation()
    @After fun clean() { StreamPolicy.testStation = "" }
    private fun web(v: ViewGroup): WebView? { for (i in 0 until v.childCount) { val c = v.getChildAt(i); if (c is WebView) return c; if (c is ViewGroup) web(c)?.let { return it } }; return null }
    private fun wait(what: String, ms: Long, f: () -> Boolean) { val e = SystemClock.elapsedRealtime() + ms; while (SystemClock.elapsedRealtime() < e) { if (f()) return; Thread.sleep(100) }; throw AssertionError(what) }
    private fun on() = Recorder.state().optBoolean("on")

    private fun play(body: (WeakSignalTest.Station, ByteArray, (String) -> Unit, MediaController) -> Unit) {
        inst.targetContext.getSharedPreferences("radio", Context.MODE_PRIVATE).edit().putBoolean("allowHttp", true).putBoolean("askedNotif", true).commit()
        if (Build.VERSION.SDK_INT in 23..28) for (p in listOf("READ", "WRITE")) inst.uiAutomation.executeShellCommand("pm grant ${inst.targetContext.packageName} android.permission.${p}_EXTERNAL_STORAGE").use { android.os.ParcelFileDescriptor.AutoCloseInputStream(it).readBytes() }
        val sound = inst.context.assets.open("ton.mp3").use { it.readBytes() }
        val s = WeakSignalTest.Station(sound); val url = "http://127.0.0.1:${s.port}/radio"
        StreamPolicy.testStation = url
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            var c: MediaController? = null
            val js = { code: String -> sc.onActivity { a -> web(a.findViewById(android.R.id.content))!!.evaluateJavascript("$code;true", null) }; Unit }
            wait("połączenie z usługą", 20_000) { sc.onActivity { a -> val f = MainActivity::class.java.getDeclaredField("controller"); f.isAccessible = true; c = f.get(a) as MediaController? }; c != null }
            js("PakerAndroid.play('$url','Radio: Próba/1','','{\"id\":\"t\",\"name\":\"Test\",\"url\":\"$url\"}')")
            wait("radio nie gra", 30_000) { var r = false; inst.runOnMainSync { r = c!!.isPlaying }; r }
            try { body(s, sound, js, c!!) } finally { inst.runOnMainSync { c!!.stop(); c!!.clearMediaItems() } }
        }
        s.close()
    }
    /** Plik ma ciągły fragment dźwięku stacji, bez wplecionych tytułów, i jest widoczny dla innych programów. */
    private fun check(u: Uri, sound: ByteArray, min: Int) {
        val r = inst.targetContext.contentResolver
        val d = r.openInputStream(u)!!.use { it.readBytes() }
        assertTrue("za krótkie: ${d.size}", d.size >= min)
        val from = sound.indices.first { i -> (0 until 400).all { d[it] == sound[(i + it) % sound.size] } }
        assertTrue("dźwięk nie jest ciągły", d.indices.all { d[it] == sound[(from + it) % sound.size] })
        if (Build.VERSION.SDK_INT < 29) r.query(u, arrayOf("_data"), null, null, null)!!.use { assertTrue(it.moveToFirst()); assertTrue(it.getString(0), Regex(".*/Music/Radio by Paker/Radio Próba 1 \\d{8}-\\d{6}\\.mp3").matches(it.getString(0))) }
        else r.query(u, arrayOf(MediaStore.Audio.Media.IS_PENDING, MediaStore.Audio.Media.DISPLAY_NAME, MediaStore.Audio.Media.RELATIVE_PATH), null, null, null)!!.use {
            assertTrue(it.moveToFirst()); assertEquals(0, it.getInt(0)); assertEquals("Music/Radio by Paker/", it.getString(2))
            assertTrue(it.getString(1), Regex("Radio Próba 1 \\d{8}-\\d{6}\\.mp3").matches(it.getString(1)))
        }
        r.delete(u, null, null)
    }
    @Test fun nagrywaIZapisuje() = play { _, sound, js, _ ->
        js("PakerAndroid.recStart()"); wait("nie nagrywa", 10_000) { on() }; Thread.sleep(6_000)
        js("PakerAndroid.recStop()"); wait("nie skończyło", 10_000) { !on() }
        wait("brak pliku", 10_000) { Recorder.recording() != null }; check(Recorder.recording()!!, sound, 6 * 8000)
    }
    @Test fun zatrzymanieRadiaKonczyNagranie() = play { _, sound, js, c ->
        js("PakerAndroid.recStart()"); wait("nie nagrywa", 10_000) { on() }; Thread.sleep(3_000)
        inst.runOnMainSync { c.stop() }; wait("nagrywa mimo zatrzymania", 10_000) { !on() }
        wait("brak pliku", 10_000) { Recorder.recording() != null }; check(Recorder.recording()!!, sound, 3 * 8000)
    }
    @Test fun krotkaPrzerwaNieKonczyNagrania() = play { s, _, js, _ ->
        js("PakerAndroid.recStart()"); wait("nie nagrywa", 10_000) { on() }; Thread.sleep(2_000)
        s.up = false; s.cut(); Thread.sleep(2_000); s.up = true; wait("brak nowego połączenia", 10_000) { s.opened.get() >= 2 }; Thread.sleep(2_000)
        assertTrue("przerwało nagranie", on()); js("PakerAndroid.recStop()"); wait("nie skończyło", 10_000) { !on() }
        wait("brak pliku", 10_000) { Recorder.recording() != null }; inst.targetContext.contentResolver.delete(Recorder.recording()!!, null, null)
    }
    @Test fun bezStacjiNieNagrywa() {
        Recorder.ended(); var e = 0; val old = Recorder.onChange; Recorder.onChange = { e = it.optInt("error") }
        Recorder.start(inst.targetContext, "x", 0, 0); Recorder.onChange = old
        assertEquals(3, e); assertTrue(!on())
    }
}
