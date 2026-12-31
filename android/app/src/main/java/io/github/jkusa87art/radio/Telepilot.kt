package io.github.jkusa87art.radio

import android.content.Context
import android.os.SystemClock
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.SynchronousQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/** Telepilot: pasażer albo ktoś z domowników steruje radiem ze swojego telefonu, w przeglądarce: http://adres:47815/<klucz>/.
 *  Strona to shared/pilot.html. Bez klucza z kodu QR serwer odpowiada 404. Działa, dopóki działa usługa radia. */
internal object Telepilot {
    private const val PORT = 47815
    private val ACTIONS = setOf("play", "start", "stop", "next", "prev", "up", "down")
    @Volatile private var server: ServerSocket? = null
    @Volatile private var seen = -60_000L
    /** Usługa radia: wykonuje polecenie {a, id, k, q} i zwraca odpowiedź (null: nie teraz). */
    @Volatile private var ask: ((JSONObject) -> JSONObject?)? = null
    /** Usługa radia: Telepilot właśnie włączono albo wyłączono. */
    @Volatile var onWant: ((Boolean) -> Unit)? = null
    @Volatile private var page = ByteArray(0)

    private fun prefs(ctx: Context) = ctx.getSharedPreferences("radio", 0)
    fun wanted(ctx: Context) = prefs(ctx).getBoolean("pilot", false)
    private fun key(ctx: Context): String = prefs(ctx).getString("pilotKey", null) ?: newKey(ctx)
    fun newKey(ctx: Context): String { val b = ByteArray(12); SecureRandom().nextBytes(b); return Base64.encodeToString(b, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING).also { prefs(ctx).edit().putString("pilotKey", it).apply() } }
    fun want(ctx: Context, on: Boolean) { prefs(ctx).edit().putBoolean("pilot", on).apply(); val f = ask; if (!on) close() else if (f != null) open(ctx, f); onWant?.invoke(on) }

    /** Wywołuje usługa przy starcie; serwer rusza tylko, gdy Telepilot jest włączony. */
    fun attach(ctx: Context, f: (JSONObject) -> JSONObject?) { ask = f; if (wanted(ctx)) open(ctx, f) }
    fun detach() { ask = null; onWant = null; close() }
    @Synchronized private fun close() { val s = server; server = null; try { s?.close() } catch (e: java.io.IOException) { /* już zamknięty */ } }
    @Synchronized private fun open(ctx: Context, f: (JSONObject) -> JSONObject?) {
        if (server != null) return; val app = ctx.applicationContext
        val s = try { ServerSocket(PORT, 16) } catch (e: java.io.IOException) { try { ServerSocket(0, 16) } catch (e: java.io.IOException) { return } }
        server = s
        Thread({
            val pool = ThreadPoolExecutor(0, 12, 20, TimeUnit.SECONDS, SynchronousQueue())
            if (page.isEmpty()) page = app.assets.open("pilot.html").use { it.readBytes() }
            while (server === s) {
                val c = try { s.accept() } catch (e: java.io.IOException) { break }
                try { pool.execute { c.use { try { serve(app, it, f) } catch (e: Exception) { /* telefon się rozłączył */ } } } } catch (e: java.util.concurrent.RejectedExecutionException) { try { c.close() } catch (e: java.io.IOException) { /* zamknięte */ } }
            }
            pool.shutdown()
        }, "telepilot").apply { isDaemon = true; start() }
    }

    private fun head(c: Socket): String {
        val i = c.getInputStream(); val b = StringBuilder(); val end = SystemClock.elapsedRealtime() + 5_000
        while (b.length < 8192 && SystemClock.elapsedRealtime() < end) { val x = i.read(); if (x < 0) break; b.append(x.toChar()); if (x == 10 && b.endsWith("\r\n\r\n")) return b.lineSequence().first() }
        return ""
    }
    private fun send(c: Socket, code: String, type: String, body: ByteArray, extra: String = "") {
        c.getOutputStream().apply { write("HTTP/1.1 $code\r\nContent-Type: $type\r\nContent-Length: ${body.size}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nX-Frame-Options: DENY\r\n${extra}Connection: close\r\n\r\n".toByteArray()); write(body); flush() }
    }
    private fun serve(ctx: Context, c: Socket, f: (JSONObject) -> JSONObject?) {
        c.soTimeout = 5_000; val r = head(c).trim().split(' '); val m = if (r.size == 3) Regex("^/([\\w-]+)/(\\w*)(?:\\?(.*))?$").find(r[1]) else null
        val none = { send(c, "404 Not Found", "text/plain", ByteArray(0)) }
        if (m == null || !MessageDigest.isEqual(m.groupValues[1].toByteArray(), key(ctx).toByteArray())) { none(); return }
        val what = m.groupValues[2]; val get = r[0] == "GET"
        if (get && what.isEmpty()) { send(c, "200 OK", "text/html; charset=utf-8", page, "Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src http: https:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'\r\n"); return }
        val p = m.groupValues[3].split('&').mapNotNull { x -> val i = x.indexOf('='); if (i < 1) null else x.substring(0, i) to URLDecoder.decode(x.substring(i + 1), "UTF-8").take(300) }.toMap()
        val cmd = when { get && what == "st" -> JSONObject().put("a", "st"); get && what == "list" -> JSONObject().put("a", "list").put("k", p["k"].orEmpty()).put("q", p["q"].orEmpty().take(100))
            r[0] == "POST" && what == "do" && p["a"] in ACTIONS -> JSONObject().put("a", p["a"]).put("id", p["id"].orEmpty()); else -> { none(); return } }
        seen = SystemClock.elapsedRealtime()
        // przy zgaszonym ekranie telefon mógłby zasnąć w połowie polecenia
        val wake = (ctx.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager).newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "paker:telepilot").apply { setReferenceCounted(false); acquire(20_000) }
        val o = try { f(cmd) } finally { if (wake.isHeld) wake.release() }
        if (o == null) send(c, "503 Service Unavailable", "text/plain", ByteArray(0)) else send(c, "200 OK", "application/json; charset=utf-8", o.toString().toByteArray())
    }

    /** Adresy telefonu w sieci Wi-Fi i we własnym hotspocie (sieć komórkowa i VPN się nie liczą). */
    private fun addresses(): List<String> = try {
        NetworkInterface.getNetworkInterfaces().toList().filter { it.isUp && !it.isLoopback && !Regex("^(rmnet|ccmni|pdp|tun|ppp|dummy|clat|v4-|p2p)").containsMatchIn(it.name) }
            .sortedBy { if (Regex("^(wlan0|eth)").containsMatchIn(it.name)) 0 else 1 }.flatMap { it.inetAddresses.toList() }.filterIsInstance<Inet4Address>().filter { it.isSiteLocalAddress }.mapNotNull { it.hostAddress }
    } catch (e: Exception) { emptyList() }
    fun state(ctx: Context): JSONObject { val s = server; val l = JSONArray(); if (s != null) addresses().forEach { l.put("http://$it:${s.localPort}/${key(ctx)}/") }
        return JSONObject().put("on", s != null).put("used", SystemClock.elapsedRealtime() - seen < 6_000).put("urls", l) }
}
