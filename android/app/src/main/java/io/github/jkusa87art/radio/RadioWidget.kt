package io.github.jkusa87art.radio

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken

/** Widżet na ekran główny: nazwa ostatniej stacji, przycisk odtwarzaj/zatrzymaj, dotknięcie nazwy otwiera program. */
class RadioWidget : AppWidgetProvider() {
    companion object {
        const val ACTION_TOGGLE = "io.github.jkusa87art.radio.TOGGLE"

        fun refresh(ctx: Context) {
            val mgr = AppWidgetManager.getInstance(ctx)
            val ids = mgr.getAppWidgetIds(ComponentName(ctx, RadioWidget::class.java))
            for (id in ids) mgr.updateAppWidget(id, views(ctx))
        }

        private fun views(ctx: Context): RemoteViews {
            val v = RemoteViews(ctx.packageName, R.layout.widget)
            val name = ctx.getSharedPreferences("w", 0).getString("n", null) ?: ctx.getString(R.string.app_name)
            v.setTextViewText(R.id.w_name, name)
            val open = PendingIntent.getActivity(ctx, 1, Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            v.setOnClickPendingIntent(R.id.w_name, open)
            val tg = PendingIntent.getBroadcast(ctx, 2, Intent(ctx, RadioWidget::class.java).setAction(ACTION_TOGGLE), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            v.setOnClickPendingIntent(R.id.w_play, tg)
            return v
        }
    }

    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
        for (id in ids) mgr.updateAppWidget(id, views(ctx))
    }

    override fun onReceive(ctx: Context, intent: Intent) {
        super.onReceive(ctx, intent)
        if (intent.action != ACTION_TOGGLE) return
        val token = SessionToken(ctx, ComponentName(ctx, PlaybackService::class.java))
        val fut = MediaController.Builder(ctx, token).buildAsync()
        fut.addListener({
            try {
                val c = fut.get()
                if (c.mediaItemCount == 0) {
                    ctx.startActivity(Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                } else if (c.isPlaying || c.playWhenReady) c.pause() else c.play()
                c.release()
            } catch (e: Exception) { /* usługa niedostępna */ }
        }, androidx.core.content.ContextCompat.getMainExecutor(ctx))
    }
}
