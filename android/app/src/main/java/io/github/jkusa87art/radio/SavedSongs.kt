package io.github.jkusa87art.radio

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Zapamiętane utwory: [{t, id, n, title}], najnowsze pierwsze. Jedna lista dla programu, powiadomienia i samochodu.
 *  Gdy stacja nie podaje tytułu (title = ""), zostaje jej nazwa i godzina. Zasady są takie same jak w app.js. */
internal object SavedSongs {
    private const val KEY = "songs"
    private const val MAX = 500
    /** Dla stacji bez tytułu: tak długo wpis dotyczy tego, co właśnie leci. */
    const val FRESH = 180_000L
    /** Lista się zmieniła: odświeża serduszko w powiadomieniu i samochodzie. */
    @Volatile var onChange: (() -> Unit)? = null
    /** Listę zmieniono poza interfejsem programu. */
    @Volatile var onOutside: (() -> Unit)? = null

    fun json(ctx: Context): String = ctx.getSharedPreferences("w", 0).getString(KEY, "[]") ?: "[]"
    private fun list(ctx: Context): List<JSONObject> = try { val a = JSONArray(json(ctx)); (0 until a.length()).mapNotNull { a.optJSONObject(it) } } catch (e: org.json.JSONException) { emptyList() }
    private fun index(l: List<JSONObject>, id: String, title: String): Int =
        if (title.isNotEmpty()) l.indexOfFirst { it.optString("title").equals(title, true) }
        else l.indexOfFirst { it.optString("title").isEmpty() && it.optString("id") == id && System.currentTimeMillis() - it.optLong("t") < FRESH }

    fun has(ctx: Context, id: String, title: String): Boolean = index(list(ctx), id, title) >= 0
    @Synchronized fun save(ctx: Context, json: String) {
        try { JSONArray(json) } catch (e: org.json.JSONException) { return }
        ctx.getSharedPreferences("w", 0).edit().putString(KEY, json).apply(); onChange?.invoke()
    }
    /** Dodaje utwór, a już zapamiętany usuwa. */
    @Synchronized fun toggle(ctx: Context, id: String, station: String, title: String) {
        val l = list(ctx).toMutableList(); val i = index(l, id, title)
        if (i >= 0) l.removeAt(i) else l.add(0, JSONObject().put("t", System.currentTimeMillis()).put("id", id).put("n", station).put("title", title))
        save(ctx, JSONArray(l.take(MAX)).toString()); onOutside?.invoke()
    }
}
