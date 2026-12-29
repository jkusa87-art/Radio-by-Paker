package io.github.jkusa87art.radio

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Collections

/** Okładka płyty do „wykonawca - tytuł” z otwartej bazy MusicBrainz i Cover Art Archive (to samo co coverQuery i coverPick w core.js). Wywołania blokują wątek. */
internal object Covers {
    /** Zmieniane tylko w testach. */
    @Volatile var base = "https://musicbrainz.org"
    @Volatile var art = "https://coverartarchive.org/release-group/%s/front-250"
    private val memo = Collections.synchronizedMap(object : LinkedHashMap<String, String>() { override fun removeEldestEntry(e: MutableMap.MutableEntry<String, String>) = size > 200 })
    private var last = 0L

    internal fun split(song: String): Pair<String, String>? {
        val t = song.replace(Regex("\\s*[\\[(][^\\])]*[\\])]"), " ").replace(Regex("\\s+"), " ").trim(); val i = t.indexOf(" - "); if (i < 1) return null
        val a = t.substring(0, i).trim(); val b = t.substring(i + 3).trim(); return if (a.length < 2 || b.length < 2 || song.length > 160) null else a to b
    }
    private fun lead(a: String) = a.split(Regex("\\s+(?:feat\\.?|ft\\.?|featuring|vs\\.?|x|&|i|and)\\s+|\\s*[,;/]\\s*", RegexOption.IGNORE_CASE))[0].trim()
    private fun quote(s: String) = "\"" + s.replace(Regex("[\"\\\\]"), " ").trim() + "\""
    private fun flat(s: String) = Catalog.fold(s).replace(" ", "")

    @Synchronized private fun ask(ctx: Context, artist: String, title: String): List<String> {
        val wait = last + 1_200 - System.currentTimeMillis(); if (wait > 0) Thread.sleep(minOf(wait, 1_200)); last = System.currentTimeMillis() // baza prosi o najwyżej jedno pytanie na sekundę
        val c = URL(base + "/ws/2/recording?fmt=json&limit=15&query=" + URLEncoder.encode("recording:${quote(title)} AND artist:${quote(lead(artist))}", "UTF-8")).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 6_000; c.readTimeout = 8_000
            c.setRequestProperty("User-Agent", "RadioByPaker/" + (try { ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName } catch (e: Exception) { "1" }) + " (pakersoft@gmail.com)")
            if (c.responseCode != 200) throw IOException("HTTP " + c.responseCode)
            return pick(JSONObject(String(c.inputStream.use { Caster.some(it, 2 * 1024 * 1024) })), artist, title)
        } finally { c.disconnect() }
    }
    private fun list(a: JSONArray?) = if (a == null) emptyList() else (0 until a.length()).mapNotNull { a.optJSONObject(it) }
    /** Grupy wydań od najlepszej: płyta albo singiel wykonawcy, potem składanki; starsze przed nowszymi. */
    internal fun pick(j: JSONObject, artist: String, title: String): List<String> {
        val want = flat(lead(artist)); val name = flat(title); val out = HashMap<String, Pair<Int, String>>()
        for (r in list(j.optJSONArray("recordings"))) {
            if (r.optInt("score") < 80 || !flat(r.optString("title")).let { it.isNotEmpty() && (it.startsWith(name) || name.startsWith(it)) }) continue
            if (list(r.optJSONArray("artist-credit")).none { flat(it.optString("name")).let { n -> n.isNotEmpty() && (n.contains(want) || want.contains(n)) } }) continue
            for (x in list(r.optJSONArray("releases"))) {
                val g = x.optJSONObject("release-group") ?: continue; val id = g.optString("id"); if (!Regex("[0-9a-f-]{36}").matches(id)) continue
                val rank = (if ((g.optJSONArray("secondary-types")?.length() ?: 0) > 0) 4 else 0) + (if (x.optString("status", "Official") != "Official") 2 else 0) + (if (g.optString("primary-type") == "Album") 0 else 1)
                val had = out[id]; val v = rank to x.optString("date").ifEmpty { "9999" }; if (had == null || compareValuesBy(v, had, { it.first }, { it.second }) < 0) out[id] = v
            }
        }
        return out.entries.sortedWith(compareBy({ it.value.first }, { it.value.second })).take(4).map { it.key }
    }
    /** Adres okładki, która na pewno się otwiera, albo pusty tekst. */
    fun find(ctx: Context, song: String): String {
        memo[song]?.let { return it }
        val (a, t) = split(song) ?: return ""
        val ids = ask(ctx, a, t).ifEmpty { ask(ctx, t, a) } // niektóre stacje podają najpierw tytuł
        val url = ids.map { art.replace("%s", it) }.firstOrNull { LogoProvider.has(ctx, LogoProvider.uri(ctx, song, it)) }.orEmpty()
        memo[song] = url; return url
    }
}
