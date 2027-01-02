package io.github.jkusa87art.radio

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Outline
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.TextUtils
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewOutlineProvider
import android.view.WindowManager
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import kotlin.math.abs

/**
 * Mały pasek radia nad mapą i innymi aplikacjami. Zwinięty to kółko z logo stacji, które można przesunąć; dotknięty pokazuje stację,
 * utwór, przyciski i wejście do programu, a po chwili sam się zwija. Widać go tylko wtedy, gdy radio gra, a na ekranie jest inny program.
 * Wszystko poza odczytem obrazka działa w głównym wątku.
 */
@SuppressLint("StaticFieldLeak", "ClickableViewAccessibility")
internal object FloatBar {
    private const val FOLD_MS = 6_000L
    private const val LINGER_MS = 60_000L // po zatrzymaniu zostaje przez minutę, żeby dało się włączyć radio z powrotem
    private val main = Handler(Looper.getMainLooper())
    private var ctx: Context? = null
    private var state: (() -> JSONObject)? = null
    private var act: ((String) -> Unit)? = null
    private var inFront = false
    private var hidden = false // schowany krzyżykiem: wraca po następnym otwarciu programu
    private var stoppedAt = 0L
    private var box: LinearLayout? = null
    private var params: WindowManager.LayoutParams? = null
    private lateinit var disc: ImageView
    private lateinit var more: LinearLayout
    private lateinit var name: TextView
    private lateinit var song: TextView
    private lateinit var main2: TextView
    private lateinit var ad: TextView
    private var picture = ""

    private fun prefs(c: Context) = c.getSharedPreferences("radio", Context.MODE_PRIVATE)
    fun wanted(c: Context) = prefs(c).getBoolean("float", false)
    fun want(c: Context, on: Boolean) { prefs(c).edit().putBoolean("float", on).apply(); hidden = false; refresh() }
    fun allowed(c: Context) = Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(c)
    /** Ekran zgody „Wyświetlanie nad innymi aplikacjami”; część radii samochodowych ma tylko ogólny ekran programu. */
    fun ask(a: Activity): Boolean {
        return open(a, Settings.ACTION_MANAGE_OVERLAY_PERMISSION) || info(a)
    }
    fun info(a: Activity) = open(a, Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
    private fun open(a: Activity, screen: String) = try { a.startActivity(Intent(screen, Uri.fromParts("package", a.packageName, null)).addFlags(Intent.FLAG_ACTIVITY_NO_USER_ACTION)); true } catch (e: Exception) { false }

    fun attach(c: Context, state: () -> JSONObject, act: (String) -> Unit) { ctx = c; this.state = state; this.act = act; refresh() }
    fun detach() { main.removeCallbacks(update); main.removeCallbacks(fold); remove(); ctx = null; state = null; act = null; stoppedAt = 0 }
    fun front(on: Boolean) { inFront = on; if (on) hidden = false; refresh() }
    fun refresh() { main.removeCallbacks(update); main.postDelayed(update, 120) }
    /** Dla testu. */
    val shown: Boolean get() = box != null
    val open: Boolean get() = box != null && more.visibility == View.VISIBLE
    val window: View? get() = box
    val label: String get() = if (box == null) "" else name.text.toString()

    private val update: Runnable = object : Runnable {
        override fun run() {
            val c = ctx ?: return; val s = state?.invoke() ?: return
            val on = s.optBoolean("on") || s.optBoolean("busy"); val now = android.os.SystemClock.elapsedRealtime()
            if (on) stoppedAt = 0 else if (stoppedAt == 0L) stoppedAt = now
            val linger = box != null && !on && now - stoppedAt < LINGER_MS
            if (inFront || hidden || !(on || linger) || !wanted(c) || !allowed(c)) { remove(); return }
            if (box == null && !build(c)) return
            show(c, s, on)
            if (linger) { main.removeCallbacks(this); main.postDelayed(this, LINGER_MS - (now - stoppedAt) + 100) }
        }
    }
    private val fold = Runnable { if (box != null) expand(false) }
    private fun remove() {
        main.removeCallbacks(fold); val b = box ?: return; box = null; picture = ""
        try { (b.context.getSystemService(Context.WINDOW_SERVICE) as WindowManager).removeView(b) } catch (e: Exception) { /* okno już zniknęło */ }
    }

    private fun dp(c: Context, v: Int) = (v * c.resources.displayMetrics.density + .5f).toInt()
    private fun round(color: Int, r: Float, line: Int = 0, w: Int = 0) = GradientDrawable().apply { setColor(color); cornerRadius = r; if (w > 0) setStroke(w, line) }

    private fun build(c: Context): Boolean {
        val wm = c.getSystemService(Context.WINDOW_SERVICE) as WindowManager; val big = dp(c, 60); val p = prefs(c)
        val b = LinearLayout(c).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; background = round(Color.parseColor("#F20B101B"), big / 2f + dp(c, 4), Color.parseColor("#FF7A1A"), dp(c, 2)); setPadding(dp(c, 4), dp(c, 4), dp(c, 4), dp(c, 4)); layoutDirection = View.LAYOUT_DIRECTION_LTR }
        disc = ImageView(c).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP; setImageResource(R.drawable.ic_launcher); contentDescription = c.getString(R.string.app_name)
            outlineProvider = object : ViewOutlineProvider() { override fun getOutline(v: View, o: Outline) = o.setOval(0, 0, v.width, v.height) }; clipToOutline = true
        }
        fun text(size: Float, color: String, bold: Boolean) = TextView(c).apply { textSize = size; setTextColor(Color.parseColor(color)); maxLines = 1; ellipsize = TextUtils.TruncateAt.END; if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD) }
        name = text(16f, "#FFFFFF", true); song = text(13f, "#C9D1E0", false)
        // znaki zamiast obrazków: wyglądają tak samo na każdym Androidzie i skalują się z ekranem radia
        fun key(sign: String, label: Int, color: String = "#22304B", go: () -> Unit) = TextView(c).apply {
            text = sign; contentDescription = c.getString(label); textSize = 20f; setTextColor(Color.WHITE); gravity = Gravity.CENTER; includeFontPadding = false; background = round(Color.parseColor(color), big / 2f)
            layoutParams = LinearLayout.LayoutParams(dp(c, 48), dp(c, 48)).apply { marginStart = dp(c, 6) }; setOnClickListener { later(); go() }
        }
        main2 = key("\u25A0", R.string.f_stop, "#FF7A1A") { act?.invoke(if (main2.tag == true) "stop" else "start") }
        val labels = LinearLayout(c).apply { orientation = LinearLayout.VERTICAL; addView(name); addView(song); setPadding(dp(c, 10), 0, dp(c, 4), 0); contentDescription = null; setOnClickListener { enter(c) } }
        // drugi wiersz: duży przycisk z napisem, wygodny w samochodzie, a obok wejście do programu i krzyżyk (w jednym wierszu nie mieściły się na wąskich telefonach)
        ad = text(15f, "#FFFFFF", true).apply {
            gravity = Gravity.CENTER; includeFontPadding = false; setPadding(dp(c, 14), 0, dp(c, 14), 0); setOnClickListener { later(); act?.invoke("dodge") }
            layoutParams = LinearLayout.LayoutParams(0, dp(c, 48), 1f).apply { marginStart = dp(c, 4) }
        }
        val line = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
            val wide = c.resources.displayMetrics.widthPixels; val rest = big + dp(c, 3 * 54 + 30)
            addView(labels, LinearLayout.LayoutParams((wide - rest).coerceIn(dp(c, 64), dp(c, 190)), LinearLayout.LayoutParams.WRAP_CONTENT))
            addView(key("\u2039", R.string.f_prev) { act?.invoke("prev") }.apply { textSize = 30f }); addView(main2); addView(key("\u203A", R.string.f_next) { act?.invoke("next") }.apply { textSize = 30f })
        }
        val second = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(0, dp(c, 6), 0, 0); addView(ad)
            addView(key("\u2302", R.string.f_open) { enter(c) }.apply { textSize = 24f }); addView(key("\u00D7", R.string.f_close) { hidden = true; remove() }.apply { textSize = 26f })
        }
        more = LinearLayout(c).apply { orientation = LinearLayout.VERTICAL; visibility = View.GONE; addView(line, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT)); addView(second, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)) }
        b.addView(disc, LinearLayout.LayoutParams(big, big)); b.addView(more)
        val type = if (Build.VERSION.SDK_INT >= 26) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY else @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE
        val lp = WindowManager.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT, type, WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL, PixelFormat.TRANSLUCENT)
        lp.gravity = Gravity.TOP or if (p.getBoolean("floatRight", false)) Gravity.RIGHT else Gravity.LEFT
        lp.y = (p.getFloat("floatY", .35f) * c.resources.displayMetrics.heightPixels).toInt(); lp.x = dp(c, 6)
        disc.setOnTouchListener(Drag(c, wm, b, lp))
        return try { wm.addView(b, lp); box = b; params = lp; side(lp.gravity and Gravity.RIGHT == Gravity.RIGHT); true } catch (e: Exception) { android.util.Log.w("RadioPaker", "float", e); false }
    }
    /** Przy prawej krawędzi kółko zostaje z prawej, a pasek rozwija się w lewo. */
    private fun side(right: Boolean) { val b = box ?: return; b.removeView(more); if (right) b.addView(more, 0) else b.addView(more) }
    private fun later() { main.removeCallbacks(fold); main.postDelayed(fold, FOLD_MS) }
    private fun expand(on: Boolean) { more.visibility = if (on) View.VISIBLE else View.GONE; if (on) later() else main.removeCallbacks(fold) }
    private fun enter(c: Context) { expand(false); try { c.startActivity(Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)) } catch (e: Exception) { /* program właśnie aktualizowany */ } }

    private class Drag(private val c: Context, private val wm: WindowManager, private val b: View, private val lp: WindowManager.LayoutParams) : View.OnTouchListener {
        private var x0 = 0f; private var y0 = 0f; private var px = 0; private var py = 0; private var moved = false
        private val slop = ViewConfiguration.get(c).scaledTouchSlop
        private fun place() { try { wm.updateViewLayout(b, lp) } catch (e: Exception) { /* okno już zniknęło */ } }
        override fun onTouch(v: View, e: MotionEvent): Boolean {
            val dm = c.resources.displayMetrics; val right = lp.gravity and Gravity.RIGHT == Gravity.RIGHT
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> { x0 = e.rawX; y0 = e.rawY; px = lp.x; py = lp.y; moved = false }
                MotionEvent.ACTION_MOVE -> {
                    val dx = e.rawX - x0; val dy = e.rawY - y0
                    if (!moved && abs(dx) < slop && abs(dy) < slop) return true
                    if (!moved) { moved = true; expand(false) }
                    lp.x = (px + if (right) -dx else dx).toInt().coerceIn(0, maxOf(0, dm.widthPixels - v.width)); lp.y = (py + dy).toInt().coerceIn(0, maxOf(0, dm.heightPixels - v.height)); place()
                }
                MotionEvent.ACTION_UP -> {
                    if (!moved) { v.performClick(); expand(more.visibility != View.VISIBLE); return true }
                    val toRight = e.rawX > dm.widthPixels / 2f
                    lp.gravity = Gravity.TOP or if (toRight) Gravity.RIGHT else Gravity.LEFT; lp.x = dp(c, 6); side(toRight); place()
                    prefs(c).edit().putBoolean("floatRight", toRight).putFloat("floatY", lp.y.toFloat() / dm.heightPixels).apply()
                }
            }
            return true
        }
    }

    private fun show(c: Context, s: JSONObject, on: Boolean) {
        val station = s.optString("name"); val title = s.optString("title")
        name.text = station; song.text = title; song.visibility = if (title.isEmpty()) View.GONE else View.VISIBLE
        main2.text = if (on) "\u25A0" else "\u25B6"; main2.tag = on; main2.contentDescription = c.getString(if (on) R.string.f_stop else R.string.f_play)
        val back = s.optString("back"); ad.visibility = if (s.optBoolean("dodge")) View.VISIBLE else View.INVISIBLE
        ad.text = when { back.isNotEmpty() -> c.getString(R.string.f_back, back); s.optBoolean("hunt") -> c.getString(R.string.f_hunt); s.optBoolean("none") -> c.getString(R.string.f_none); else -> c.getString(R.string.f_dodge) }
        ad.contentDescription = ad.text; ad.background = round(Color.parseColor(if (back.isNotEmpty()) "#FF7A1A" else "#22304B"), dp(c, 22).toFloat())
        val cover = s.optString("cover"); val key = station + "|" + cover.ifEmpty { s.optString("logo") }; if (key == picture) return; picture = key
        val u = if (cover.isNotEmpty()) LogoProvider.uri(c, title, cover) else LogoProvider.uri(c, station, s.optString("logo"))
        Thread {
            val b = try { c.contentResolver.openInputStream(u)?.use { BitmapFactory.decodeStream(it) } } catch (e: Exception) { null }
            main.post { if (b != null && box != null && picture == key) disc.setImageBitmap(b) }
        }.start()
    }
}
