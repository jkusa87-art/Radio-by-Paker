package io.github.jkusa87art.radio

import android.content.Context
import android.os.SystemClock
import android.view.ViewGroup
import android.webkit.WebView
import androidx.media3.session.MediaController
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** Wyjście z programu: na telewizorze radio cichnie, na telefonie gra dalej. */
@RunWith(AndroidJUnit4::class)
class LeaveTest {
    private val inst = InstrumentationRegistry.getInstrumentation()
    @After fun phone() { MainActivity.likeTv = false; StreamPolicy.testStation = "" }
    private fun web(v: ViewGroup): WebView? { for (i in 0 until v.childCount) { val c = v.getChildAt(i); if (c is WebView) return c; if (c is ViewGroup) web(c)?.let { return it } }; return null }
    private fun home() { inst.uiAutomation.executeShellCommand("input keyevent KEYCODE_HOME").close() }

    private fun leave(tv: Boolean) {
        MainActivity.likeTv = tv
        inst.targetContext.getSharedPreferences("radio", Context.MODE_PRIVATE).edit().putBoolean("allowHttp", true).putBoolean("askedNotif", true).commit()
        val s = WeakSignalTest.Station(inst.context.assets.open("ton.mp3").use { it.readBytes() })
        StreamPolicy.testStation = "http://127.0.0.1:${s.port}/radio"
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            var c: MediaController? = null
            fun plays(): Boolean { var r = false; inst.runOnMainSync { r = c?.isPlaying == true }; return r }
            fun wait(what: String, ms: Long, f: () -> Boolean) { val e = SystemClock.elapsedRealtime() + ms; while (SystemClock.elapsedRealtime() < e) { if (f()) return; Thread.sleep(100) }; throw AssertionError(what) }
            wait("połączenie z usługą", 20_000) { sc.onActivity { a -> val f = MainActivity::class.java.getDeclaredField("controller"); f.isAccessible = true; c = f.get(a) as MediaController? }; c != null }
            sc.onActivity { a -> web(a.findViewById(android.R.id.content))!!.evaluateJavascript("PakerAndroid.play('http://127.0.0.1:${s.port}/radio','Test','','{\"id\":\"t\",\"name\":\"Test\",\"url\":\"http://127.0.0.1:${s.port}/radio\"}');true", null) }
            wait("radio nie gra", 30_000) { plays() }
            home()
            if (tv) wait("po wyjściu radio gra dalej", 8_000) { !plays() } else { Thread.sleep(5_000); assertTrue("telefon: radio ucichło po wyjściu", plays()) }
            inst.runOnMainSync { c?.stop(); c?.clearMediaItems() }
        }
        s.close()
    }
    @Test fun telewizorCichnie() = leave(true)
    @Test fun telefonGraDalej() = leave(false)
}
