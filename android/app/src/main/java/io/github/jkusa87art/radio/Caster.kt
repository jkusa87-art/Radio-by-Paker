package io.github.jkusa87art.radio

import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.IOException
import java.io.InputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import kotlin.concurrent.thread

/** Przesyłanie stacji z telefonu na Chromecast (też telewizory z Google Cast) i odtwarzacze DLNA. Bez usług Google i bez dodatkowych bibliotek. */
internal object Caster {
    enum class Kind { CHROMECAST, DLNA }
    class Device(val name: String, val kind: Kind, val host: InetAddress, val port: Int, val av: String = "", val volume: String = "") {
        val id = kind.name + "|" + host.hostAddress + "|" + port
    }
    internal interface Link { fun load(url: String, type: String, name: String, logo: String); fun volume(v: Float); fun level(): Float?; fun stop(); fun close() }

    private val devices = ConcurrentHashMap<String, Device>()
    /** Zdarzenia dla interfejsu: {devices} {playing: id} {error: 1} {ended: 1} */
    @Volatile var onEvent: ((JSONObject) -> Unit)? = null
    @Volatile var target: Device? = null; private set
    @Volatile private var link: Link? = null
    @Volatile private var seq = 0
    private val io = Executors.newSingleThreadExecutor { r -> Thread(r, "cast").apply { isDaemon = true } }

    private fun emit(o: JSONObject) {
        val l = JSONArray(); val all = devices.values.sortedBy { it.name.lowercase(Locale.ROOT) }
        for (d in all) l.put(JSONObject().put("host", d.id).put("name", d.name + if (all.count { it.name == d.name } > 1) (if (d.kind == Kind.DLNA) " · DLNA" else " · Chromecast") else ""))
        onEvent?.invoke(o.put("devices", l))
    }
    fun state(): String = target?.let { JSONObject().put("host", it.id).put("name", it.name).toString() } ?: ""
    internal fun add(d: Device) { devices[d.id] = d; emit(JSONObject()) }

    fun play(ctx: Context, id: String, url: String, name: String, logo: String, codec: String) {
        val c = ctx.applicationContext; val my = ++seq
        val http = c.getSharedPreferences("radio", 0).getBoolean("allowHttp", false)
        val d = devices[id]
        if (d == null || !StreamPolicy.allowed(url, http)) { emit(JSONObject().put("error", 1)); return }
        val before = target; target = d
        CastService.show(c, d.name, name)
        io.execute {
            if (my != seq) return@execute
            try {
                if (before != null && before.id != d.id) { link?.let { try { it.stop() } catch (e: Exception) { }; it.close() }; link = null }
                val (real, type) = probe(url, codec, http)
                val l = link ?: (if (d.kind == Kind.CHROMECAST) Chromecast(d) { lost(c, it) } else Dlna(c, d, http)).also { link = it }
                l.load(real, type, name, if (StreamPolicy.allowed(logo, true)) logo else "")
                if (my == seq) emit(JSONObject().put("playing", d.id))
            } catch (e: Exception) { if (my == seq) { drop(c); emit(JSONObject().put("error", 1)) } }
        }
    }
    private fun drop(c: Context) { val l = link; link = null; target = null; CastService.hide(c); try { l?.close() } catch (e: Exception) { } }
    /** Ktoś przejął albo wyłączył urządzenie. */
    private fun lost(c: Context, l: Link) = io.execute { if (link === l) { seq++; drop(c); emit(JSONObject().put("ended", 1)) } }
    fun stop(ctx: Context, tell: Boolean = false) {
        val c = ctx.applicationContext; seq++; target = null; CastService.hide(c)
        io.execute { val l = link; link = null; if (l != null) { try { l.stop() } catch (e: Exception) { }; l.close() }; if (tell) emit(JSONObject().put("ended", 1)) }
    }
    fun volume(v: Float) { val at = seq; io.execute { if (at == seq) try { link?.volume(v.coerceIn(0f, 1f)) } catch (e: Exception) { } } }
    /** Przyciski głośności telefonu ściszają i pogłaśniają urządzenie. */
    fun nudge(d: Float) = io.execute { try { link?.let { l -> l.level()?.let { l.volume((it + d).coerceIn(0f, 1f)) } } } catch (e: Exception) { } }

    /** Ostateczny adres i rodzaj strumienia: urządzenia nie zawsze radzą sobie z przekierowaniami i muszą wiedzieć, co dostają. */
    internal fun probe(start: String, codec: String, http: Boolean): Pair<String, String> {
        val guess = if (Regex("\\.m3u8(\\?|$)", RegexOption.IGNORE_CASE).containsMatchIn(start)) "application/x-mpegURL"
            else if (Regex("aac|mp4|m4a", RegexOption.IGNORE_CASE).containsMatchIn(codec) || Regex("\\.(aac|m4a)(\\?|$)", RegexOption.IGNORE_CASE).containsMatchIn(start)) "audio/aac"
            else if (Regex("ogg|opus|vorbis|flac", RegexOption.IGNORE_CASE).containsMatchIn(codec)) "audio/ogg" else "audio/mpeg"
        var at = start
        try {
            open(start, http).let { (c, u) -> at = u; val t = c.contentType.orEmpty().substringBefore(';').trim().lowercase(Locale.ROOT); c.disconnect()
                return at to when { t.contains("mpegurl") -> "application/x-mpegURL"; t == "audio/aacp" || t == "audio/x-aac" -> "audio/aac"; t.startsWith("audio/") -> t; t == "application/ogg" -> "audio/ogg"; else -> guess } }
        } catch (e: Exception) { return at to guess }
    }
    internal fun open(start: String, http: Boolean): Pair<HttpURLConnection, String> {
        var at = start
        for (i in 0 until 6) {
            if (!StreamPolicy.allowed(at, http)) throw IOException("address")
            val c = URL(at).openConnection() as HttpURLConnection
            c.instanceFollowRedirects = false; c.connectTimeout = 7_000; c.readTimeout = 10_000; c.setRequestProperty("User-Agent", "RadioByPaker")
            val code = try { c.responseCode } catch (e: Exception) { c.disconnect(); throw e }
            if (code in 300..399) { val to = c.getHeaderField("Location"); c.disconnect(); at = URL(URL(at), to ?: throw IOException("redirect")).toString().substringBefore('#') }
            else if (code == 200) return c to at else { c.disconnect(); throw IOException("HTTP $code") }
        }
        throw IOException("redirects")
    }

    /* ---------- szukanie urządzeń w domowej sieci ---------- */
    @Volatile private var scanning = 0L
    fun scan(ctx: Context) {
        val c = ctx.applicationContext; emit(JSONObject()); val now = System.currentTimeMillis()
        if (now - scanning < 8_000) return
        scanning = now; devices.keys.retainAll(setOfNotNull(target?.id))
        try { chromecasts(c) } catch (e: Exception) { }
        thread(isDaemon = true) { try { renderers(c) } catch (e: Exception) { } }
    }
    private fun home(c: Context): Network? = try {
        val cm = c.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        @Suppress("DEPRECATION") cm.allNetworks.firstOrNull { n -> cm.getNetworkCapabilities(n)?.let { (it.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || it.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) && !it.hasTransport(NetworkCapabilities.TRANSPORT_VPN) } == true }
    } catch (e: Exception) { null }

    @Suppress("DEPRECATION")
    private fun chromecasts(c: Context) {
        val nsd = c.getSystemService(Context.NSD_SERVICE) as NsdManager; val main = android.os.Handler(android.os.Looper.getMainLooper())
        val queue = java.util.ArrayDeque<NsdServiceInfo>(); var busy = false
        fun next() { // starsze Androidy sprawdzają tylko jedno urządzenie naraz
            if (busy) return; val s = queue.poll() ?: return; busy = true
            fun done() { main.post { busy = false; next() } }
            try { nsd.resolveService(s, object : NsdManager.ResolveListener {
                override fun onResolveFailed(i: NsdServiceInfo, e: Int) = done()
                override fun onServiceResolved(i: NsdServiceInfo) {
                    val h = i.host; if (h != null && i.port > 0) add(Device(i.attributes["fn"]?.let { String(it) }?.takeIf { it.isNotBlank() } ?: i.serviceName.substringBeforeLast('-').ifBlank { "Chromecast" }, Kind.CHROMECAST, h, i.port)); done()
                }
            }) } catch (e: Exception) { done() }
        }
        val l = object : NsdManager.DiscoveryListener {
            override fun onServiceFound(s: NsdServiceInfo) { main.post { queue.add(s); next() } }
            override fun onServiceLost(s: NsdServiceInfo) {}
            override fun onDiscoveryStarted(t: String) {}
            override fun onDiscoveryStopped(t: String) {}
            override fun onStartDiscoveryFailed(t: String, e: Int) {}
            override fun onStopDiscoveryFailed(t: String, e: Int) {}
        }
        nsd.discoverServices("_googlecast._tcp", NsdManager.PROTOCOL_DNS_SD, l)
        main.postDelayed({ try { nsd.stopServiceDiscovery(l) } catch (e: Exception) { } }, 15_000)
    }
    private fun renderers(c: Context) {
        val seen = HashSet<String>()
        DatagramSocket().use { s ->
            if (android.os.Build.VERSION.SDK_INT >= 22) home(c)?.let { try { it.bindSocket(s) } catch (e: Exception) { } }
            s.soTimeout = 700; val to = InetAddress.getByName("239.255.255.250"); val end = System.currentTimeMillis() + 7_000; var sent = 0
            while (System.currentTimeMillis() < end) {
                if (sent < 3) { sent++; val q = "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: urn:schemas-upnp-org:device:MediaRenderer:1\r\n\r\n".toByteArray(); s.send(DatagramPacket(q, q.size, to, 1900)) }
                val p = DatagramPacket(ByteArray(4096), 4096)
                try { s.receive(p) } catch (e: java.net.SocketTimeoutException) { continue }
                val at = Regex("^LOCATION:\\s*(http://\\S+)", setOf(RegexOption.IGNORE_CASE, RegexOption.MULTILINE)).find(String(p.data, 0, p.length))?.groupValues?.get(1) ?: continue
                if (seen.add(at) && URL(at).host == p.address.hostAddress) thread(isDaemon = true) { try { describe(at, p.address)?.let { add(it) } } catch (e: Exception) { } }
            }
        }
    }
    private fun tag(x: String, n: String) = Regex("<(?:\\w+:)?$n(?:\\s[^>]*)?>(.*?)</(?:\\w+:)?$n>", setOf(RegexOption.DOT_MATCHES_ALL, RegexOption.IGNORE_CASE)).find(x)?.groupValues?.get(1)?.trim().orEmpty()
    private fun plain(s: String) = s.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&")
    internal fun describe(at: String, host: InetAddress): Device? {
        val c = URL(at).openConnection() as HttpURLConnection; c.instanceFollowRedirects = false; c.connectTimeout = 4_000; c.readTimeout = 4_000
        val x = try { String(c.inputStream.use { some(it, 512 * 1024) }) } finally { c.disconnect() }
        val base = URL(plain(tag(x, "URLBase")).ifEmpty { at }); var av = ""; var vol = ""
        for (m in Regex("<(?:\\w+:)?service>.*?</(?:\\w+:)?service>", setOf(RegexOption.DOT_MATCHES_ALL, RegexOption.IGNORE_CASE)).findAll(x)) {
            val t = tag(m.value, "serviceType"); val u = URL(base, plain(tag(m.value, "controlURL"))); if (u.host != URL(at).host || u.protocol != "http") continue
            if (t.contains(":AVTransport:")) av = "$t $u" else if (t.contains(":RenderingControl:")) vol = "$t $u"
        }
        return if (av.isEmpty()) null else Device(plain(tag(x, "friendlyName")).ifBlank { "DLNA" }.take(80), Kind.DLNA, host, URL(at).port.takeIf { it > 0 } ?: 80, av, vol)
    }
    internal fun some(i: InputStream, max: Int): ByteArray { val o = ByteArrayOutputStream(); val b = ByteArray(8192); while (true) { val n = i.read(b); if (n < 0) break; o.write(b, 0, n); if (o.size() > max) throw IOException("too big") }; return o.toByteArray() }

    /* ---------- DLNA (UPnP AVTransport) ---------- */
    internal class Dlna(private val ctx: Context, private val d: Device, private val http: Boolean) : Link {
        private var relay: Relay? = null
        private fun xml(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")
        private fun soap(where: String, action: String, body: String): String {
            val (type, url) = where.split(' ', limit = 2).let { it[0] to it[1] }
            val c = URL(url).openConnection() as HttpURLConnection
            try {
                c.requestMethod = "POST"; c.doOutput = true; c.instanceFollowRedirects = false; c.connectTimeout = 5_000; c.readTimeout = 12_000
                c.setRequestProperty("Content-Type", "text/xml; charset=\"utf-8\""); c.setRequestProperty("SOAPACTION", "\"$type#$action\"")
                c.outputStream.use { it.write("<?xml version=\"1.0\" encoding=\"utf-8\"?><s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\" s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\"><s:Body><u:$action xmlns:u=\"$type\"><InstanceID>0</InstanceID>$body</u:$action></s:Body></s:Envelope>".toByteArray()) }
                if (c.responseCode != 200) throw IOException("$action ${c.responseCode}")
                return String(c.inputStream.use { some(it, 256 * 1024) })
            } finally { c.disconnect() }
        }
        override fun load(url: String, type: String, name: String, logo: String) {
            relay?.close(); relay = null
            // Wiele głośników i telewizorów nie otwiera https, więc taki strumień przechodzi przez telefon.
            val to = if (url.startsWith("https:", true) && !type.contains("mpegURL")) Relay(d.host, url, type, http).also { relay = it }.address else url
            val info = "http-get:*:$type:*"
            val didl = "<DIDL-Lite xmlns=\"urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:upnp=\"urn:schemas-upnp-org:metadata-1-0/upnp/\"><item id=\"0\" parentID=\"-1\" restricted=\"1\"><dc:title>${xml(name)}</dc:title><upnp:class>object.item.audioItem.audioBroadcast</upnp:class>${if (logo.isEmpty()) "" else "<upnp:albumArtURI>${xml(logo)}</upnp:albumArtURI>"}<res protocolInfo=\"$info\">${xml(to)}</res></item></DIDL-Lite>"
            try { soap(d.av, "Stop", "") } catch (e: IOException) { /* nic nie grało */ }
            soap(d.av, "SetAVTransportURI", "<CurrentURI>${xml(to)}</CurrentURI><CurrentURIMetaData>${xml(didl)}</CurrentURIMetaData>")
            for (i in 0..3) try { soap(d.av, "Play", "<Speed>1</Speed>"); return } catch (e: IOException) { if (i == 3) throw e; Thread.sleep(700) } // urządzenie jeszcze otwiera adres
        }
        override fun volume(v: Float) { if (d.volume.isNotEmpty()) soap(d.volume, "SetVolume", "<Channel>Master</Channel><DesiredVolume>${Math.round(v * 100)}</DesiredVolume>") }
        override fun level(): Float? = if (d.volume.isEmpty()) null else tag(soap(d.volume, "GetVolume", "<Channel>Master</Channel>"), "CurrentVolume").toIntOrNull()?.let { it / 100f }
        override fun stop() { soap(d.av, "Stop", "") }
        override fun close() { relay?.close(); relay = null }
    }

    /** Podaje strumień https w domowej sieci zwykłym http, tylko wybranemu urządzeniu i tylko pod losowym adresem. */
    internal class Relay(private val only: InetAddress, private val url: String, private val type: String, private val http: Boolean) {
        private val server = ServerSocket(0, 8); private val path = "/" + UUID.randomUUID() + if (type == "audio/aac") ".aac" else if (type == "audio/ogg") ".ogg" else ".mp3"
        @Volatile private var open = true; private val now = java.util.concurrent.CopyOnWriteArrayList<Socket>()
        val address: String = DatagramSocket().use { it.connect(only, 9); "http://" + it.localAddress.hostAddress + ":" + server.localPort + path }
        init { thread(isDaemon = true) { try { while (open) { val s = server.accept(); if (s.inetAddress != only || now.size > 6) s.close() else { now.add(s); thread(isDaemon = true) { try { s.use { serve(it) } } catch (e: Exception) { } finally { now.remove(s) } } } } } catch (e: Exception) { } } }
        private fun serve(s: Socket) {
            s.soTimeout = 10_000; val r = s.getInputStream().bufferedReader(Charsets.ISO_8859_1); val first = r.readLine() ?: return; while (true) { if (r.readLine().isNullOrEmpty()) break }
            val o = s.getOutputStream(); val (how, what) = first.split(' ').let { (it.getOrNull(0) ?: "") to (it.getOrNull(1) ?: "") }
            if (what != path || how != "GET" && how != "HEAD") { o.write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".toByteArray()); return }
            o.write("HTTP/1.1 200 OK\r\nContent-Type: $type\r\ntransferMode.dlna.org: Streaming\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n".toByteArray()); o.flush(); if (how == "HEAD") return
            var fails = 0; val b = ByteArray(16_384)
            while (open && fails < 20) { // zerwane połączenie ze stacją naprawia telefon, a głośnik gra dalej z zapasu
                var c: HttpURLConnection? = null; var i: InputStream? = null
                try { c = open(url, http).first; i = c.inputStream } catch (e: Exception) { c?.disconnect() }
                if (c != null && i != null) try { while (open) { val n = try { i.read(b) } catch (e: IOException) { -1 }; if (n < 0) break; o.write(b, 0, n); fails = 0 } } finally { c.disconnect() }
                fails++; Thread.sleep(minOf(500L * fails, 4_000))
            }
        }
        fun close() { open = false; try { server.close() } catch (e: Exception) { }; now.forEach { try { it.close() } catch (e: Exception) { } } }
    }

    /* ---------- Chromecast (protokół CASTV2) ---------- */
    /** Tylko w testach: udawany Chromecast bez szyfrowania. */
    @Volatile internal var plainSocket = false
    internal class Chromecast(private val d: Device, private val onLost: (Link) -> Unit) : Link {
        private val APP = "CC1AD845"
        private val NS = "urn:x-cast:com.google.cast."
        private val lock = Object()
        private var socket: Socket? = null
        @Volatile private var closed = false
        private var session = ""; private var transport = ""; private var vol = -1f; private var ask = 0; private var result = HashMap<Int, Boolean>(); private var launchFailed = false

        private fun connect() {
            val raw = Socket(); raw.connect(InetSocketAddress(d.host, d.port), 6_000)
            // Chromecast przedstawia się własnym certyfikatem, którego nie da się sprawdzić w sieci domowej; jadą tędy tylko publiczny adres i nazwa stacji.
            val s = if (plainSocket) raw else javax.net.ssl.SSLContext.getInstance("TLS").apply {
                init(null, arrayOf<javax.net.ssl.TrustManager>(object : javax.net.ssl.X509TrustManager {
                    override fun checkClientTrusted(a: Array<java.security.cert.X509Certificate>, t: String) {}
                    override fun checkServerTrusted(a: Array<java.security.cert.X509Certificate>, t: String) {}
                    override fun getAcceptedIssuers() = arrayOf<java.security.cert.X509Certificate>()
                }), null)
            }.socketFactory.createSocket(raw, d.host.hostAddress, d.port, true).also { it.soTimeout = 8_000; (it as javax.net.ssl.SSLSocket).startHandshake() }
            s.soTimeout = 5_000; socket = s
            thread(isDaemon = true, name = "chromecast") { listen(s) }
            send("tp.connection", "receiver-0", JSONObject().put("type", "CONNECT"))
        }
        private fun listen(s: Socket) {
            var quiet = 0
            try {
                val i = DataInputStream(s.getInputStream().buffered())
                while (!closed) {
                    val first = try { i.read() } catch (e: java.net.SocketTimeoutException) { if (++quiet > 4) throw e; send("tp.heartbeat", "receiver-0", JSONObject().put("type", "PING")); continue }
                    if (first < 0) break; quiet = 0; s.soTimeout = 15_000
                    val n = (first shl 24) or (i.readUnsignedByte() shl 16) or (i.readUnsignedByte() shl 8) or i.readUnsignedByte()
                    if (n < 0 || n > 1024 * 1024) break
                    val b = ByteArray(n); i.readFully(b); s.soTimeout = 5_000
                    decode(b)?.let { try { got(it.first, it.second, JSONObject(it.third)) } catch (e: org.json.JSONException) { } }
                }
            } catch (e: Exception) { }
            synchronized(lock) { transport = ""; lock.notifyAll() }
            if (!closed) { closed = true; try { s.close() } catch (e: Exception) { }; onLost(this) }
        }
        private fun got(from: String, ns: String, m: JSONObject) {
            when (m.optString("type")) {
                "PING" -> send("tp.heartbeat", from, JSONObject().put("type", "PONG"))
                "RECEIVER_STATUS" -> {
                    val st = m.optJSONObject("status") ?: return; var gone = false
                    synchronized(lock) {
                        st.optJSONObject("volume")?.let { if (it.has("level")) vol = it.optDouble("level").toFloat() }
                        val apps = st.optJSONArray("applications"); val app = if (apps == null) null else (0 until apps.length()).mapNotNull { apps.optJSONObject(it) }.firstOrNull { it.optString("appId") == APP }
                        if (app != null) { session = app.optString("sessionId"); transport = app.optString("transportId") } else if (transport.isNotEmpty() && st.has("applications") || transport.isNotEmpty() && ns.endsWith("receiver") && !st.has("applications") && m.optInt("requestId") == 0) { transport = ""; gone = true }
                        lock.notifyAll()
                    }
                    if (gone && !closed) { close(); onLost(this) }
                }
                "LAUNCH_ERROR" -> synchronized(lock) { launchFailed = true; lock.notifyAll() }
                "MEDIA_STATUS" -> { val a = m.optJSONArray("status")?.optJSONObject(0); val bad = a?.optString("playerState") == "IDLE" && a.optString("idleReason") == "ERROR"
                    if (a != null) synchronized(lock) { result[if (bad) -1 else m.optInt("requestId")] = !bad; lock.notifyAll() } }
                "LOAD_FAILED", "LOAD_CANCELLED", "INVALID_REQUEST", "INVALID_PLAYER_STATE" -> synchronized(lock) { result[m.optInt("requestId")] = false; lock.notifyAll() }
                "CLOSE" -> if (from == transport && transport.isNotEmpty() && !closed) { close(); onLost(this) }
            }
        }
        private fun <T> waitFor(ms: Long, f: () -> T?): T { val end = System.currentTimeMillis() + ms; synchronized(lock) { while (true) { if (closed) throw IOException("closed"); f()?.let { return it }; val left = end - System.currentTimeMillis(); if (left <= 0) throw IOException("timeout"); lock.wait(left) } } }
        private fun send(ns: String, to: String, o: JSONObject) { val b = encode("sender-paker", to, NS + ns, o.toString()); val s = socket ?: throw IOException("closed"); synchronized(s) { val out = s.getOutputStream(); out.write(byteArrayOf((b.size ushr 24).toByte(), (b.size ushr 16).toByte(), (b.size ushr 8).toByte(), b.size.toByte()) + b); out.flush() } }

        override fun load(url: String, type: String, name: String, logo: String) {
            if (socket == null) connect()
            if (synchronized(lock) { transport }.isEmpty()) {
                send("receiver", "receiver-0", JSONObject().put("type", "LAUNCH").put("appId", APP).put("requestId", ++ask))
                val t = waitFor(20_000) { if (launchFailed) throw IOException("launch"); transport.ifEmpty { null } }
                send("tp.connection", t, JSONObject().put("type", "CONNECT"))
            }
            val id = ++ask; synchronized(lock) { result.clear() }
            val meta = JSONObject().put("metadataType", 3).put("title", name); if (logo.isNotEmpty()) meta.put("images", JSONArray().put(JSONObject().put("url", logo)))
            send("media", transport, JSONObject().put("type", "LOAD").put("requestId", id).put("sessionId", session).put("autoplay", true)
                .put("media", JSONObject().put("contentId", url).put("contentType", type).put("streamType", "LIVE").put("metadata", meta)))
            if (!waitFor(20_000) { result[id] ?: result[-1] }) throw IOException("load")
        }
        override fun volume(v: Float) { vol = v; send("receiver", "receiver-0", JSONObject().put("type", "SET_VOLUME").put("requestId", ++ask).put("volume", JSONObject().put("level", v.toDouble()))) }
        override fun level(): Float? = vol.takeIf { it >= 0 }
        override fun stop() { if (session.isNotEmpty() && !closed) { closed = true; send("receiver", "receiver-0", JSONObject().put("type", "STOP").put("requestId", ++ask).put("sessionId", session)); Thread.sleep(200) } }
        override fun close() { closed = true; synchronized(lock) { lock.notifyAll() }; try { socket?.close() } catch (e: Exception) { } }
    }
    /** Ramka CASTV2 (protobuf): wersja, nadawca, odbiorca, przestrzeń nazw, rodzaj, tekst. */
    internal fun encode(from: String, to: String, ns: String, text: String): ByteArray {
        val o = ByteArrayOutputStream(); fun num(n: Int) { var v = n; while (v > 127) { o.write(v and 127 or 128); v = v ushr 7 }; o.write(v) }
        fun str(f: Int, s: String) { val b = s.toByteArray(); o.write(f shl 3 or 2); num(b.size); o.write(b) }
        o.write(8); o.write(0); str(2, from); str(3, to); str(4, ns); o.write(40); o.write(0); str(6, text); return o.toByteArray()
    }
    internal fun decode(b: ByteArray): Triple<String, String, String>? {
        var i = 0; var from = ""; var ns = ""; var text: String? = null
        fun num(): Int { var r = 0; var s = 0; while (true) { val x = b[i++].toInt(); r = r or ((x and 127) shl s); if (x >= 0) return r; s += 7; if (s > 28) throw IOException("varint") } }
        try { while (i < b.size) { val k = num(); if (k and 7 == 0) num() else if (k and 7 == 2) { val n = num(); if (n < 0 || n > b.size - i) return null; val s = String(b, i, n); i += n; when (k ushr 3) { 2 -> from = s; 4 -> ns = s; 6 -> text = s } } else return null } } catch (e: Exception) { return null }
        return text?.let { Triple(from, ns, it) }
    }
}

/** Powiadomienie w czasie przesyłania: nazwa stacji i urządzenia oraz przycisk „Zakończ”. Pilnuje też, by system nie uśpił telefonu, gdy strumień idzie przez niego. */
class CastService : android.app.Service() {
    companion object {
        private const val CHANNEL = "cast"
        internal fun show(c: Context, device: String, station: String) = try { c.startService(Intent(c, CastService::class.java).putExtra("d", device).putExtra("s", station)); Unit } catch (e: Exception) { /* program jest w tle */ }
        internal fun hide(c: Context) { try { c.stopService(Intent(c, CastService::class.java)) } catch (e: Exception) { } }
    }
    private var wake: android.os.PowerManager.WakeLock? = null
    private var wifi: android.net.wifi.WifiManager.WifiLock? = null
    override fun onBind(i: Intent?) = null
    override fun onStartCommand(i: Intent?, flags: Int, id: Int): Int {
        if (i?.action == "stop" || i == null || Caster.target == null) { if (i?.action == "stop") Caster.stop(this, true); stopSelf(); return START_NOT_STICKY }
        val flag = android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT
        val end = android.app.PendingIntent.getService(this, 9, Intent(this, CastService::class.java).setAction("stop"), flag)
        val open = android.app.PendingIntent.getActivity(this, 10, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), flag)
        val nm = getSystemService(NOTIFICATION_SERVICE) as android.app.NotificationManager
        if (android.os.Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(android.app.NotificationChannel(CHANNEL, getString(R.string.cast), android.app.NotificationManager.IMPORTANCE_LOW))
        val n = androidx.core.app.NotificationCompat.Builder(this, CHANNEL).setSmallIcon(R.drawable.cast).setContentTitle(i.getStringExtra("s")).setContentText(getString(R.string.cast_on) + " " + i.getStringExtra("d"))
            .setOngoing(true).setContentIntent(open).addAction(0, getString(R.string.cast_end), end).build()
        try { if (android.os.Build.VERSION.SDK_INT >= 29) startForeground(77, n, android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK) else startForeground(77, n) } catch (e: Exception) { /* gra dalej, tylko bez powiadomienia */ }
        if (wake == null) wake = (getSystemService(POWER_SERVICE) as android.os.PowerManager).newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "paker:cast").apply { setReferenceCounted(false); acquire(12 * 3600_000L) }
        @Suppress("DEPRECATION")
        if (wifi == null) wifi = (applicationContext.getSystemService(WIFI_SERVICE) as? android.net.wifi.WifiManager)?.createWifiLock(android.net.wifi.WifiManager.WIFI_MODE_FULL_HIGH_PERF, "paker:cast")?.apply { setReferenceCounted(false); acquire() }
        return START_NOT_STICKY
    }
    override fun onDestroy() { wake?.let { if (it.isHeld) it.release() }; wifi?.let { if (it.isHeld) it.release() }; super.onDestroy() }
}
