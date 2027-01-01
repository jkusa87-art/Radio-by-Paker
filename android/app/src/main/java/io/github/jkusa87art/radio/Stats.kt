package io.github.jkusa87art.radio

import android.content.Context
import org.json.JSONException
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/** Ile czego słuchano: {d: {dzień: {id stacji: sekundy}}, n: {id: [nazwa, logo]}}. Zostaje w pamięci programu na tym urządzeniu. Ten sam zapis co w shared/core.js. */
internal object Stats {
    private fun prefs(c: Context) = c.getSharedPreferences("stats", 0)
    private fun day(shift: Int = 0) = SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(Date(Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, shift) }.timeInMillis))
    fun on(c: Context) = prefs(c).getBoolean("on", true)
    fun set(c: Context, on: Boolean) = prefs(c).edit().putBoolean("on", on).apply()
    fun clear(c: Context) = synchronized(this) { prefs(c).edit().remove("all").apply() }
    fun json(c: Context): String = prefs(c).getString("all", "{}") ?: "{}"
    fun add(c: Context, station: JSONObject, sec: Int) = synchronized(this) {
        val id = station.optString("id"); if (id.isBlank() || sec <= 0 || !on(c)) return@synchronized
        val o = try { JSONObject(json(c)) } catch (e: JSONException) { JSONObject() }
        val d = o.optJSONObject("d") ?: JSONObject().also { o.put("d", it) }; val n = o.optJSONObject("n") ?: JSONObject().also { o.put("n", it) }
        val today = day(); val now = d.optJSONObject(today)
        if (now == null) { // nowy dzień: przy okazji znika wszystko starsze niż rok
            val from = day(-365); d.keys().asSequence().toList().filter { it < from }.forEach { d.remove(it) }
            val used = d.keys().asSequence().toList().flatMap { k -> d.optJSONObject(k)?.keys()?.asSequence()?.toList().orEmpty() }.toSet(); n.keys().asSequence().toList().filter { it !in used }.forEach { n.remove(it) }
        }
        val t = now ?: JSONObject().also { d.put(today, it) }
        t.put(id, t.optInt(id) + sec); n.put(id, org.json.JSONArray().put(station.optString("name")).put(station.optString("logo")))
        prefs(c).edit().putString("all", o.toString()).apply()
    }
}
