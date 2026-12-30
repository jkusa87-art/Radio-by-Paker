package io.github.jkusa87art.radio

import android.content.ComponentName
import android.os.Bundle
import android.os.SystemClock
import android.support.v4.media.MediaBrowserCompat
import android.support.v4.media.session.MediaControllerCompat
import android.support.v4.media.session.PlaybackStateCompat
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
import java.net.InetAddress
import java.net.ServerSocket
import java.net.URLDecoder
import java.util.concurrent.ConcurrentHashMap
import kotlin.concurrent.thread

/** Android Auto: test łączy się z radiem tym samym interfejsem co samochód (MediaBrowserCompat). Katalog i stacja działają w teście. */
@RunWith(AndroidJUnit4::class)
class AutoTest {
    private val inst = InstrumentationRegistry.getInstrumentation()
    private val ctx = inst.targetContext
    private val prefs = ctx.getSharedPreferences("w", 0)
    private lateinit var station: WeakSignalTest.Station
    private lateinit var server: ServerSocket
    @Volatile private var up = true
    private val usual = Catalog.servers
    private lateinit var browser: MediaBrowserCompat
    private val lists = ConcurrentHashMap<String, List<MediaBrowserCompat.MediaItem>>()
    private val errors = ConcurrentHashMap<String, Int>()

    private fun waitFor(ms: Long, what: String, f: () -> Boolean) { val end = SystemClock.elapsedRealtime() + ms; while (SystemClock.elapsedRealtime() < end) { if (f()) return; Thread.sleep(50) }; throw AssertionError(what) }
    private fun api(name: String) = JSONArray().put(JSONObject().put("stationuuid", "id-$name").put("name", name).put("url_resolved", StreamPolicy.testStation).put("countrycode", "DE").put("favicon", if (name == "Popularna") StreamPolicy.testLogo else ""))
    private fun saved(id: String) = JSONArray().put(JSONObject().put("id", id).put("name", "Moja $id").put("url", StreamPolicy.testStation).put("logo", "").put("cc", "PL")).toString()
    private fun open(id: String) = inst.runOnMainSync { browser.subscribe(id, object : MediaBrowserCompat.SubscriptionCallback() {
        override fun onChildrenLoaded(p: String, c: MutableList<MediaBrowserCompat.MediaItem>) { lists[p] = c.toList() }
        override fun onError(p: String) { errors[p] = (errors[p] ?: 0) + 1 }
    }) }
    private fun ids(p: String) = lists[p]?.map { it.mediaId }

    @Before fun start() {
        inst.runOnMainSync { ctx.stopService(android.content.Intent(ctx, PlaybackService::class.java)) }
        prefs.edit().clear().putString("cc", "DE").commit(); PlaybackService.stationJson = ""
        station = WeakSignalTest.Station(inst.context.assets.open("ton.mp3").use { it.readBytes() })
        StreamPolicy.testStation = "http://127.0.0.1:${station.port}/radio"
        server = ServerSocket(0, 20, InetAddress.getByName("127.0.0.1"))
        thread(isDaemon = true) { try { while (true) server.accept().use { s ->
            val path = s.getInputStream().bufferedReader().let { r -> val l = r.readLine() ?: ""; while (!r.readLine().isNullOrEmpty()) { }; l }
            if (path.contains("/logo.png")) { val png = java.io.ByteArrayOutputStream().also { sampleLogo().compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
                s.getOutputStream().apply { write("HTTP/1.1 200 OK\r\nContent-Length: ${png.size}\r\nConnection: close\r\n\r\n".toByteArray()); write(png); flush() }; return@use }
            val q = Regex("[?&]name=([^& ]*)").find(path)?.groupValues?.get(1)?.let { URLDecoder.decode(it, "UTF-8") }
            if (path.contains("/ws/2/recording")) { val b = "{\"recordings\":[{\"score\":100,\"title\":\"Test\",\"artist-credit\":[{\"name\":\"Paker\"}],\"releases\":[{\"status\":\"Official\",\"release-group\":{\"id\":\"11111111-0000-0000-0000-000000000000\",\"primary-type\":\"Album\"}}]}]}".toByteArray()
                s.getOutputStream().apply { write("HTTP/1.1 200 OK\r\nContent-Length: ${b.size}\r\nConnection: close\r\n\r\n".toByteArray()); write(b); flush() }; return@use }
            val body = (if (q == "nic") JSONArray() else api(q ?: "Popularna")).toString().toByteArray()
            s.getOutputStream().apply { write("HTTP/1.1 ${if (up) "200 OK" else "503 X"}\r\nContent-Length: ${body.size}\r\nConnection: close\r\n\r\n".toByteArray()); write(body); flush() }
        } } catch (_: Exception) { } }
        StreamPolicy.testLogo = "http://127.0.0.1:${server.localPort}/logo.png"
        Covers.base = "http://127.0.0.1:${server.localPort}"; Covers.art = StreamPolicy.testLogo
        Catalog.servers = listOf("http://127.0.0.1:${server.localPort}")
        inst.runOnMainSync {
            browser = MediaBrowserCompat(ctx, ComponentName(ctx, PlaybackService::class.java), object : MediaBrowserCompat.ConnectionCallback() {}, Bundle()); browser.connect()
        }
        waitFor(15_000, "połączenie z radiem") { browser.isConnected }
    }
    @After fun stop() {
        inst.runOnMainSync { MediaControllerCompat(ctx, browser.sessionToken).transportControls.stop(); browser.disconnect() }
        Catalog.servers = usual; StreamPolicy.testStation = ""; StreamPolicy.testLogo = ""; PlaybackService.stationJson = ""; prefs.edit().clear().commit(); server.close(); station.close()
    }

    @Test fun newUserSeesStations() { // bez ulubionych: pierwsze są popularne stacje, a puste listy prowadzą do nich
        open("root"); waitFor(5_000, "zakładki") { lists["root"] != null }
        assertEquals(listOf("popular", "favs", "recent"), ids("root"))
        open("popular"); waitFor(15_000, "popularne") { ids("popular") == listOf("id-Popularna") }
        open("favs"); waitFor(5_000, "puste ulubione") { ids("favs") == listOf("popular") }; assertTrue(lists["favs"]!![0].isBrowsable)
    }
    @Test fun favouritesReachTheCar() { // stacja dodana w telefonie pojawia się w samochodzie bez ponownego łączenia
        open("favs"); waitFor(5_000, "pusto") { ids("favs") == listOf("popular") }
        PlaybackService.saveList(ctx, "favs", saved("f1")); waitFor(5_000, "ulubiona w samochodzie: ${ids("favs")}") { ids("favs") == listOf("f1") }
        assertTrue(lists["favs"]!![0].isPlayable)
        PlaybackService.saveList(ctx, "favs", "[]"); waitFor(5_000, "usunięta") { ids("favs") == listOf("popular") }
    }
    private fun favs(vararg l: String) = JSONArray().also { a -> l.forEach { i -> a.put(JSONObject().put("id", i).put("name", "Moja $i").put("url", StreamPolicy.testStation).put("logo", "").put("cc", "PL")) } }.toString()
    private fun dirs(names: Map<String, String>, of: Map<String, String>) = JSONObject().put("list", JSONArray().also { a -> names.forEach { (i, n) -> a.put(JSONObject().put("id", i).put("n", n).put("g", "")) } }).put("of", JSONObject(of)).toString()
    @Test fun foldersReachTheCar() { // te same foldery co w telefonie; stacje bez folderu są widoczne od razu
        val of = mapOf("a" to "g-rock", "c" to "g-rock", "b" to "d-1"); val names = mapOf("g-rock" to "Rock i metal", "d-1" to "Do auta", "pusty" to "Pusty")
        PlaybackService.saveList(ctx, "favs", favs("a", "b", "c", "d", "e")); PlaybackService.saveList(ctx, "dirs", dirs(names, of))
        open("favs"); waitFor(5_000, "foldery: ${ids("favs")}") { ids("favs") == listOf("dir:g-rock", "dir:d-1", "d", "e") }
        val f = lists["favs"]!![0]; assertTrue(f.isBrowsable && !f.isPlayable); assertEquals("Rock i metal", f.description.title.toString()); assertEquals("android.resource", f.description.iconUri?.scheme); assertTrue(lists["favs"]!![2].isPlayable)
        open("dir:g-rock"); waitFor(5_000, "folder") { ids("dir:g-rock") == listOf("a", "c") }
        // „następna” chodzi po folderze i wraca na jego początek
        val c = MediaControllerCompat(ctx, browser.sessionToken); fun now() = try { JSONObject(PlaybackService.stationJson).getString("id") } catch (e: Exception) { "" }
        c.transportControls.playFromMediaId("a", null); waitFor(20_000, "gra a: ${now()}") { now() == "a" && c.playbackState?.state == PlaybackStateCompat.STATE_PLAYING }
        c.transportControls.skipToNext(); waitFor(10_000, "druga z folderu: ${now()}") { now() == "c" }; c.transportControls.skipToNext(); waitFor(10_000, "znowu pierwsza: ${now()}") { now() == "a" }
        // stacja sama w folderze: „następna” idzie po wszystkich ulubionych, a nie stoi w miejscu
        c.transportControls.playFromMediaId("b", null); waitFor(10_000, "gra b") { now() == "b" }; c.transportControls.skipToNext(); waitFor(10_000, "następna po b: ${now()}") { now() == "c" }
        // zmiany z telefonu bez ponownego łączenia: nowa nazwa, przeniesiona stacja, usunięty folder
        PlaybackService.saveList(ctx, "dirs", dirs(names + ("g-rock" to "Ciężkie"), of + ("d" to "g-rock"))); waitFor(5_000, "przeniesiona: ${ids("dir:g-rock")}") { ids("dir:g-rock") == listOf("a", "c", "d") }
        waitFor(5_000, "nazwa") { lists["favs"]!![0].description.title.toString() == "Ciężkie" && ids("favs") == listOf("dir:g-rock", "dir:d-1", "e") }
        PlaybackService.saveList(ctx, "dirs", dirs(emptyMap(), emptyMap())); waitFor(5_000, "bez folderów: ${ids("favs")}") { ids("favs") == listOf("a", "b", "c", "d", "e") }; waitFor(5_000, "usunięty folder") { ids("dir:g-rock") == listOf("favs") }
        PlaybackService.saveList(ctx, "dirs", "zepsute"); PlaybackService.saveList(ctx, "favs", favs("a")); waitFor(5_000, "uszkodzony zapis: ${ids("favs")}") { ids("favs") == listOf("a") }
    }
    @Test fun stationPlaysAndIsRemembered() {
        open("popular"); waitFor(15_000, "popularne") { ids("popular") == listOf("id-Popularna") }
        val c = MediaControllerCompat(ctx, browser.sessionToken); c.transportControls.playFromMediaId("id-Popularna", null)
        waitFor(20_000, "gra") { c.playbackState?.state == PlaybackStateCompat.STATE_PLAYING }
        assertEquals("id-Popularna", JSONObject(PlaybackService.stationJson).getString("id"))
        // wykonawca i tytuł od stacji, pod nimi nazwa stacji; wpisanie tytułu nie przerywa dźwięku
        waitFor(10_000, "utwór: ${c.metadata?.description}") { c.metadata?.getString("android.media.metadata.TITLE") == "Paker - Test" }
        waitFor(10_000, "okładka: ${PlaybackService.cover}") { PlaybackService.cover == "Paker - Test" to StreamPolicy.testLogo }
        val art = LogoProvider.uri(ctx, "Paker - Test", StreamPolicy.testLogo).toString(); waitFor(5_000, "okładka w samochodzie: ${c.metadata?.description?.iconUri}") { c.metadata?.description?.iconUri.toString() == art }
        assertEquals("Popularna", c.metadata.getString("android.media.metadata.ARTIST")); assertEquals(1, station.opened.get())
        assertEquals(PlaybackStateCompat.STATE_PLAYING, c.playbackState.state)
        open("recent"); waitFor(5_000, "ostatnie") { ids("recent") == listOf("id-Popularna") }
        assertTrue(prefs.getString("car", "")!!.contains("id-Popularna"))
    }
    @Test fun songIsKeptFromTheCar() { // serduszko w samochodzie: zapisuje utwór, drugie naciśnięcie go usuwa, a zmiana w programie też jest widoczna
        PlaybackService.saveList(ctx, "favs", saved("f1"))
        val c = MediaControllerCompat(ctx, browser.sessionToken); c.transportControls.playFromMediaId("f1", null)
        waitFor(20_000, "utwór: ${c.metadata?.description}") { c.metadata?.getString("android.media.metadata.TITLE") == "Paker - Test" }
        fun heart() = c.playbackState?.customActions?.firstOrNull { it.action == PlaybackService.KEEP }
        fun songs() = JSONArray(SavedSongs.json(ctx))
        waitFor(5_000, "puste serduszko: ${c.playbackState?.customActions}") { heart()?.icon == R.drawable.song_off }
        c.transportControls.sendCustomAction(PlaybackService.KEEP, null)
        waitFor(5_000, "pełne serduszko") { heart()?.icon == R.drawable.song_on }
        assertEquals(1, songs().length()); songs().getJSONObject(0).let { assertEquals("Paker - Test", it.getString("title")); assertEquals("Moja f1", it.getString("n")); assertEquals("f1", it.getString("id")) }
        assertEquals(PlaybackStateCompat.STATE_PLAYING, c.playbackState.state)
        c.transportControls.sendCustomAction(PlaybackService.KEEP, null); waitFor(5_000, "usunięty") { heart()?.icon == R.drawable.song_off && songs().length() == 0 }
        SavedSongs.save(ctx, "[{\"t\":1,\"id\":\"x\",\"n\":\"Inna\",\"title\":\"PAKER - TEST\"}]"); waitFor(5_000, "zapisany w programie") { heart()?.icon == R.drawable.song_on }
    }
    /** Czerwone koło na przezroczystym tle, 200×100. */
    private fun sampleLogo() = android.graphics.Bitmap.createBitmap(200, 100, android.graphics.Bitmap.Config.ARGB_8888).also { android.graphics.Canvas(it).drawCircle(100f, 50f, 48f, android.graphics.Paint().apply { color = android.graphics.Color.RED }) }
    private fun picture(u: android.net.Uri) = inst.context.contentResolver.openInputStream(u)!!.use { android.graphics.BitmapFactory.decodeStream(it) }
    @Test fun logosComeFromTheApp() { // samochód dostaje obrazek od programu: logo stacji albo kafelek z inicjałami
        assertEquals(2, browser.extras!!.getInt("android.media.browse.CONTENT_STYLE_PLAYABLE_HINT"))
        open("root"); waitFor(5_000, "zakładki") { lists["root"] != null }; assertTrue(lists["root"]!!.all { it.description.iconUri?.scheme == "android.resource" })
        open("popular"); waitFor(15_000, "popularne") { ids("popular") == listOf("id-Popularna") }
        val u = lists["popular"]!![0].description.iconUri!!; assertEquals("content", u.scheme)
        val p = picture(u); assertEquals(320, p.width); assertEquals(320, p.height)
        assertEquals(android.graphics.Color.RED, p.getPixel(160, 160)); assertEquals(android.graphics.Color.WHITE, p.getPixel(4, 4))
        PlaybackService.saveList(ctx, "favs", saved("f1")); open("favs"); waitFor(5_000, "ulubiona") { ids("favs") == listOf("f1") }
        val t = picture(lists["favs"]!![0].description.iconUri!!); assertEquals(320, t.width); assertTrue(t.getPixel(4, 4) != android.graphics.Color.WHITE)
        try { picture(android.net.Uri.parse("content://${ctx.packageName}.logo/" + "0".repeat(40))); throw AssertionError("nieznany obrazek") } catch (e: java.io.FileNotFoundException) { }
    }
    @Test fun logoLooks() { // podgląd wyglądu w wynikach testów
        assertEquals("ZET", LogoProvider.initials("Radio ZET")); assertEquals("AR", LogoProvider.initials("Antenne Rock")); assertEquals("1LIVE", LogoProvider.initials("1LIVE")); assertEquals("WDR 2", LogoProvider.initials("WDR 2")); assertEquals("EN", LogoProvider.initials("Energy")); assertEquals("B3", LogoProvider.initials("Bayern 3")); assertEquals("♪", LogoProvider.initials("!!!"))
        val white = sampleLogo().also { val c = android.graphics.Canvas(it); c.drawColor(0, android.graphics.PorterDuff.Mode.CLEAR); c.drawText("LOGO", 30f, 65f, android.graphics.Paint().apply { color = -1; textSize = 50f }) }
        assertTrue("białe logo na ciemnym tle", android.graphics.Color.red(LogoProvider.framed(white).getPixel(4, 4)) < 60)
        val all = listOf(LogoProvider.framed(sampleLogo()), LogoProvider.framed(white)) + listOf("Radio ZET", "1LIVE", "Antenne Rock", "WDR 2", "Energy", "电台").map { LogoProvider.tile(it) }
        val sheet = android.graphics.Bitmap.createBitmap(4 * 340, 2 * 340, android.graphics.Bitmap.Config.ARGB_8888); val c = android.graphics.Canvas(sheet); c.drawColor(0xff202124.toInt())
        all.forEachIndexed { i, b -> c.drawBitmap(b, 10f + i % 4 * 340, 10f + i / 4 * 340, null) }
        InstrumentationRegistry.getArguments().getString("additionalTestOutputDir")?.let { d -> java.io.File(d).mkdirs(); java.io.File(d, "logo.png").outputStream().use { sheet.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) } }
    }
    @Test fun regionComesFirst() {
        val mine = listOf("mazow", "warszaw"); val others = listOf("pomorsk", "pomorze", "dolnoslask"); fun r(n: String, state: String = "") = Catalog.rank(JSONObject().put("name", n).put("state", state), mine, others)
        assertEquals(0, r("ESKA Warszawa")); assertEquals(2, r("RMF MAXX Pomorze")); assertEquals(2, r("Radio Dolny Śląsk")); assertEquals(1, r("Radio ZET")); assertEquals(0, r("Radio ZET", "Mazowieckie")); assertEquals(" zachodniopomorsk ", Catalog.fold("Pomorze Zachodnie"))
        open("popular"); waitFor(15_000, "popularne") { ids("popular") == listOf("id-Popularna") }
        PlaybackService.saveRegion(ctx, JSONObject().put("cc", "DE").put("key", "Bayern").put("states", JSONArray()).put("names", JSONArray().put("Bayern 1")).put("mine", JSONArray().put("bayern")).put("others", JSONArray()).toString())
        waitFor(15_000, "region w samochodzie: ${ids("popular")}") { ids("popular") == listOf("id-Bayern 1", "id-Popularna") }
    }
    @Test fun titlesAndSpelling() {
        assertEquals("Łzy - Agnieszka już dawno", SongTitles.fromIcy("StreamTitle='Łzy - Agnieszka już dawno';".toByteArray(charset("windows-1250")), "PL"))
        assertEquals("Łzy - Oczy", SongTitles.fromIcy("StreamTitle='Łzy - Oczy';StreamUrl='';".toByteArray(), "PL")); assertEquals("", SongTitles.tidy(" - Unknown - "))
        assertEquals(listOf("Melo radio", "Meloradio"), Catalog.spellings("Melo radio")); assertEquals(listOf("radiofest", "radio fest"), Catalog.spellings("radiofest"))
    }
    @Test fun searchAndVoice() {
        var got: List<String?>? = null
        inst.runOnMainSync { browser.search("Radio Zet", null, object : MediaBrowserCompat.SearchCallback() { override fun onSearchResult(q: String, e: Bundle?, l: MutableList<MediaBrowserCompat.MediaItem>) { got = l.map { it.mediaId } } }) }
        waitFor(15_000, "wyniki: $got") { got?.contains("id-Radio Zet") == true }
        val c = MediaControllerCompat(ctx, browser.sessionToken); c.transportControls.playFromSearch("Eska", null)
        waitFor(20_000, "gra głosem") { c.playbackState?.state == PlaybackStateCompat.STATE_PLAYING && PlaybackService.stationJson.contains("id-Eska") }
        c.transportControls.playFromSearch("nic", null); Thread.sleep(3000) // nic nie znaleziono: dotychczasowa stacja gra dalej
        assertEquals(PlaybackStateCompat.STATE_PLAYING, c.playbackState.state)
    }
    @Test fun noNetworkIsAnErrorNotAnEmptyList() {
        up = false; open("popular"); waitFor(15_000, "błąd") { (errors["popular"] ?: 0) > 0 }; assertEquals(null, ids("popular"))
    }
}
