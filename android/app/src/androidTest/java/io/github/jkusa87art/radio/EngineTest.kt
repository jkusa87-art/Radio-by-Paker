package io.github.jkusa87art.radio

import android.content.Context
import android.os.SystemClock
import android.view.ViewGroup
import android.webkit.WebView
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** System zamyka silnik strony (brak pamięci): program zostaje, a okno wczytuje się od nowa, także po powrocie z tła. */
@RunWith(AndroidJUnit4::class)
class EngineTest {
    private val inst = InstrumentationRegistry.getInstrumentation()
    private fun web(v: ViewGroup): WebView? { for (i in 0 until v.childCount) { val c = v.getChildAt(i); if (c is WebView) return c; if (c is ViewGroup) web(c)?.let { return it } }; return null }
    private fun page(sc: ActivityScenario<MainActivity>): WebView? { var w: WebView? = null; sc.onActivity { w = web(it.findViewById(android.R.id.content)) }; return w }
    private fun ready(w: WebView): Boolean { val done = CountDownLatch(1); var r = ""; inst.runOnMainSync { w.evaluateJavascript("!!(window.Radio&&Radio.onPlayer)") { r = it.orEmpty(); done.countDown() } }; done.await(5, TimeUnit.SECONDS); return r == "true" }
    private fun fresh(sc: ActivityScenario<MainActivity>, old: WebView?): WebView {
        val end = SystemClock.elapsedRealtime() + 30_000
        while (SystemClock.elapsedRealtime() < end) { val w = page(sc); if (w != null && w !== old && ready(w)) return w; Thread.sleep(300) }
        throw AssertionError("okno nie wczytało się od nowa")
    }
    @Test fun windowComesBack() {
        inst.targetContext.getSharedPreferences("radio", Context.MODE_PRIVATE).edit().putBoolean("askedNotif", true).commit()
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            val a = fresh(sc, null); inst.runOnMainSync { a.loadUrl("chrome://kill") }
            val b = fresh(sc, a); Thread.sleep(11_000)
            sc.moveToState(Lifecycle.State.CREATED); inst.runOnMainSync { b.loadUrl("chrome://kill") }; Thread.sleep(3_000)
            sc.moveToState(Lifecycle.State.RESUMED); fresh(sc, b)
        }
    }
}
