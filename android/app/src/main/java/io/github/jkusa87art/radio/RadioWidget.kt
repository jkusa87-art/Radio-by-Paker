package io.github.jkusa87art.radio

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.widget.RemoteViews
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors

/** Mały widżet na ekran główny: nazwa stacji i przycisk odtwarzaj/zatrzymaj. Odbiera też dotknięcia dużego. */
open class RadioWidget : AppWidgetProvider() {
    companion object {
        const val ACTION_TOGGLE = "io.github.jkusa87art.radio.TOGGLE"
        const val ACTION_PREV = "io.github.jkusa87art.radio.PREV"
        const val ACTION_NEXT = "io.github.jkusa87art.radio.NEXT"
        const val ACTION_STATION = "io.github.jkusa87art.radio.STATION"
        private const val FLAGS = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        private val io = Executors.newSingleThreadExecutor { r -> Thread(r, "widget").apply { isDaemon = true } }
        private val main = Handler(Looper.getMainLooper())

        fun refresh(ctx: Context) {
            val c = ctx.applicationContext
            try {
                val mgr = AppWidgetManager.getInstance(c) ?: return // telewizory i radia bez widżetów
                for (id in mgr.getAppWidgetIds(ComponentName(c, RadioWidget::class.java))) mgr.updateAppWidget(id, small(c))
                val big = mgr.getAppWidgetIds(ComponentName(c, BigWidget::class.java)); if (big.isNotEmpty()) paint(c, mgr, big)
            } catch (e: RuntimeException) { android.util.Log.w("RadioPaker", "widget", e) }
        }
        /** Najpierw napisy i przyciski, a logo po chwili, gdy się wczytają (albo pobiorą). */
        internal fun paint(c: Context, mgr: AppWidgetManager, ids: IntArray, done: () -> Unit = {}) {
            io.execute {
                try { for (wait in listOf(false, true)) for (id in ids) mgr.updateAppWidget(id, big(c, tall(mgr.getAppWidgetOptions(id)), wait, narrow(mgr.getAppWidgetOptions(id)))) }
                catch (e: RuntimeException) { android.util.Log.w("RadioPaker", "widget", e) }
                main.post(done)
            }
        }
        private fun tall(o: Bundle?) = (o?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT) ?: 0) >= 200
        /** Wąski ekran główny: przyciski pod nazwą, bo obok by się nie zmieściły. */
        private fun narrow(o: Bundle?) = (o?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) ?: 0) in 1..299
        private fun send(c: Context, action: String, id: String = ""): PendingIntent = PendingIntent.getBroadcast(c, 2, Intent(c, RadioWidget::class.java).setAction(action).setData(Uri.fromParts("station", id, null)), FLAGS)
        private fun open(c: Context) = PendingIntent.getActivity(c, 1, Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), FLAGS)
        private fun list(c: Context, k: String): List<JSONObject> = try { val a = JSONArray(c.getSharedPreferences("w", 0).getString(k, "[]")); (0 until a.length()).mapNotNull { a.optJSONObject(it) }.filter { it.optString("id").isNotBlank() } } catch (e: org.json.JSONException) { emptyList() }
        /** Co pokazać: gra usługa, a gdy jej nie ma, ostatnio słuchana stacja. */
        private fun face(c: Context): JSONObject = PlaybackService.face ?: list(c, "recent").firstOrNull() ?: JSONObject().put("name", c.getSharedPreferences("w", 0).getString("n", null).orEmpty())
        /** Bez żadnej znanej stacji przycisk po prostu otwiera program. */
        private fun toggle(c: Context) = if (PlaybackService.face?.optString("name").isNullOrEmpty() && list(c, "recent").isEmpty() && list(c, "favs").isEmpty()) open(c) else send(c, ACTION_TOGGLE)
        private fun on(f: JSONObject) = f.optBoolean("on") || f.optBoolean("busy")

        internal fun small(ctx: Context): RemoteViews {
            val v = RemoteViews(ctx.packageName, R.layout.widget); val f = face(ctx)
            v.setTextViewText(R.id.w_name, f.optString("name").ifEmpty { ctx.getString(R.string.app_name) })
            v.setImageViewResource(R.id.w_play, if (on(f)) R.drawable.w_stop else R.drawable.w_play)
            v.setContentDescription(R.id.w_play, ctx.getString(if (on(f)) R.string.f_stop else R.string.f_play))
            v.setOnClickPendingIntent(R.id.w_name, open(ctx)); v.setOnClickPendingIntent(R.id.w_play, toggle(ctx))
            return v
        }
        private val SLOTS = intArrayOf(R.id.w_f1, R.id.w_f2, R.id.w_f3, R.id.w_f4, R.id.w_f5, R.id.w_f6, R.id.w_f7, R.id.w_f8, R.id.w_f9, R.id.w_f10)
        internal fun big(c: Context, tall: Boolean, logos: Boolean, narrow: Boolean = false): RemoteViews {
            val v = RemoteViews(c.packageName, if (narrow) R.layout.widget_narrow else R.layout.widget_big); val f = face(c); val name = f.optString("name"); val title = f.optString("title")
            v.setTextViewText(R.id.w_name, title.ifEmpty { name.ifEmpty { c.getString(R.string.app_name) } })
            v.setTextViewText(R.id.w_sub, if (title.isNotEmpty()) name else c.getString(R.string.w_about)); v.setViewVisibility(R.id.w_sub, if (title.isNotEmpty() || name.isEmpty()) View.VISIBLE else View.GONE)
            v.setImageViewResource(R.id.w_play, if (on(f)) R.drawable.w_stop else R.drawable.w_play)
            v.setContentDescription(R.id.w_play, c.getString(if (on(f)) R.string.f_stop else R.string.f_play))
            v.setOnClickPendingIntent(R.id.w_root, open(c)); v.setOnClickPendingIntent(R.id.w_play, toggle(c))
            v.setOnClickPendingIntent(R.id.w_prev, send(c, ACTION_PREV)); v.setOnClickPendingIntent(R.id.w_next, send(c, ACTION_NEXT))
            if (name.isEmpty()) v.setImageViewResource(R.id.w_logo, R.drawable.ic_launcher)
            else { val cover = f.optString("cover"); picture(c, if (cover.isNotEmpty()) LogoProvider.uri(c, title, cover) else LogoProvider.uri(c, name, f.optString("logo")), logos, 168)?.let { v.setImageViewBitmap(R.id.w_logo, it) } }
            val favs = list(c, "favs").take(if (tall) SLOTS.size else SLOTS.size / 2)
            v.setViewVisibility(R.id.w_row1, if (favs.isEmpty()) View.GONE else View.VISIBLE); v.setViewVisibility(R.id.w_row2, if (favs.size > SLOTS.size / 2) View.VISIBLE else View.GONE)
            for ((i, slot) in SLOTS.withIndex()) {
                val s = favs.getOrNull(i); v.setViewVisibility(slot, if (s == null) View.INVISIBLE else View.VISIBLE); if (s == null) continue
                picture(c, LogoProvider.uri(c, s.optString("name"), s.optString("logo")), logos, 120)?.let { v.setImageViewBitmap(slot, it) }
                v.setContentDescription(slot, s.optString("name")); v.setOnClickPendingIntent(slot, send(c, ACTION_STATION, s.optString("id")))
            }
            return v
        }
        /** Logo z zaokrąglonymi rogami; [wait] = wolno pobierać z internetu. */
        private fun picture(c: Context, u: Uri, wait: Boolean, size: Int): Bitmap? = try {
            val src = if (wait || LogoProvider.saved(c, u)) c.contentResolver.openInputStream(u)?.use { BitmapFactory.decodeStream(it) } else null
            if (src == null) null else Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888).also { out ->
                val shader = BitmapShader(Bitmap.createScaledBitmap(src, size, size, true), Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
                Canvas(out).drawRoundRect(RectF(0f, 0f, size.toFloat(), size.toFloat()), size * .2f, size * .2f, Paint(Paint.ANTI_ALIAS_FLAG).apply { this.shader = shader })
            }
        } catch (e: Exception) { null } catch (e: OutOfMemoryError) { null }

        fun canPin(c: Context) = Build.VERSION.SDK_INT >= 26 && try { AppWidgetManager.getInstance(c)?.isRequestPinAppWidgetSupported == true } catch (e: RuntimeException) { false }
        /** System pyta, czy dodać duży widżet do ekranu głównego. */
        fun pin(c: Context): Boolean = canPin(c) && Build.VERSION.SDK_INT >= 26 && try { AppWidgetManager.getInstance(c).requestPinAppWidget(ComponentName(c, BigWidget::class.java), null, null) } catch (e: RuntimeException) { false }
    }

    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) { for (id in ids) mgr.updateAppWidget(id, small(ctx)) }

    override fun onReceive(ctx: Context, intent: Intent) {
        super.onReceive(ctx, intent)
        val action = intent.action; if (action != ACTION_TOGGLE && action != ACTION_PREV && action != ACTION_NEXT && action != ACTION_STATION) return
        val c = ctx.applicationContext; val late = goAsync()
        val fut = MediaController.Builder(c, SessionToken(c, ComponentName(c, PlaybackService::class.java))).buildAsync()
        fut.addListener({
            try {
                val p = fut.get()
                fun start(item: MediaItem) { p.setMediaItem(item); p.prepare(); p.play() }
                when (action) {
                    ACTION_PREV -> p.seekToPrevious()
                    ACTION_NEXT -> p.seekToNext()
                    // stacja usunięta z ulubionych, zanim widżet się odświeżył: nie włączamy zamiast niej poprzedniej
                    ACTION_STATION -> { val id = intent.data?.schemeSpecificPart.orEmpty(); if (list(c, "favs").any { it.optString("id") == id }) start(MediaItem.Builder().setMediaId(id).build()) else refresh(c) }
                    else -> if (p.playWhenReady && p.mediaItemCount > 0 && p.playbackState != androidx.media3.common.Player.STATE_IDLE) p.stop()
                        // puste szukanie = ostatnio słuchana stacja (onAddMediaItems)
                        else if (list(c, "recent").isNotEmpty() || list(c, "favs").isNotEmpty()) start(MediaItem.Builder().setMediaId("last").setRequestMetadata(MediaItem.RequestMetadata.Builder().setSearchQuery("").build()).build())
                }
                // chwila na przejęcie polecenia przez usługę, zanim się rozłączymy
                main.postDelayed({ p.release(); try { late.finish() } catch (e: RuntimeException) { /* już zakończone */ } }, 2_000)
            } catch (e: Exception) { android.util.Log.w("RadioPaker", "widget tap", e); try { late.finish() } catch (x: RuntimeException) { /* już zakończone */ } }
        }, ContextCompat.getMainExecutor(c))
    }
}

/** Duży widżet: logo albo okładka, utwór, trzy przyciski i ulubione stacje (w wyższym dwa rzędy). */
class BigWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) { val late = goAsync(); RadioWidget.paint(ctx.applicationContext, mgr, ids) { late?.finish() } }
    override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, options: Bundle) { RadioWidget.paint(ctx.applicationContext, mgr, intArrayOf(id)) }
}
