package io.github.jkusa87art.radio

import android.content.Context
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.view.ViewGroup
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Zgoda na pasek nad mapą na prawdziwych ekranach Androida: odmowa, instrukcja, informacje o aplikacji, ponownie ekran zgody, zgoda. */
@RunWith(AndroidJUnit4::class)
class UnlockTest {
    private val inst = InstrumentationRegistry.getInstrumentation()
    private val ctx = inst.targetContext
    private fun sh(c: String) = ParcelFileDescriptor.AutoCloseInputStream(inst.uiAutomation.executeShellCommand(c)).use { String(it.readBytes()) }
    private fun web(v: ViewGroup): WebView? { for (i in 0 until v.childCount) { val c = v.getChildAt(i); if (c is WebView) return c; if (c is ViewGroup) web(c)?.let { return it } }; return null }
    private fun wait(what: String, f: () -> Boolean) { val end = SystemClock.elapsedRealtime() + 20_000; while (SystemClock.elapsedRealtime() < end) { if (f()) return; Thread.sleep(200) }; throw AssertionError("$what; na wierzchu: ${top()}") }
    private fun top() = sh("dumpsys activity activities").lineSequence().firstOrNull { "topResumedActivity" in it }.orEmpty()
    private fun settings() = "settings" in top().lowercase()
    private fun mine() = "${ctx.packageName}/" in top()

    @After fun clean() { sh("appops set ${ctx.packageName} SYSTEM_ALERT_WINDOW default"); ctx.getSharedPreferences("radio", Context.MODE_PRIVATE).edit().remove("float").commit() }

    @Test fun blockedPermission() {
        sh("appops set ${ctx.packageName} SYSTEM_ALERT_WINDOW default")
        ctx.getSharedPreferences("radio", Context.MODE_PRIVATE).edit().putBoolean("askedNotif", true).commit()
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            lateinit var page: WebView; sc.onActivity { page = web(it.findViewById(android.R.id.content))!! }
            fun js(s: String): String { val done = CountDownLatch(1); var r = ""; inst.runOnMainSync { page.evaluateJavascript(s) { r = it.orEmpty(); done.countDown() } }; done.await(5, TimeUnit.SECONDS); return r }
            fun back() { sh("input keyevent BACK"); wait("powrót do radia") { mine() } }
            wait("strona programu") { js("!!(window.Radio&&Radio.onFloat)") == "true" }; Thread.sleep(1_000)
            js("PakerAndroid.setFloat(true)"); wait("ekran zgody") { settings() }; Thread.sleep(800); back()
            wait("instrukcja") { js("!!document.querySelector('#fli')") == "true" }
            js("document.querySelector('#fli').click()"); wait("informacje o aplikacji") { settings() }; Thread.sleep(800)
            sh("input keyevent BACK"); Thread.sleep(2_500); wait("ponownie ekran zgody") { settings() }
            sh("appops set ${ctx.packageName} SYSTEM_ALERT_WINDOW allow"); back()
            wait("pasek włączony, bez instrukcji") { js("PakerAndroid.floatState()+!!document.querySelector('#fli')") == "\"onfalse\"" }
        }
    }
}
