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
    fun search(q: String, cc: String, ok: (String) -> Boolean): List<JSONObject> =
        stations(get("$TOP&limit=60&name=" + enc(q)), ok).sortedBy { if (it.optString("name").equals(q, true)) 0 else if (it.optString("cc") == cc) 1 else 2 }
    fun byId(id: String, ok: (String) -> Boolean): JSONObject? = stations(get("/json/stations/byuuid?uuids=" + enc(id)), ok).firstOrNull()
}
