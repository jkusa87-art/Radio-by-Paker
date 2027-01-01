package io.github.jkusa87art.radio

import android.content.ComponentName
import android.content.Intent
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** Pasek radia nad innymi aplikacjami: pojawia się, gdy radio gra w tle, rozwija się, zmienia stacje, otwiera program i znika. */
@RunWith(AndroidJUnit4::class)
class FloatTest {
    private val inst = InstrumentationRegistry.getInstrumentation()
    private val ctx = inst.targetContext
    private lateinit var station: WeakSignalTest.Station
    private lateinit var controller: MediaController
    private fun sh(c: String) = ParcelFileDescriptor.AutoCloseInputStream(inst.uiAutomation.executeShellCommand(c)).use { String(it.readBytes()) }
    private fun waitFor(what: String, f: () -> Boolean) { val end = SystemClock.elapsedRealtime() + 20_000; while (SystemClock.elapsedRealtime() < end) { var r = false; inst.runOnMainSync { r = f() }; if (r) return; Thread.sleep(150) }; throw AssertionError("$what; widać ${FloatBar.shown}, rozwinięty ${FloatBar.open}, „${FloatBar.label}”") }
    private fun one(id: String, what: String = "") = JSONObject().put("id", id).put("name", "Moja $id").put("url", StreamPolicy.testStation + what).put("logo", "").put("cc", "PL")
    private fun all(v: View): List<View> = listOf(v) + if (v is ViewGroup) (0 until v.childCount).flatMap { all(v.getChildAt(it)) } else emptyList()
    /** Prawdziwe dotknięcie ekranu w środku przycisku o danym opisie. */
    private fun tap(label: Int) {
        var x = 0; var y = 0; val text = ctx.getString(label)
        inst.runOnMainSync { val v = all(FloatBar.window!!).first { it.contentDescription == text && it.isShown }; val at = IntArray(2); v.getLocationOnScreen(at); x = at[0] + v.width / 2; y = at[1] + v.height / 2 }
        sh("input tap $x $y")
    }

    @Before fun start() {
        inst.runOnMainSync { ctx.stopService(Intent(ctx, PlaybackService::class.java)) }
        sh("appops set ${ctx.packageName} SYSTEM_ALERT_WINDOW allow"); sh("input keyevent HOME")
        station = WeakSignalTest.Station(inst.context.assets.open("ton.mp3").use { it.readBytes() }); StreamPolicy.testStation = "http://127.0.0.1:${station.port}/radio"; PlaybackService.stationJson = one("a").toString()
        val l = JSONArray(listOf(one("a"), one("b"), one("c"))).toString(); ctx.getSharedPreferences("w", 0).edit().clear().putString("favs", l).putString("line", l).commit()
        ctx.getSharedPreferences("radio", 0).edit().remove("floatRight").remove("floatY").commit()
        inst.runOnMainSync { FloatBar.front(false); FloatBar.want(ctx, true) }
        controller = MediaController.Builder(ctx, SessionToken(ctx, ComponentName(ctx, PlaybackService::class.java))).setApplicationLooper(android.os.Looper.getMainLooper()).buildAsync().get(15, java.util.concurrent.TimeUnit.SECONDS)
    }
    @After fun stop() {
        inst.runOnMainSync { FloatBar.want(ctx, false); controller.stop(); controller.release() }; StreamPolicy.testStation = ""; PlaybackService.stationJson = ""; ctx.getSharedPreferences("w", 0).edit().clear().commit(); station.close()
        sh("appops set ${ctx.packageName} SYSTEM_ALERT_WINDOW default")
    }
    private fun play() { inst.runOnMainSync { controller.setMediaItem(androidx.media3.common.MediaItem.Builder().setMediaId("a").build()); controller.prepare(); controller.play() } }

    /** „Ucieknij od reklam” z paska: ulubiona z piosenką, powrót przyciskiem i sam, anulowanie, brak piosenek. */
    @Test fun escapeAds() {
        fun favs(vararg s: JSONObject) = ctx.getSharedPreferences("w", 0).edit().putString("favs", JSONArray(s.toList()).toString()).commit()
        fun press(text: String) { var x = 0; var y = 0; inst.runOnMainSync { val v = all(FloatBar.window!!).first { it.contentDescription == text && it.isShown }; val at = IntArray(2); v.getLocationOnScreen(at); x = at[0] + v.width / 2; y = at[1] + v.height / 2 }; sh("input tap $x $y") }
        fun says(text: String) = FloatBar.window?.let { w -> all(w).any { it.contentDescription == text && it.isShown } } == true
        fun unfold() { var o = false; inst.runOnMainSync { o = FloatBar.open }; if (o) { tap(R.string.app_name); waitFor("zwinięcie") { !FloatBar.open }; Thread.sleep(400) }; tap(R.string.app_name); waitFor("rozwinięcie") { FloatBar.open }; Thread.sleep(400) }
        val flee = ctx.getString(R.string.f_dodge); val home = ctx.getString(R.string.f_back, "Moja a")
        try {
            favs(one("a", "?reklama"), one("b", "?reklama"), one("c", "?piosenka")); play(); waitFor("pasek") { FloatBar.shown && FloatBar.label == "Moja a" && controller.isPlaying }
            Thread.sleep(800); unfold(); waitFor("przycisk ucieczki") { says(flee) }; press(flee)
            waitFor("stacja z piosenką") { FloatBar.label == "Moja c" && controller.isPlaying && says(home) }; Thread.sleep(300); sh("screencap -p /sdcard/ucieczka.png")
            unfold(); inst.runOnMainSync { val at = IntArray(2); val b = FloatBar.window!!; b.getLocationOnScreen(at); assertTrue("wystaje", at[0] >= 0 && at[0] + b.width <= ctx.resources.displayMetrics.widthPixels) }
            press(home); waitFor("powrót przyciskiem") { FloatBar.label == "Moja a" && says(flee) && controller.isPlaying }
            Dodge.stayMs = 5_000; unfold(); press(flee); waitFor("druga ucieczka") { FloatBar.label == "Moja c" }; waitFor("powrót sam") { FloatBar.label == "Moja a" && controller.isPlaying }
            unfold(); press(flee); waitFor("trzecia ucieczka") { FloatBar.label == "Moja c" }; inst.runOnMainSync { controller.stop() }; Thread.sleep(7_000); inst.runOnMainSync { assertEquals("Moja c", FloatBar.label); assertFalse(controller.isPlaying) }
            favs(one("a", "?reklama"), one("b", "?reklama")); play(); waitFor("gra znowu") { controller.isPlaying && FloatBar.label == "Moja a" }; Thread.sleep(500); unfold(); press(flee); waitFor("nigdzie nie ma piosenki") { says(ctx.getString(R.string.f_none)) }
            inst.runOnMainSync { assertEquals("Moja a", FloatBar.label); assertTrue(controller.isPlaying) }
        } finally { Dodge.stayMs = 180_000 }
    }

    @Test fun barOverOtherApps() {
        assertFalse("pasek bez grania", FloatBar.shown)
        play(); waitFor("pasek po włączeniu stacji") { FloatBar.shown && FloatBar.label == "Moja a" }; assertFalse(FloatBar.open)
        Thread.sleep(800); tap(R.string.app_name); waitFor("rozwinięcie") { FloatBar.open }
        Thread.sleep(600); sh("screencap -p /sdcard/pasek.png")
        inst.runOnMainSync { for (k in intArrayOf(R.string.f_prev, R.string.f_stop, R.string.f_next, R.string.f_open, R.string.f_close)) { val v = all(FloatBar.window!!).first { it.contentDescription == ctx.getString(k) }; val r = android.graphics.Rect(); assertTrue("ucięty przycisk: ${v.contentDescription}", v.getGlobalVisibleRect(r) && r.width() == v.width && r.height() == v.height) } }
        tap(R.string.f_next); waitFor("następna stacja") { FloatBar.label == "Moja b" }
        tap(R.string.f_prev); waitFor("poprzednia stacja") { FloatBar.label == "Moja a" }
        tap(R.string.f_stop); waitFor("zatrzymanie") { !controller.isPlaying }; assertTrue("pasek znika od razu po zatrzymaniu", FloatBar.shown)
        waitFor("przycisk włączenia") { all(FloatBar.window!!).any { it.contentDescription == ctx.getString(R.string.f_play) } }
        tap(R.string.f_play); waitFor("gra znowu") { controller.isPlaying }
        waitFor("sam się zwija") { !FloatBar.open }
        // przesunięcie na prawą stronę zostaje zapamiętane
        var x = 0; var y = 0; val w = ctx.resources.displayMetrics.widthPixels; inst.runOnMainSync { val at = IntArray(2); FloatBar.window!!.getLocationOnScreen(at); x = at[0] + 40; y = at[1] + 40 }
        sh("input swipe $x $y ${w - 40} ${y + 60} 400"); waitFor("zapis miejsca") { ctx.getSharedPreferences("radio", 0).getBoolean("floatRight", false) }; assertFalse(FloatBar.open)
        Thread.sleep(500); tap(R.string.app_name); waitFor("rozwinięcie z prawej") { FloatBar.open }; Thread.sleep(400)
        inst.runOnMainSync { val at = IntArray(2); val b = FloatBar.window!!; b.getLocationOnScreen(at); assertTrue("wystaje: ${at[0]} + ${b.width} z $w", at[0] >= 0 && at[0] + b.width <= w) }
        // krzyżyk chowa pasek, a radio gra dalej
        tap(R.string.f_close); waitFor("schowanie") { !FloatBar.shown }; inst.runOnMainSync { assertTrue(controller.isPlaying) }
        // otwarcie programu i wyjście z niego: najpierw paska nie ma, potem wraca
        inst.runOnMainSync { FloatBar.front(true) }; Thread.sleep(500); assertFalse(FloatBar.shown); inst.runOnMainSync { FloatBar.front(false) }; waitFor("powrót po wyjściu z programu") { FloatBar.shown }
        inst.runOnMainSync { FloatBar.want(ctx, false) }; waitFor("wyłączenie w Narzędziach") { !FloatBar.shown }; assertEquals("", FloatBar.label)
    }
}
