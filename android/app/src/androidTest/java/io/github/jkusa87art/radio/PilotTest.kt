package io.github.jkusa87art.radio

import android.content.ComponentName
import android.os.SystemClock
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.net.HttpURLConnection
import java.net.URL

/** Telepilot: polecenia z drugiego telefonu, gdy okno programu nie jest otwarte (np. radio w samochodzie). */
@RunWith(AndroidJUnit4::class)
class PilotTest {
    private val inst = InstrumentationRegistry.getInstrumentation()
    private val ctx = inst.targetContext
    private lateinit var station: WeakSignalTest.Station
    private lateinit var controller: MediaController
    private fun waitFor(what: String, f: () -> Boolean) { val end = SystemClock.elapsedRealtime() + 20_000; while (SystemClock.elapsedRealtime() < end) { if (f()) return; Thread.sleep(100) }; var p = ""; inst.runOnMainSync { p = "stan ${controller.playbackState} gra ${controller.isPlaying} pwr ${controller.playWhenReady} cisza ${controller.playbackSuppressionReason} n ${controller.mediaItemCount} blad ${controller.playerError?.errorCodeName}" }
        val log = try { ProcessBuilder("logcat", "-d", "-t", "60", "RadioPaker:V", "ExoPlayerImplInternal:V", "MediaSessionService:V", "MSImplBase:V", "MediaNtfMng:V", "AudioFocusManager:V", "*:S").start().inputStream.bufferedReader().readText().takeLast(1500) } catch (e: java.io.IOException) { "" }
        throw AssertionError("$what; ${try { ask("st") } catch (e: Exception) { e }}; $p; otwarte ${station.opened.get()}; stacja ${PlaybackService.stationJson.take(120)}\n$log") }
    private fun one(id: String) = JSONObject().put("id", id).put("name", "Moja $id").put("url", StreamPolicy.testStation).put("logo", "").put("cc", "PL")
    private var base = ""
    private fun ask(path: String, method: String = "GET", root: String = base): Pair<Int, String> { val c = URL(root + path).openConnection() as HttpURLConnection; c.requestMethod = method; c.connectTimeout = 5000; c.readTimeout = 8000; val code = c.responseCode; return code to (if (code == 200) c.inputStream.bufferedReader().readText() else "").also { c.disconnect() } }
    private fun st() = JSONObject(ask("st").second)

    @Before fun start() {
        inst.runOnMainSync { ctx.stopService(android.content.Intent(ctx, PlaybackService::class.java)) }
        station = WeakSignalTest.Station(inst.context.assets.open("ton.mp3").use { it.readBytes() }); StreamPolicy.testStation = "http://127.0.0.1:${station.port}/radio"; PlaybackService.stationJson = ""
        ctx.getSharedPreferences("w", 0).edit().clear().putString("favs", JSONArray(listOf(one("a"), one("b"))).toString()).commit(); Telepilot.want(ctx, true); val key = Telepilot.newKey(ctx)
        val f = MediaController.Builder(ctx, SessionToken(ctx, ComponentName(ctx, PlaybackService::class.java))).setApplicationLooper(android.os.Looper.getMainLooper()).buildAsync(); controller = f.get(15, java.util.concurrent.TimeUnit.SECONDS)
        waitFor("serwer") { Telepilot.state(ctx).optBoolean("on") }; base = "http://127.0.0.1:47815/$key/"
    }
    @After fun stop() { inst.runOnMainSync { controller.stop(); controller.release() }; Telepilot.want(ctx, false); StreamPolicy.testStation = ""; PlaybackService.stationJson = ""; ctx.getSharedPreferences("w", 0).edit().clear().commit(); station.close() }

    @Suppress("DEPRECATION")
    private fun front() = (ctx.getSystemService(android.content.Context.ACTIVITY_SERVICE) as android.app.ActivityManager).getRunningServices(50).any { it.service.className == PlaybackService::class.java.name && it.foreground }

    /** Po „Zatrzymaj” usługa zostaje na pierwszym planie, żeby Android jej nie zamknął; po wyłączeniu Telepilota już nie. */
    @Test fun waitsAfterStop() {
        ask("do?a=play&id=a", "POST"); waitFor("gra") { st().optBoolean("on") }; waitFor("pierwszy plan") { front() }
        ask("do?a=stop", "POST"); waitFor("cisza") { st().let { !it.optBoolean("on") && !it.optBoolean("busy") } }
        val end = SystemClock.elapsedRealtime() + 5_000; while (SystemClock.elapsedRealtime() < end) { assertTrue("usługa zeszła z pierwszego planu", front()); Thread.sleep(200) }
        ask("do?a=start", "POST"); waitFor("znowu gra") { st().optBoolean("on") }; assertTrue(front())
        ask("do?a=stop", "POST"); waitFor("znowu cisza") { !st().optBoolean("on") }; Telepilot.want(ctx, false); waitFor("koniec czekania") { !front() }
        Telepilot.want(ctx, true); waitFor("włączony bez grania") { front() }
    }

    /** „Zatrzymaj” w czasie ponownego łączenia: radio nie włącza się potem samo. */
    @Test fun stopWhileReconnecting() {
        station.up = false; ask("do?a=play&id=a", "POST"); waitFor("łączy się ponownie") { PlaybackService.reconnecting }
        ask("do?a=stop", "POST"); station.up = true
        val end = SystemClock.elapsedRealtime() + 6_000; while (SystemClock.elapsedRealtime() < end) { st().let { assertTrue("ruszyło samo", !it.optBoolean("on") && !it.optBoolean("busy")) }; Thread.sleep(200) }
        ask("do?a=start", "POST"); waitFor("gra po starcie") { st().optBoolean("on") }
    }

    @Test fun secondPhone() {
        assertTrue(ask("").second.contains("Telepilot")); assertEquals(404, ask("st", root = "http://127.0.0.1:47815/zly-klucz-testowy/").first); assertEquals(404, ask("do?a=play&id=a").first); assertEquals(404, ask("do?a=quit", "POST").first)
        val l = JSONObject(ask("list?k=favs").second).getJSONArray("list"); assertEquals("Moja a", l.getJSONObject(0).getString("name")); assertEquals(false, l.getJSONObject(0).has("url"))
        ask("do?a=play&id=b", "POST"); waitFor("gra b") { st().let { it.optBoolean("on") && it.optString("id") == "b" } }
        ask("do?a=next", "POST"); waitFor("następna") { st().let { it.optBoolean("on") && it.optString("id") == "a" } }
        for (i in 1..12) { ask("do?a=stop", "POST"); waitFor("cisza $i") { st().let { !it.optBoolean("on") && !it.optBoolean("busy") } }; ask("do?a=start", "POST"); waitFor("znowu gra $i") { st().let { it.optBoolean("on") && it.optString("id") == "a" } } }
        assertEquals(200, ask("do?a=down", "POST").first); assertEquals(200, ask("do?a=up", "POST").first)
        val old = base; Telepilot.newKey(ctx); assertEquals(404, ask("st", root = old).first); Telepilot.want(ctx, false); waitFor("wyłączony") { try { ask("st"); false } catch (e: java.io.IOException) { true } }
    }
}
