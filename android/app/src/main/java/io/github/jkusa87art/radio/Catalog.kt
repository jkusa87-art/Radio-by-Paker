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
            out.add(JSONObject().put("id", id).put("name", name).put("url", url).put("logo", s.optString("favicon").trim()).put("cc", s.optString("countrycode").uppercase(Locale.ROOT)))
        }
        return out
    }
    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")
    private const val TOP = "/json/stations/search?hidebroken=true&order=clickcount&reverse=true"

    fun popular(cc: String, ok: (String) -> Boolean): List<JSONObject> {
        val here = if (cc.isEmpty()) emptyList() else stations(get("$TOP&limit=100&countrycode=" + enc(cc)), ok)
        return here.ifEmpty { stations(get("$TOP&limit=100"), ok) }
    }
    /** Najpierw dokładna nazwa, potem stacje z kraju użytkownika, reszta według popularności. */
    fun search(q: String, cc: String, ok: (String) -> Boolean): List<JSONObject> {
        val found = LinkedHashMap<String, JSONObject>(); var err: Exception? = null
        for (v in spellings(q)) try { for (o in stations(get("$TOP&limit=60&name=" + enc(v)), ok)) if (!found.containsKey(o.optString("id"))) found[o.optString("id")] = o } catch (e: Exception) { err = e }
        val flat = q.replace(Regex("\\s+"), "").lowercase(Locale.ROOT)
        fun flat(o: JSONObject) = o.optString("name").replace(Regex("[^\\p{L}\\p{N}]"), "").lowercase(Locale.ROOT)
        if (flat.length >= 3) EXTRA.filter { e -> flat(e).contains(flat) && ok(e.optString("url")) && found.values.none { flat(it).contains(flat(e)) } }.forEach { found[it.optString("id")] = it }
        if (found.isEmpty()) err?.let { throw it }
        return found.values.sortedBy { if (it.optString("name").equals(q, true)) 0 else if (it.optString("cc") == cc) 1 else 2 }
    }
    /** „Melo radio” znajduje też „Meloradio”, a „radiofest” – „Radio Fest”. To samo co PakerRadio.spellings w core.js. */
    internal fun spellings(q: String): List<String> {
        val t = q.trim().replace(Regex("\\s+"), " ")
        return listOf(t, t.replace(" ", ""), Regex("^radio(?=\\S{3})", RegexOption.IGNORE_CASE).replace(t, "radio ")).filter { it.isNotEmpty() }.distinct()
    }
    /** Stacje dodane na prośbę słuchaczy (jak EXTRA w core.js). */
    private val EXTRA get() = listOf(JSONObject().put("id", "p-wama").put("name", "Radio WaMa").put("url", "https://stream.radio7.pl:8002/wama.mp3").put("logo", "https://radiowama.pl/assets/radio-wama-logo.png").put("cc", "PL"),
        JSONObject().put("id", "p-dewuradio").put("name", "Dewuradio").put("url", "https://stream4.nadaje.com:10185/radio").put("logo", "https://dewuradio.pl/wp-content/uploads/2024/12/cropped-dr1-270x270.jpg").put("cc", "PL"),
        JSONObject().put("id", "p-red7").put("name", "Radio Red7").put("url", "https://s.red7.pl/stream256").put("logo", "https://red7.pl/img/R7.webp").put("cc", "PL"),
        JSONObject().put("id", "p-red7-vibe").put("name", "Red7 Vibe").put("url", "https://s.red7.pl/edm256").put("logo", "https://red7.pl/img/R7.webp").put("cc", "PL"),
        JSONObject().put("id", "p-red7-disco").put("name", "Red7 Disco").put("url", "https://s.red7.pl/disco256").put("logo", "https://red7.pl/img/R7.webp").put("cc", "PL"),
        JSONObject().put("id", "p-red7-rap").put("name", "Red7 Rap i Hip-Hop").put("url", "https://s.red7.pl/rap256").put("logo", "https://red7.pl/img/R7.webp").put("cc", "PL"),
        JSONObject().put("id", "p-red7-club").put("name", "Red7 Club Nights").put("url", "https://s.red7.pl/mixes256").put("logo", "https://red7.pl/img/R7.webp").put("cc", "PL"))
    fun byId(id: String, ok: (String) -> Boolean): JSONObject? = stations(get("/json/stations/byuuid?uuids=" + enc(id)), ok).firstOrNull()
}
