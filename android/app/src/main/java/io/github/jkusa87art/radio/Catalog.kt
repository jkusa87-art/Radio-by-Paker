package io.github.jkusa87art.radio

import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Locale

/** Katalog Radio Browser bez interfejsu programu: popularne stacje i wyszukiwanie w Android Auto. Wywołania blokują wątek. */
internal object Catalog {
    /** Zmieniane tylko w testach na emulatorze. */
    @Volatile var servers = listOf("https://all.api.radio-browser.info", "https://de1.api.radio-browser.info", "https://de2.api.radio-browser.info", "https://fi1.api.radio-browser.info")
    private const val MAX = 4 * 1024 * 1024

    private fun get(path: String): JSONArray {
        var err: Exception? = null
        for (s in servers) {
            var c: HttpURLConnection? = null
            try {
                c = URL(s + path).openConnection() as HttpURLConnection
                c.connectTimeout = 5_000; c.readTimeout = 7_000
                c.setRequestProperty("User-Agent", "RadioByPaker")
                if (c.responseCode != 200) throw IOException("HTTP " + c.responseCode)
                val out = ByteArrayOutputStream(); val b = ByteArray(16_384)
                c.inputStream.use { i -> while (true) { val n = i.read(b); if (n < 0) break; out.write(b, 0, n); if (out.size() > MAX) throw IOException("too big") } }
                return JSONArray(out.toString("UTF-8"))
            } catch (e: Exception) { err = e } finally { c?.disconnect() }
        }
        throw IOException("catalog", err)
    }

    /** Ten sam zapis stacji, którego używa wspólny interfejs. */
    private fun stations(a: JSONArray, ok: (String) -> Boolean): List<JSONObject> {
        val out = ArrayList<JSONObject>(); val seen = HashSet<String>()
        for (i in 0 until a.length()) {
            val s = a.optJSONObject(i) ?: continue
            val id = s.optString("stationuuid"); val name = s.optString("name").replace(Regex("\\s+"), " ").trim()
            val url = s.optString("url_resolved").trim().ifEmpty { s.optString("url").trim() }
            if (id.isEmpty() || name.isEmpty() || !ok(url) || !seen.add(name.lowercase(Locale.ROOT) + "|" + url.substringAfter("://").trimEnd('/').lowercase(Locale.ROOT))) continue
            out.add(JSONObject().put("id", id).put("name", name).put("url", url).put("logo", s.optString("favicon").trim().ifEmpty { brandLogo(name, s.optString("countrycode")) }).put("cc", s.optString("countrycode").uppercase(Locale.ROOT)).put("state", s.optString("state").trim().take(60)).put("tags", s.optString("tags").take(200)).put("clicks", s.optInt("clickcount")))
        }
        return out
    }
    /** Loga polskich sieci, gdy katalog nie podał logo. Ta sama lista co BRANDS w core.js. */
    private val BRANDS = listOf(
        """ chilli ?zet | zet chilli | chillizet """ to "https://gfx-player.chillizet.pl/design/player_chillizet/images/favicon/apple-touch-icon.png",
        """ anty ?radio """ to "https://gfx.antyradio.pl/design/antyradio/src/images/favicon/favicon_180x180.png",
        """ melo ?radio """ to "https://gfx.meloradio.pl/extension/meloradio/design/standard/images/favicon/apple-touch-icon.png",
        """ zlote ?prze?boje """ to "https://gfx.zloteprzeboje.pl/extension/zloteprzeboje/design/standard/images/favicon/apple-touch-icon.png",
        """ radio pogoda """ to "https://gfx.radiopogoda.pl/extension/radiopogoda/design/standard/images/favicon/apple-touch-icon.png",
        """ radio nowy swiat """ to "https://nowyswiat.online/assets/favicons/android-icon-192x192.png",
        """^ (radio )?357 """ to "https://radio357.pl/wp-content/uploads/2022/04/c5399c0d-1b8e-43d5-b23b-e5cef1857856.png",
        """ rmf ?24 """ to "https://www.rmf24.pl/i/2022/favicon/apple-icon-120x120.png",
        """ rmf ?maxx* """ to "https://www.rmfmaxx.pl/assets-22/images/favicons/apple-touch-icon.png",
        """ rmf fm |^ (radio )?rmf ${'$'}""" to "https://www.rmf.fm/assets/images/favicon/apple-icon-120x120.png?3",
        """ rmf """ to "https://www.rmfon.pl/assets/images/favicon/apple-touch-icon.png",
        """ radio zet |^ zet """ to "https://gfx.radiozet.pl/extension/radiozet/design/standard/images/favicon/apple-touch-icon.png",
        """ vox fm | radio vox """ to "https://www.voxfm.pl/apple-touch-icon.png",
        """ eska rock """ to "https://cdn.radios.smcloud.net/t/radios/ESKA_ROCK500_rp-ew5e-TH25-89A9_500x500.jpg",
        """ eska ?2 """ to "https://player2.eska.pl/apple-touch-icon.png",
        """ eska """ to "https://www.eska.pl/apple-touch-icon.png",
        """ tok ?fm """ to "https://static.tokfm.pl/prodstatic360/img/logo_tokfm_fb.png",
        """ (polskie radio|pr|radio) (program )?(trojka|3|iii) """ to "https://static2.mytuner.mobi/media/tvos_radios/260/polskie-radio-program-iii-pr3-trojka.00c2edf5.png",
        """ polskie radio (${'$'}|program |[1-4] |24 |jedynka |dwojka |czworka |chopin |kierowcow )| polskiego radia |^ (radio |pr )?(jedynka|dwojka|czworka|kierowcow) """ to "https://www.polskieradio.pl/favicon.ico",
        """ radio maryja """ to "https://www.radiomaryja.pl/wp-content/uploads/2021/08/radio-logo.jpg",
        """ radio plus """ to "https://www.radioplus.pl/apple-touch-icon.png",
        """^ rock radio """ to "https://covers.tuba.pl/tuba3/_js/player_2020/assets/img/brands/rr/logo-rr.svg",
        """^ radio gdansk """ to "https://radiogdansk.pl/wp-content/uploads/2020/12/radio-gdansk-logo.svg",
        """ disco party """ to "https://discoparty.pl/wp-content/uploads/2023/01/cropped-logotyp-180x180.png",
        """^ (radio )?italo4you """ to "https://cdn-radiotime-logos.tunein.com/s98663q.png",
    ).map { Regex(it.first) to it.second }
    internal fun brandLogo(name: String, cc: String): String { if (cc.isNotEmpty() && !cc.equals("PL", true)) return ""; val n = fold(name); return BRANDS.firstOrNull { it.first.containsMatchIn(n) }?.second ?: "" }
    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")
    private const val TOP = "/json/stations/search?hidebroken=true&order=clickcount&reverse=true"

    fun popular(cc: String, region: JSONObject?, ok: (String) -> Boolean): List<JSONObject> {
        var here = if (cc.isEmpty()) emptyList() else stations(get("$TOP&limit=100&countrycode=" + enc(cc)), ok)
        if (region != null && here.isNotEmpty()) {
            fun words(k: String) = region.optJSONArray(k)?.let { a -> (0 until a.length()).map { a.optString(it) }.filter { it.isNotBlank() } }.orEmpty()
            val mine = words("mine"); val others = words("others"); val ids = here.map { it.optString("id") }.toHashSet(); val near = ArrayList<JSONObject>()
            for (q in words("states").map { "state=" + enc(it) } + words("names").map { "name=" + enc(it) })
                try { for (s in stations(get("$TOP&limit=60&countrycode=" + enc(cc) + "&" + q), ok)) if (rank(s, mine, others) == 0 && ids.add(s.optString("id"))) near.add(s) } catch (e: Exception) { /* wystarczą popularne */ }
            near.addAll(EXTRA.filter { e -> e.optString("cc") == cc && ok(e.optString("url")) && rank(e, mine, others) == 0 && (here + near).none { it.optString("name").contains(e.optString("name"), true) } })
            here = (here + near).sortedWith(compareBy<JSONObject> { rank(it, mine, others) }.thenByDescending { it.optInt("clicks") }).take(100)
        }
        return here.ifEmpty { stations(get("$TOP&limit=100"), ok) }
    }
    /** Jak fold i regionRank w core.js: 0 – stacja z regionu, 1 – ogólnokrajowa, 2 – wersja dla innego regionu. */
    internal fun fold(s: String): String = " " + java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFD).replace(Regex("[\\u0300-\\u036f]"), "").lowercase(Locale.ROOT).replace('ł', 'l').replace(Regex("[^\\p{L}\\p{N}]+"), " ").trim()
        .replace(Regex("doln[a-z]* slask[a-z]*|dolno slask[a-z]*|lower silesia[a-z]*"), "dolnoslask").replace(Regex("zachodni[a-z]* pomorz[a-z]*|pomorz[a-z]* zachodni[a-z]*|zachodnio pomorsk[a-z]*|west pomerani[a-z]*"), "zachodniopomorsk").replace(Regex("kujawsko pomorsk[a-z]*"), "kujaw") + " "
    internal fun rank(s: JSONObject, mine: List<String>, others: List<String>): Int {
        fun hit(t: String, l: List<String>): Boolean { val x = fold(t); return l.any { x.contains(" $it") } }
        val name = s.optString("name")
        return if (hit(name, mine)) 0 else if (hit(name, others)) 2 else if (hit(s.optString("state") + " , " + s.optString("tags"), mine)) 0 else 1
    }
    /** Najpierw dokładna nazwa, potem stacje z kraju użytkownika, reszta według popularności. */
    fun search(q: String, cc: String, ok: (String) -> Boolean): List<JSONObject> {
        val found = LinkedHashMap<String, JSONObject>(); var err: Exception? = null
        for (v in spellings(q)) try { for (o in stations(get("$TOP&limit=60&name=" + enc(v)), ok)) if (!found.containsKey(o.optString("id"))) found[o.optString("id")] = o } catch (e: Exception) { err = e }
        val flat = q.replace(Regex("\\s+"), "").lowercase(Locale.ROOT)
        fun flat(o: JSONObject) = o.optString("name").replace(Regex("[^\\p{L}\\p{N}]"), "").lowercase(Locale.ROOT)
        if (flat.length >= 3) EXTRA.filter { e -> flat(e).contains(flat) && ok(e.optString("url")) && found.values.none { it.optString("cc") == e.optString("cc") && flat(it).contains(flat(e)) } }.forEach { found[it.optString("id")] = it }
        if (found.isEmpty()) err?.let { throw it }
        return found.values.sortedBy { if (it.optString("name").equals(q, true)) 0 else if (it.optString("cc") == cc) 1 else 2 }
    }
    /** „Melo radio” znajduje też „Meloradio”, a „radiofest” – „Radio Fest”. To samo co PakerRadio.spellings w core.js. */
    internal fun spellings(q: String): List<String> {
        val t = q.trim().replace(Regex("\\s+"), " ")
        return listOf(t, t.replace(" ", ""), Regex("^radio(?=\\S{3})", RegexOption.IGNORE_CASE).replace(t, "radio ")).filter { it.isNotEmpty() }.distinct()
    }
    /** Stacje dodane na prośbę słuchaczy (jak EXTRA w core.js). */
    private val EXTRA get() = listOf(JSONObject().put("id", "p-wama").put("name", "Radio WaMa").put("url", "https://stream.radio7.pl:8002/wama.mp3").put("logo", "https://radiowama.pl/assets/radio-wama-logo.png").put("cc", "PL").put("state", "Warmińsko-mazurskie"),
        JSONObject().put("id", "p-pr1").put("name", "Polskie Radio Jedynka").put("url", "https://stream11.polskieradio.pl/pr1/pr1.sdp/playlist.m3u8").put("logo", "").put("cc", "PL"),
        JSONObject().put("id", "p-pr2").put("name", "Polskie Radio Dwójka").put("url", "https://stream12.polskieradio.pl/pr2/pr2.sdp/playlist.m3u8").put("logo", "").put("cc", "PL"),
        JSONObject().put("id", "p-pr24").put("name", "Polskie Radio 24").put("url", "https://stream15.polskieradio.pl/pr24/pr24.sdp/playlist.m3u8").put("logo", "").put("cc", "PL"),
        JSONObject().put("id", "p-dewuradio").put("name", "Dewuradio").put("url", "https://stream4.nadaje.com:10185/radio").put("logo", "https://dewuradio.pl/wp-content/uploads/2024/12/cropped-dr1-270x270.jpg").put("cc", "PL").put("state", "Dolnośląskie"),
        JSONObject().put("id", "p-red7").put("name", "Radio Red7").put("url", "https://s.red7.pl/stream256").put("logo", "https://red7.pl/img/R7.webp").put("cc", "PL"),
        JSONObject().put("id", "p-red7-vibe").put("name", "Red7 Vibe").put("url", "https://s.red7.pl/edm256").put("logo", "https://red7.pl/img/R7.webp").put("cc", "PL"),
        JSONObject().put("id", "p-red7-disco").put("name", "Red7 Disco").put("url", "https://s.red7.pl/disco256").put("logo", "https://red7.pl/img/R7.webp").put("cc", "PL"),
        JSONObject().put("id", "p-red7-rap").put("name", "Red7 Rap i Hip-Hop").put("url", "https://s.red7.pl/rap256").put("logo", "https://red7.pl/img/R7.webp").put("cc", "PL"),
        JSONObject().put("id", "p-red7-club").put("name", "Red7 Club Nights").put("url", "https://s.red7.pl/mixes256").put("logo", "https://red7.pl/img/R7.webp").put("cc", "PL"),
        JSONObject().put("id", "p-radio90").put("name", "Radio 90 FM").put("url", "https://srv1.streamradiowy.eu/radio90").put("logo", "https://www.radio90.pl/favicon.ico").put("cc", "PL").put("state", "Śląskie"),
        JSONObject().put("id", "p-eska2110").put("name", "Radio ESKA Olsztyn").put("url", "https://ic1.smcdn.pl/2110-1.mp3").put("logo", "https://www.eska.pl/favicon.ico").put("cc", "PL").put("state", "Warmińsko-mazurskie"),
        JSONObject().put("id", "p-eska2190").put("name", "Radio ESKA Zielona Góra").put("url", "https://ic1.smcdn.pl/2190-1.mp3").put("logo", "https://www.eska.pl/favicon.ico").put("cc", "PL").put("state", "Lubuskie"),
        JSONObject().put("id", "p-eska2150").put("name", "Radio ESKA Toruń").put("url", "https://ic1.smcdn.pl/2150-1.mp3").put("logo", "https://www.eska.pl/favicon.ico").put("cc", "PL").put("state", "Kujawsko-pomorskie"),
        JSONObject().put("id", "p-eska2450").put("name", "Radio ESKA Grudziądz").put("url", "https://ic1.smcdn.pl/2450-1.mp3").put("logo", "https://www.eska.pl/favicon.ico").put("cc", "PL").put("state", "Kujawsko-pomorskie"),
        JSONObject().put("id", "p-eska2270").put("name", "Radio ESKA Koszalin").put("url", "https://ic1.smcdn.pl/2270-1.mp3").put("logo", "https://www.eska.pl/favicon.ico").put("cc", "PL").put("state", "Zachodniopomorskie"),
        JSONObject().put("id", "p-eska2310").put("name", "Radio ESKA Szczecinek").put("url", "https://ic1.smcdn.pl/2310-1.mp3").put("logo", "https://www.eska.pl/favicon.ico").put("cc", "PL").put("state", "Zachodniopomorskie"),
        JSONObject().put("id", "p-eska2200").put("name", "Radio ESKA Ostrów-Kalisz").put("url", "https://ic1.smcdn.pl/2200-1.mp3").put("logo", "https://www.eska.pl/favicon.ico").put("cc", "PL").put("state", "Wielkopolskie"),
        JSONObject().put("id", "p-eska2010").put("name", "Radio ESKA Bełchatów").put("url", "https://ic1.smcdn.pl/2010-1.mp3").put("logo", "https://www.eska.pl/favicon.ico").put("cc", "PL").put("state", "Łódzkie"),
        JSONObject().put("id", "p-eska2460").put("name", "Radio ESKA Łomża").put("url", "https://ic1.smcdn.pl/2460-1.mp3").put("logo", "https://www.eska.pl/favicon.ico").put("cc", "PL").put("state", "Podlaskie"),
        JSONObject().put("id", "p-eska2570").put("name", "Radio ESKA Południe").put("url", "https://ic1.smcdn.pl/2570-1.mp3").put("logo", "https://www.eska.pl/favicon.ico").put("cc", "PL").put("state", "Śląskie"),
        JSONObject().put("id", "p-eska2300").put("name", "Radio ESKA Beskidy").put("url", "https://ic1.smcdn.pl/2300-1.mp3").put("logo", "https://www.eska.pl/favicon.ico").put("cc", "PL").put("state", "Śląskie"),
        JSONObject().put("id", "p-eska2330").put("name", "Radio ESKA Małopolska").put("url", "https://ic1.smcdn.pl/2330-1.mp3").put("logo", "https://www.eska.pl/favicon.ico").put("cc", "PL").put("state", "Małopolskie"),
        JSONObject().put("id", "p-radom").put("name", "Radio Radom").put("url", "https://stream6.nadaje.com:15293/radioradompl").put("logo", "https://radioradom.pl/favicon.ico").put("cc", "PL").put("state", "Mazowieckie"),
        JSONObject().put("id", "p-rekord-radom").put("name", "Radio Rekord Radom").put("url", "https://stream3.nadaje.com:8007/radom2").put("logo", "https://www.radiorekord.pl/img/icons/msapplication-icon-144x144.png").put("cc", "PL").put("state", "Mazowieckie"),
        JSONObject().put("id", "p-krdp").put("name", "KRDP Ciechanów").put("url", "https://s1.slotex.pl/shoutcast/7762/stream?sid=1").put("logo", "https://krdp.fm/wp-content/uploads/2021/02/cropped-cropped-LOGO_-1-270x270.png").put("cc", "PL").put("state", "Mazowieckie"),
        JSONObject().put("id", "p-meteor").put("name", "Radio Meteor UAM").put("url", "http://icecast.meteor.amu.edu.pl:8000/meteor.mp3").put("logo", "").put("cc", "PL").put("state", "Wielkopolskie"),
        JSONObject().put("id", "p-slonsky").put("name", "Slonsky Radio").put("url", "https://h2866159.stratoserver.net:8443/").put("logo", "https://slonskyradio.eu/wp-content/uploads/2023/05/SlonskyRadio-logoA.png").put("cc", "PL").put("state", "Śląskie"))
    fun byId(id: String, ok: (String) -> Boolean): JSONObject? = stations(get("/json/stations/byuuid?uuids=" + enc(id)), ok).firstOrNull()
}
