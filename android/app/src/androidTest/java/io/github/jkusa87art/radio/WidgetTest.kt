package io.github.jkusa87art.radio

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.PixelFormat
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.TextView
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

/** Widżety, ściszanie przed końcem timera snu i statystyki słuchania. */
@RunWith(AndroidJUnit4::class)
class WidgetTest {
    private val inst = InstrumentationRegistry.getInstrumentation()
    private val ctx = inst.targetContext
    private lateinit var station: WeakSignalTest.Station
    private lateinit var controller: MediaController
    private fun sh(c: String) = ParcelFileDescriptor.AutoCloseInputStream(inst.uiAutomation.executeShellCommand(c)).use { String(it.readBytes()) }
    private fun waitFor(what: String, f: () -> Boolean) { val end = SystemClock.elapsedRealtime() + 20_000; while (SystemClock.elapsedRealtime() < end) { var r = false; inst.runOnMainSync { r = f() }; if (r) return; Thread.sleep(100) }; throw AssertionError("$what; stan ${PlaybackService.face}") }
    private fun one(id: String) = JSONObject().put("id", id).put("name", "Moja $id").put("url", StreamPolicy.testStation).put("logo", "").put("cc", "PL")
    private fun put(k: String, l: List<JSONObject>) = ctx.getSharedPreferences("w", 0).edit().putString(k, JSONArray(l).toString()).commit()
    private fun click(action: String, id: String = "") = ctx.sendBroadcast(Intent(ctx, RadioWidget::class.java).setAction(action).setData(Uri.fromParts("station", id, null)))
    private fun name() = PlaybackService.face?.optString("name")

    @Before fun start() {
        inst.runOnMainSync { ctx.stopService(Intent(ctx, PlaybackService::class.java)) }
        sh("appops set ${ctx.packageName} SYSTEM_ALERT_WINDOW allow"); sh("input keyevent HOME")
        station = WeakSignalTest.Station(inst.context.assets.open("ton.mp3").use { it.readBytes() }); StreamPolicy.testStation = "http://127.0.0.1:${station.port}/radio"; PlaybackService.stationJson = ""
        ctx.getSharedPreferences("w", 0).edit().clear().commit(); ctx.getSharedPreferences("stats", 0).edit().clear().commit()
        put("favs", "abcdefg".map { one(it.toString()) }); put("recent", listOf(one("b"))); put("line", "abc".map { one(it.toString()) })
        controller = MediaController.Builder(ctx, SessionToken(ctx, ComponentName(ctx, PlaybackService::class.java))).setApplicationLooper(android.os.Looper.getMainLooper()).buildAsync().get(15, java.util.concurrent.TimeUnit.SECONDS)
    }
    @After fun stop() {
        PlaybackService.sleepTimer(0); PlaybackService.fadeMs = 60_000; inst.runOnMainSync { controller.stop(); controller.release() }; StreamPolicy.testStation = ""; PlaybackService.stationJson = ""
        ctx.getSharedPreferences("w", 0).edit().clear().commit(); station.close(); sh("appops set ${ctx.packageName} SYSTEM_ALERT_WINDOW default")
    }

    @Test fun buttonsAndFavourites() {
        click(RadioWidget.ACTION_TOGGLE); waitFor("ostatnio słuchana stacja") { controller.isPlaying && name() == "Moja b" }
        click(RadioWidget.ACTION_NEXT); waitFor("następna") { controller.isPlaying && name() == "Moja c" }
        click(RadioWidget.ACTION_PREV); waitFor("poprzednia") { controller.isPlaying && name() == "Moja b" }
        click(RadioWidget.ACTION_STATION, "e"); waitFor("ulubiona") { controller.isPlaying && name() == "Moja e" && PlaybackService.face?.optString("title") == "Paker - Test" }
        // prawdziwy wygląd dużego widżetu, niskiego i wysokiego, na ekranie
        val wm = ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager; val d = ctx.resources.displayMetrics.density; val w = ctx.resources.displayMetrics.widthPixels - (24 * d).toInt()
        val shown = ArrayList<View>()
        for ((i, h) in listOf(70, 130, 210, 150).withIndex()) {
            val views = if (i == 0) RadioWidget.small(ctx) else RadioWidget.big(ctx, i == 2, true, i == 3)
            inst.runOnMainSync {
                val box = FrameLayout(ctx); val v = views.apply(ctx, box); box.addView(v); shown.add(box)
                wm.addView(box, WindowManager.LayoutParams(if (i == 3) (215 * d).toInt() else if (i == 0) w else maxOf(w, (300 * d).toInt()), (h * d).toInt(), WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE, PixelFormat.TRANSLUCENT).apply { gravity = android.view.Gravity.TOP; y = (listOf(20, 100, 240, 460)[i] * d).toInt() })
            }
        }
        Thread.sleep(700); sh("screencap -p /sdcard/widzet.png")
        inst.runOnMainSync {
            val low = shown[1]; val high = shown[2]
            assertEquals("Paker - Test", low.findViewById<TextView>(R.id.w_name).text.toString()); assertEquals("Moja e", low.findViewById<TextView>(R.id.w_sub).text.toString())
            assertEquals(ctx.getString(R.string.f_stop), low.findViewById<View>(R.id.w_play).contentDescription)
            assertEquals(View.VISIBLE, low.findViewById<View>(R.id.w_row1).visibility); assertEquals(View.GONE, low.findViewById<View>(R.id.w_row2).visibility); assertEquals(View.VISIBLE, high.findViewById<View>(R.id.w_row2).visibility)
            assertEquals("Moja g", high.findViewById<View>(R.id.w_f7).contentDescription); assertEquals(View.INVISIBLE, high.findViewById<View>(R.id.w_f8).visibility)
            for (v in listOf(low, high, shown[3])) for (id in intArrayOf(R.id.w_logo, R.id.w_prev, R.id.w_play, R.id.w_next, R.id.w_f1, R.id.w_f5)) { val x = v.findViewById<View>(id); assertTrue("za mały element ${ctx.resources.getResourceEntryName(id)} ${x.width / d}x${x.height / d}", x.width >= 32 * d && x.height >= 34 * d); val r = android.graphics.Rect(); assertTrue("ucięty ${ctx.resources.getResourceEntryName(id)}", x.getGlobalVisibleRect(r) && r.width() == x.width) }
            assertTrue("brak miejsca na nazwę", shown.drop(1).all { it.findViewById<View>(R.id.w_name).width >= 70 * d })
            shown.forEach { wm.removeView(it) }
        }
        click(RadioWidget.ACTION_TOGGLE); waitFor("zatrzymanie") { !controller.isPlaying && PlaybackService.face?.optBoolean("on") == false }
        // usunięta z ulubionych stacja nic nie psuje
        click(RadioWidget.ACTION_STATION, "nie-ma"); Thread.sleep(2_500); inst.runOnMainSync { assertFalse(controller.isPlaying) }
        click(RadioWidget.ACTION_TOGGLE); waitFor("znowu gra") { controller.isPlaying && name() == "Moja e" }
    }

    @Test fun sleepFadesOut() {
        click(RadioWidget.ACTION_STATION, "a"); waitFor("gra") { controller.isPlaying }; inst.runOnMainSync { controller.volume = 0.8f }; waitFor("głośność") { controller.volume == 0.8f }
        PlaybackService.fadeMs = 6_000; PlaybackService.sleepTimer(8_000); Thread.sleep(1_000); inst.runOnMainSync { assertEquals(0.8f, controller.volume, 0.01f) }
        waitFor("ciszej") { controller.isPlaying && controller.volume < 0.3f && controller.volume > 0f }; waitFor("koniec") { !controller.isPlaying }; waitFor("dawna głośność") { controller.volume == 0.8f }
        // wyłączony w trakcie ściszania
        click(RadioWidget.ACTION_STATION, "a"); waitFor("gra znowu") { controller.isPlaying }; PlaybackService.sleepTimer(6_000); waitFor("ścisza") { controller.volume < 0.5f }; PlaybackService.sleepTimer(0); waitFor("wraca") { controller.volume == 0.8f }
        Thread.sleep(6_000); inst.runOnMainSync { assertTrue("radio gra dalej", controller.isPlaying) }
    }

    @Test fun statistics() {
        click(RadioWidget.ACTION_STATION, "a"); waitFor("gra") { controller.isPlaying }; Thread.sleep(4_000); inst.runOnMainSync { controller.stop() }
        fun sec(): Int { val d = JSONObject(Stats.json(ctx)).optJSONObject("d") ?: return 0; return d.keys().asSequence().sumOf { d.getJSONObject(it).optInt("a") } }
        waitFor("zapis czasu") { sec() in 3..8 }; assertEquals("Moja a", JSONObject(Stats.json(ctx)).getJSONObject("n").getJSONArray("a").getString(0))
        Stats.set(ctx, false); Stats.add(ctx, one("a"), 100); assertTrue(sec() < 10); Stats.set(ctx, true); Stats.add(ctx, one("a"), 100); assertTrue(sec() > 100); Stats.clear(ctx); assertEquals(0, sec())
    }
}
