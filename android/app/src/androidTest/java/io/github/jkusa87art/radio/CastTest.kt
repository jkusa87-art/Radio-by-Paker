package io.github.jkusa87art.radio

import android.os.SystemClock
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
import java.io.DataInputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.concurrent.thread

/** Przesyłanie na udawany Chromecast i udawany odtwarzacz DLNA, które działają w teście. */
@RunWith(AndroidJUnit4::class)
class CastTest {
    private val inst = InstrumentationRegistry.getInstrumentation(); private val ctx = inst.targetContext
    private val here = InetAddress.getByName("127.0.0.1")
    private lateinit var station: WeakSignalTest.Station
    private val events = CopyOnWriteArrayList<JSONObject>(); private val seen = CopyOnWriteArrayList<String>(); private var server: ServerSocket? = null
    private fun waitFor(ms: Long, what: () -> String, f: () -> Boolean) { val end = SystemClock.elapsedRealtime() + ms; while (SystemClock.elapsedRealtime() < end) { if (f()) return; Thread.sleep(40) }; throw AssertionError(what()) }

    @Before fun start() {
        ctx.getSharedPreferences("radio", 0).edit().putBoolean("allowHttp", true).commit()
        station = WeakSignalTest.Station(inst.context.assets.open("ton.mp3").use { it.readBytes() }); StreamPolicy.testStation = "http://127.0.0.1:${station.port}/radio"
        Caster.onEvent = { events.add(JSONObject(it.toString())) }
    }
    @After fun stop() { Caster.stop(ctx); Thread.sleep(500); Caster.onEvent = null; Caster.plainSocket = false; StreamPolicy.testStation = ""; server?.close(); station.close() }

    /** Udawany Chromecast: te same ramki co prawdziwy. */
    private fun chromecast(fail: Boolean = false): Caster.Device {
        Caster.plainSocket = true; val s = ServerSocket(0, 5, here); server = s
        thread(isDaemon = true) { try { while (true) { val c = s.accept(); thread(isDaemon = true) { try { talk(c, fail) } catch (_: Exception) { } } } } catch (_: Exception) { } }
        return Caster.Device("Salon", Caster.Kind.CHROMECAST, here, s.localPort).also { Caster.add(it) }
    }
    @Volatile private var line: Socket? = null
    private fun say(o: OutputStream, from: String, ns: String, m: JSONObject) { val b = Caster.encode(from, "sender-paker", "urn:x-cast:com.google.cast.$ns", m.toString()); synchronized(o) { java.io.DataOutputStream(o).writeInt(b.size); o.write(b); o.flush() } }
    private fun status(id: Int, app: Boolean) = JSONObject().put("type", "RECEIVER_STATUS").put("requestId", id).put("status", JSONObject().put("volume", JSONObject().put("level", 0.4)).apply { if (app) put("applications", JSONArray().put(JSONObject().put("appId", "CC1AD845").put("sessionId", "sesja").put("transportId", "tor"))) })
    private fun talk(c: Socket, fail: Boolean) {
        line = c; val i = DataInputStream(c.getInputStream()); val o = c.getOutputStream()
        while (true) {
            val b = ByteArray(i.readInt()); i.readFully(b); val (_, ns, text) = Caster.decode(b)!!; val m = JSONObject(text); val id = m.optInt("requestId"); seen.add(m.getString("type") + " " + text)
            when (m.getString("type")) {
                "LAUNCH" -> { say(o, "receiver-0", "receiver", status(0, false)); say(o, "receiver-0", "tp.heartbeat", JSONObject().put("type", "PING")); say(o, "receiver-0", "receiver", status(id, true)) }
                "LOAD" -> { assertTrue(ns.endsWith("media")); say(o, "tor", "media", if (fail) JSONObject().put("type", "LOAD_FAILED").put("requestId", id) else JSONObject().put("type", "MEDIA_STATUS").put("requestId", id).put("status", JSONArray().put(JSONObject().put("playerState", "BUFFERING")))) }
                "SET_VOLUME" -> say(o, "receiver-0", "receiver", status(id, true))
            }
        }
    }
    private fun play(d: Caster.Device, name: String = "Radio & Test") = Caster.play(ctx, d.id, StreamPolicy.testStation, name, "", "MP3")

    @Test fun chromecastPlaysAndObeys() {
        val d = chromecast(); play(d)
        waitFor(15_000, { "gra: $events $seen" }) { events.any { it.optString("playing") == d.id } }
        val load = JSONObject(seen.first { it.startsWith("LOAD ") }.substringAfter(' ')); val media = load.getJSONObject("media")
        assertEquals("sesja", load.getString("sessionId")); assertEquals(StreamPolicy.testStation, media.getString("contentId")); assertEquals("audio/mpeg", media.getString("contentType")); assertEquals("LIVE", media.getString("streamType")); assertEquals("Radio & Test", media.getJSONObject("metadata").getString("title"))
        waitFor(3_000, { "PONG: $seen" }) { seen.any { it.startsWith("PONG") } }
        assertEquals(d.id, JSONObject(Caster.state()).getString("host"))
        Caster.nudge(0.05f); waitFor(3_000, { "głośność: $seen" }) { seen.any { it.startsWith("SET_VOLUME") && Math.abs(JSONObject(it.substringAfter(' ')).getJSONObject("volume").getDouble("level") - 0.45) < 0.01 } }
        play(d, "Druga"); waitFor(8_000, { "druga stacja: $seen" }) { seen.count { it.startsWith("LOAD ") } == 2 }; assertEquals("bez ponownego uruchamiania", 1, seen.count { it.startsWith("LAUNCH") })
        Caster.stop(ctx); waitFor(5_000, { "stop: $seen" }) { seen.any { it.startsWith("STOP") } }; assertEquals("", Caster.state())
        assertTrue("$events", events.none { it.has("error") || it.has("ended") })
    }
    @Test fun failureIsReported() { play(chromecast(true)); waitFor(15_000, { "błąd: $events" }) { events.any { it.has("error") } }; assertEquals("", Caster.state()) }
    @Test fun switchedOffDeviceEndsCasting() {
        val d = chromecast(); play(d); waitFor(15_000, { "gra: $events" }) { events.any { it.has("playing") } }
        line!!.close(); waitFor(8_000, { "koniec: $events" }) { events.any { it.has("ended") } }; assertEquals("", Caster.state())
    }

    @Test fun dlnaPlays() {
        val s = ServerSocket(0, 10, here); server = s; var volume = 30
        thread(isDaemon = true) { try { while (true) s.accept().use { c ->
            val r = c.getInputStream().bufferedReader(); val first = r.readLine(); var len = 0; var act = ""
            while (true) { val l = r.readLine() ?: break; if (l.isEmpty()) break; if (l.startsWith("Content-Length:", true)) len = l.substringAfter(':').trim().toInt(); if (l.startsWith("SOAPACTION", true)) act = l.substringAfter('#').trim('"') }
            val body = CharArray(len).let { b -> var n = 0; while (n < len) n += r.read(b, n, len - n); String(b) }
            if (act.isNotEmpty()) seen.add("$act $body")
            if (act == "SetVolume") volume = Regex("<DesiredVolume>(\\d+)").find(body)!!.groupValues[1].toInt()
            val out = if (first.startsWith("GET")) "<root xmlns=\"urn:schemas-upnp-org:device-1-0\"><device><friendlyName>Kuchnia &amp; Salon</friendlyName><serviceList><service><serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType><controlURL>/rc</controlURL></service><service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>av</controlURL></service></serviceList></device></root>" else "<e><CurrentVolume>$volume</CurrentVolume></e>"
            val bad = act == "Play" && seen.count { it.startsWith("Play") } == 1 // pierwsze „Play” bywa za wcześnie
            c.getOutputStream().apply { write("HTTP/1.1 ${if (bad) "500 X" else "200 OK"}\r\nContent-Length: ${out.toByteArray().size}\r\nConnection: close\r\n\r\n$out".toByteArray()); flush() }
        } } catch (_: Exception) { } }
        val d = Caster.describe("http://127.0.0.1:${s.localPort}/opis.xml", here)!!; assertEquals("Kuchnia & Salon", d.name); Caster.add(d); play(d)
        waitFor(15_000, { "gra: $events $seen" }) { events.any { it.optString("playing") == d.id } }
        val set = seen.first { it.startsWith("SetAVTransportURI") }; assertTrue(set, set.contains("<CurrentURI>${StreamPolicy.testStation}</CurrentURI>")); assertTrue(set, set.contains("Radio &amp;amp;amp; Test") || set.contains("Radio &amp;amp; Test"))
        Caster.nudge(0.05f); waitFor(5_000, { "głośność $volume" }) { volume == 35 }
        Caster.stop(ctx); waitFor(5_000, { "stop $seen" }) { seen.count { it.startsWith("Stop") } == 2 }
    }
    /** Strumień https idzie przez telefon: tylko do wybranego urządzenia i tylko pod losowym adresem. */
    @Test fun relayPassesSound() {
        val r = Caster.Relay(here, StreamPolicy.testStation, "audio/mpeg", true)
        try {
            val c = URL(r.address).openConnection() as HttpURLConnection; c.readTimeout = 8_000; assertEquals(200, c.responseCode); assertEquals("audio/mpeg", c.contentType)
            val b = ByteArray(30_000); DataInputStream(c.inputStream).readFully(b); assertTrue(b.any { it.toInt() != 0 })
            station.cut(); DataInputStream(c.inputStream).readFully(b); c.disconnect() // zerwane połączenie ze stacją naprawia telefon
            assertEquals(404, (URL(r.address.substringBeforeLast('/') + "/inny.mp3").openConnection() as HttpURLConnection).responseCode)
        } finally { r.close() }
    }
}
