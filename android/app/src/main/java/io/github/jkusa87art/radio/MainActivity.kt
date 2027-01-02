package io.github.jkusa87art.radio

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.webkit.JsResult
import android.webkit.WebChromeClient
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.KeyEvent
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import androidx.webkit.WebViewAssetLoader
import com.google.common.util.concurrent.ListenableFuture
import org.json.JSONObject
import java.util.Locale

/** Radio by Paker – interfejs to wspólny kod z folderu shared/ (WebView), dźwięk gra PlaybackService (ExoPlayer w tle). */
class MainActivity : Activity() {

    private lateinit var web: WebView
    private var chooser: android.webkit.ValueCallback<Array<Uri>>? = null

    private val sleepHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private var texts: Context? = null
    private var future: ListenableFuture<MediaController>? = null
    private var controller: MediaController? = null
    private val pending = ArrayList<(MediaController) -> Unit>()
    private var stationName = ""

    companion object {
        /** Test na emulatorze telefonu: zachowuj się jak telewizor. */
        @JvmField var likeTv = false
        private var goneAt = -60_000L
        private const val HOST = "appassets.androidplatform.net"
        private const val APP_URL = "https://$HOST/assets/index.html"
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val dark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        val bar = Color.parseColor(if (dark) "#141B2A" else "#FFFFFF")
        window.statusBarColor = bar
        window.navigationBarColor = bar
        @Suppress("DEPRECATION")
        if (!dark && Build.VERSION.SDK_INT >= 26) window.decorView.systemUiVisibility = android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR

        if (intent?.getBooleanExtra("alarm", false) == true) {
            if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true) }
            else @Suppress("DEPRECATION") window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
        }
        web = WebView(this)
        web.setBackgroundColor(Color.parseColor(if (dark) "#0B101B" else "#F6F7FA"))
        setContentView(PakerEdge.wrap(this, web))

        val loader = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        val s = web.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.mediaPlaybackRequiresUserGesture = false
        s.allowFileAccess = false
        s.allowContentAccess = false
        s.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
        s.userAgentString = s.userAgentString + " RadioByPaker"

        PlaybackService.onStep = { d -> runOnUiThread { web.evaluateJavascript("window.Radio&&Radio.key&&Radio.key('" + (if (d > 0) "next" else "prev") + "')", null) } }
        PlaybackService.onStation = { st, line -> runOnUiThread {
            stationName = try { JSONObject(st).optString("name") } catch (e: Exception) { "" }
            web.evaluateJavascript("window.Radio&&Radio.onStation&&Radio.onStation(${JSONObject.quote(st)},${JSONObject.quote(line)})", null)
        } }
        PlaybackService.onCover = { t, u -> js("window.Radio&&Radio.onCover&&Radio.onCover(${JSONObject.quote(t)},${JSONObject.quote(u)})") }
        PlaybackService.onDodge = { o -> js("window.Radio&&Radio.onDodge&&Radio.onDodge(${JSONObject.quote(o)})") }
        SavedSongs.onOutside = { js("window.Radio&&Radio.onSongs&&Radio.onSongs()") }
        Recorder.onChange = { o -> js("window.Radio&&Radio.onRec&&Radio.onRec(${JSONObject.quote(o.toString())})") }
        Caster.onEvent = { o -> js("window.Radio&&Radio.onCast&&Radio.onCast(${JSONObject.quote(o.toString())})") }
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? = loader.shouldInterceptRequest(request.url)
            /* Gdy systemowi zabraknie pamięci (np. w samochodzie, z mapą na wierzchu), zamyka proces strony. Bez tej obsługi Android zamykał wtedy cały program razem z grającą stacją. */
            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                android.util.Log.w("PakerRadio", "WebView renderer gone, crash=" + detail.didCrash())
                (view.parent as? android.view.ViewGroup)?.removeView(view)
                gone = true; if (shown) sleepHandler.post { revive() }
                return true
            }
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.toString() == APP_URL && request.isForMainFrame) return false
                if (!request.isForMainFrame && request.url.scheme == "https" && request.url.host == "pakersoft.com") return false // instrukcja w ramce
                if (request.isForMainFrame && request.hasGesture()) openExternal(request.url.toString())
                return true
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            // bez domyślnego szarego obrazka ze strzałką w pustym filmie
            override fun getDefaultVideoPoster(): android.graphics.Bitmap = android.graphics.Bitmap.createBitmap(1, 1, android.graphics.Bitmap.Config.ARGB_8888)
            /** Profil słuchawek wybrany z plików telefonu. */
            override fun onShowFileChooser(view: WebView, cb: android.webkit.ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                chooser?.onReceiveValue(null); chooser = cb
                @Suppress("DEPRECATION")
                return try { startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").addFlags(Intent.FLAG_ACTIVITY_NO_USER_ACTION), 9); true } catch (e: ActivityNotFoundException) { chooser = null; false }
            }
            override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult): Boolean {
                if (url != APP_URL) { result.cancel(); return true }
                AlertDialog.Builder(this@MainActivity).setMessage(message)
                    .setPositiveButton(android.R.string.ok) { _, _ -> result.confirm() }
                    .setNegativeButton(android.R.string.cancel) { _, _ -> result.cancel() }
                    .setOnCancelListener { result.cancel() }.show()
                return true
            }
        }
        web.addJavascriptInterface(Bridge(), "PakerAndroid")
        connect()
        web.loadUrl(APP_URL)
    }

    /* ---------- połączenie z usługą odtwarzania ---------- */
    private fun connect() {
        val token = SessionToken(this, ComponentName(this, PlaybackService::class.java))
        val f = MediaController.Builder(this, token).buildAsync()
        future = f
        f.addListener({
            try {
                val c = f.get()
                controller = c
                c.addListener(listener)
                val actions = pending.toList(); pending.clear(); actions.forEach { it(c) }
                emitState(c)
            } catch (e: Exception) { /* usługa niedostępna */ }
        }, ContextCompat.getMainExecutor(this))
    }

    private val listener = object : Player.Listener {
        override fun onEvents(player: Player, events: Player.Events) {
            if (events.containsAny(Player.EVENT_PLAYBACK_STATE_CHANGED, Player.EVENT_IS_PLAYING_CHANGED, Player.EVENT_PLAY_WHEN_READY_CHANGED)) emitState(player)
        }
        override fun onMediaMetadataChanged(md: MediaMetadata) {
            val t = md.title?.toString() ?: ""
            emitTitle(if (t == stationName) "" else t)
        }
        override fun onPlayerError(error: PlaybackException) { emit(if (PlaybackService.reconnecting) "reconnect" else "error") }
    }

    private fun emitState(p: Player) {
        val st = when {
            p.isPlaying -> "playing"
            PlaybackService.reconnecting && p.playWhenReady -> "reconnect"
            p.playbackState == Player.STATE_BUFFERING && p.playWhenReady -> "buffering"
            p.playbackState == Player.STATE_ENDED -> "ended"
            p.playbackState == Player.STATE_IDLE -> "idle"
            else -> "paused"
        }
        emit(st)
    }
    private fun js(code: String) = runOnUiThread { web.evaluateJavascript(code, null) }
    private fun emit(state: String) = js("window.Radio&&Radio.onPlayer(${JSONObject.quote(state)})")
    private fun emitTitle(t: String) = js("window.Radio&&Radio.onTitle(${JSONObject.quote(t)})")
    private fun withController(fn: (MediaController) -> Unit) {
        runOnUiThread { val c = controller; if (c != null) fn(c) else { if (pending.size >= 32) pending.removeAt(0); pending.add(fn) } }
    }

    private fun askNotifications() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED &&
            !getSharedPreferences("radio", Context.MODE_PRIVATE).getBoolean("askedNotif", false)) {
            getSharedPreferences("radio", Context.MODE_PRIVATE).edit().putBoolean("askedNotif", true).apply()
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 7)
        }
    }

    private fun openExternal(url: String) {
        if (!StreamPolicy.allowed(url, true)) return
        try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } catch (e: ActivityNotFoundException) { toast(tr(R.string.no_app)) }
    }

    /* Telewizor: wyjście z programu (Wstecz, przycisk domu, inna aplikacja, wyłączenie ekranu) wyłącza radio.
       Na telefonie i w samochodzie gra dalej w tle. Wygaszacz ekranu nie jest wyjściem. */
    private val isTv: Boolean by lazy {
        likeTv || (getSystemService(Context.UI_MODE_SERVICE) as android.app.UiModeManager).currentModeType == Configuration.UI_MODE_TYPE_TELEVISION ||
            packageManager.hasSystemFeature("android.software.leanback")
    }
    private var leaving = false
    override fun onUserLeaveHint() { super.onUserLeaveHint(); leaving = true }
    override fun onResume() {
        super.onResume(); leaving = false
        if (askedInfo) { askedInfo = false; floatOn() }
        else if (askedFloat) { askedFloat = false; val ok = FloatBar.allowed(this); if (!ok) FloatBar.want(this, false); js("window.Radio&&Radio.onFloat&&Radio.onFloat($ok,${Build.VERSION.SDK_INT >= 33})") }
    }
    override fun onStart() { super.onStart(); FloatBar.front(true); shown = true; if (gone) sleepHandler.post { revive() } }
    private var shown = false
    private var gone = false
    /** Okno od nowa: od razu, gdy je widać, a w tle dopiero po powrocie. Stacja gra cały czas w usłudze. */
    private fun revive() {
        if (!gone || isFinishing || isDestroyed) return
        gone = false; val now = android.os.SystemClock.elapsedRealtime(); val again = now - goneAt < 10_000; goneAt = now
        if (again) moveTaskToBack(true).also { gone = true } else recreate() // pada raz za razem: nie kręcimy się w kółko
    }
    private var askedFloat = false
    private var askedInfo = false // wraca z „Informacji o aplikacji”, gdzie odblokował zgodę
    private fun floatOn() {
        FloatBar.want(this, true)
        if (FloatBar.allowed(this)) return js("window.Radio&&Radio.onFloat&&Radio.onFloat(true)")
        askedFloat = true; if (!FloatBar.ask(this)) { askedFloat = false; FloatBar.want(this, false); js("window.Radio&&Radio.onFloat&&Radio.onFloat(false)"); toast(tr(R.string.no_app)) }
    }
    override fun onStop() {
        super.onStop(); shown = false
        FloatBar.front(false)
        val dark = !(getSystemService(Context.POWER_SERVICE) as android.os.PowerManager).isInteractive
        if (isTv && !listening && (leaving || isFinishing || dark)) silence()
    }
    /* ---------- wyszukiwanie głosowe: okno rozpoznawania mowy z telefonu lub telewizora, a bez niego sama usługa ---------- */
    private var listening = false
    private var voiceVolume = -1f
    private var ear: android.speech.SpeechRecognizer? = null
    private var voiceArgs = arrayOf("", "")
    private fun voiceIntent() = Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_WEB_SEARCH)
        .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, voiceArgs[0]).putExtra(android.speech.RecognizerIntent.EXTRA_PROMPT, voiceArgs[1])
        .putExtra(android.speech.RecognizerIntent.EXTRA_MAX_RESULTS, 5).putExtra(android.speech.RecognizerIntent.EXTRA_CALLING_PACKAGE, packageName)
    private fun voiceWindow() = voiceIntent().resolveActivity(packageManager) != null
    private fun emitVoice(state: String, texts: List<String> = emptyList()) = js("window.Radio&&Radio.onVoice&&Radio.onVoice('$state',${JSONObject.quote(org.json.JSONArray(texts).toString())})")
    /** Radio milknie na czas mówienia, żeby mikrofon słyszał człowieka, a nie głośnik. */
    private fun hush(on: Boolean) = withController { c -> if (on) { if (voiceVolume < 0) { voiceVolume = c.volume; c.volume = 0f } } else if (voiceVolume >= 0) { c.volume = voiceVolume; voiceVolume = -1f } }
    private fun voiceEnd(texts: List<String>?) {
        if (!listening) return
        listening = false; ear?.destroy(); ear = null; hush(false)
        emitVoice(if (texts == null) "off" else if (texts.isEmpty()) "none" else "text", texts.orEmpty())
    }
    private fun voiceStart() {
        if (listening) { voiceEnd(null); return }
        if (voiceWindow()) try {
            listening = true; hush(true)
            @Suppress("DEPRECATION") startActivityForResult(voiceIntent().addFlags(Intent.FLAG_ACTIVITY_NO_USER_ACTION), 8); return
        } catch (e: Exception) { listening = false; hush(false) }
        if (!android.speech.SpeechRecognizer.isRecognitionAvailable(this)) { emitVoice("missing"); return }
        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 8); return }
        listening = true; hush(true); emitVoice("listen")
        ear = android.speech.SpeechRecognizer.createSpeechRecognizer(this).apply {
            setRecognitionListener(object : android.speech.RecognitionListener {
                override fun onResults(b: Bundle) = voiceEnd(b.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION).orEmpty())
                override fun onError(error: Int) = voiceEnd(emptyList())
                override fun onReadyForSpeech(b: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(v: Float) {}
                override fun onBufferReceived(b: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onPartialResults(b: Bundle?) {}
                override fun onEvent(t: Int, b: Bundle?) {}
            })
            startListening(voiceIntent())
        }
    }
    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code == 9) { if (results.isNotEmpty() && results.all { it == PackageManager.PERMISSION_GRANTED }) record() else js("window.Radio&&Radio.onRec&&Radio.onRec('{\"on\":false,\"error\":1}')"); return }
        if (code == 8) { if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED) voiceStart() else emitVoice("off") }
    }
    @Deprecated("Deprecated in Java")
    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        @Suppress("DEPRECATION") super.onActivityResult(code, result, data)
        if (code == 9) { val u = data?.data.takeIf { result == RESULT_OK }; chooser?.onReceiveValue(if (u == null) null else arrayOf(u)); chooser = null }
        if (code == 8) voiceEnd(if (result == RESULT_OK) data?.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS).orEmpty() else null)
    }

    /** Zgoda na zapis jest potrzebna tylko do Androida 9; nowsze zapisują do folderu Muzyka bez niej. */
    private fun record() {
        // bez zgody na odczyt Android 9 i starsze nie dopuszczają też do zapisu
        val need = arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE)
        if (Build.VERSION.SDK_INT in 23..28 && need.any { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }) { requestPermissions(need, 9); return }
        withController { c ->
            val ahead = c.totalBufferedDuration
            val rate = try { c.currentTracks.groups.firstOrNull()?.getTrackFormat(0)?.bitrate ?: 0 } catch (e: Exception) { 0 }
            val name = stationName
            Thread { Recorder.start(applicationContext, name, ahead, rate / 1000) }.start()
        }
    }

    private fun silence() = withController { c -> c.stop(); c.clearMediaItems() }

    override fun onDestroy() {
        PlaybackService.onStep = null; PlaybackService.onDodge = null; PlaybackService.onStation = null; Caster.onEvent = null; PlaybackService.onCover = null; SavedSongs.onOutside = null; Recorder.onChange = null
        ear?.destroy(); ear = null; if (voiceVolume >= 0) { controller?.volume = voiceVolume; voiceVolume = -1f }
        pending.clear(); sleepHandler.removeCallbacksAndMessages(null)
        controller?.removeListener(listener)
        future?.let { MediaController.releaseFuture(it) }
        web.removeJavascriptInterface("PakerAndroid"); web.destroy()
        super.onDestroy()
    }

    /* Wstecz: najpierw zamyka okna w programie, potem chowa program – radio gra dalej, a na telewizorze się wyłącza. */
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_BACK || event.keyCode == KeyEvent.KEYCODE_ESCAPE) {
            if (event.action == KeyEvent.ACTION_UP) {
                web.evaluateJavascript("window.Radio&&Radio.key?Radio.key('back'):'none'") { r -> if (r == null || r == "\"none\"" || r == "null") { if (isTv) silence(); moveTaskToBack(true) } }
            }
            return true
        }
        // w czasie przesyłania przyciski głośności działają na głośnik lub telewizor
        if (Caster.target != null && (event.keyCode == KeyEvent.KEYCODE_VOLUME_UP || event.keyCode == KeyEvent.KEYCODE_VOLUME_DOWN)) { if (event.action == KeyEvent.ACTION_DOWN) Caster.nudge(if (event.keyCode == KeyEvent.KEYCODE_VOLUME_UP) 0.05f else -0.05f); return true }
        // przycisk szukania na pilocie albo klawiaturze
        if (event.keyCode == KeyEvent.KEYCODE_SEARCH) { if (event.action == KeyEvent.ACTION_UP) js("window.Radio&&Radio.voice&&Radio.voice()"); return true }
        if (event.action == KeyEvent.ACTION_UP) {
            val k = when (event.keyCode) {
                KeyEvent.KEYCODE_MEDIA_NEXT -> "next"
                KeyEvent.KEYCODE_MEDIA_PREVIOUS -> "prev"
                else -> null
            }
            if (k != null) { web.evaluateJavascript("window.Radio&&Radio.key&&Radio.key('$k')", null); return true }
        }
        if (event.keyCode == KeyEvent.KEYCODE_MEDIA_NEXT || event.keyCode == KeyEvent.KEYCODE_MEDIA_PREVIOUS) return true
        return super.dispatchKeyEvent(event)
    }

    private fun tr(id: Int): String = (texts ?: this).getString(id)
    private fun toast(msg: String) = runOnUiThread { Toast.makeText(this, msg, Toast.LENGTH_LONG).show() }

    /** Most JS → Android (window.PakerAndroid). */
    inner class Bridge {
        /** „Aktualizuj” przy nowej wersji: Menedżer aplikacji Paker instaluje sam; bez niego program otwiera plik z wydania. */
        @JavascriptInterface fun openManager(): Boolean {
            val p = "io.github.jkusa87art.pakermenedzer"; val i = packageManager.getLaunchIntentForPackage(p) ?: packageManager.getLeanbackLaunchIntentForPackage(p) ?: return false
            runOnUiThread { try { startActivity(i) } catch (e: android.content.ActivityNotFoundException) { } }; return true
        }
        @JavascriptInterface fun version(): String = try { packageManager.getPackageInfo(packageName, 0).versionName ?: "" } catch (e: Exception) { "" }
        @JavascriptInterface fun canVoice(): Boolean = try { voiceWindow() || android.speech.SpeechRecognizer.isRecognitionAvailable(this@MainActivity) } catch (e: Exception) { false }
        /** Rozpoznawanie mowy (drugie wywołanie je przerywa); wynik wraca do Radio.onVoice. */
        @JavascriptInterface fun voice(lang: String, prompt: String) { runOnUiThread { voiceArgs = arrayOf(lang, prompt); voiceStart() } }
        /* Przesyłanie na Chromecast i DLNA; odpowiedzi wracają do Radio.onCast. */
        @JavascriptInterface fun castScan() { Caster.scan(this@MainActivity) }
        @JavascriptInterface fun castPlay(id: String, url: String, name: String, logo: String, codec: String, json: String) {
            if (json.length <= 65536) PlaybackService.stationJson = json
            stationName = name; runOnUiThread { askNotifications(); Caster.play(this@MainActivity, id, url, name, logo, codec) }
        }
        @JavascriptInterface fun castStop() { runOnUiThread { Caster.stop(this@MainActivity) } }
        @JavascriptInterface fun castVolume(v: Float) { if (v.isFinite()) Caster.volume(v) }
        @JavascriptInterface fun castState(): String = Caster.state()
        @JavascriptInterface fun setLang(code: String) {
            val cfg = Configuration(resources.configuration); cfg.setLocale(Locale.forLanguageTag(code)); texts = createConfigurationContext(cfg)
        }
        @JavascriptInterface fun setHttpAllowed(allow: Boolean) {
            getSharedPreferences("radio", Context.MODE_PRIVATE).edit().putBoolean("allowHttp", allow).apply()
        }
        /** Większy zapas dźwięku na słaby zasięg, w milisekundach; działa od następnego włączenia stacji. */
        @JavascriptInterface fun setReserve(ms: Int) { getSharedPreferences("radio", Context.MODE_PRIVATE).edit().putInt("reserve", ms.coerceIn(0, 60_000)).apply() }
        @JavascriptInterface fun play(url: String, name: String, logo: String, json: String) {
            if (!StreamPolicy.allowed(url, getSharedPreferences("radio", Context.MODE_PRIVATE).getBoolean("allowHttp", false)) || json.length > 65536) { emit("error"); return }
            PlaybackService.stationJson = json
            stationName = name
            getSharedPreferences("w", 0).edit().putString("n", name).apply()
            RadioWidget.refresh(this@MainActivity)
            runOnUiThread { askNotifications() }
            withController { c ->
                val md = MediaMetadata.Builder().setTitle(name).setArtist(name).setStation(name)
                md.setArtworkUri(LogoProvider.uri(this@MainActivity, name, logo))
                val b = MediaItem.Builder().setUri(url).setMediaId(url).setMediaMetadata(md.build())
                if (Regex("\\.m3u8?(\\?|$)", RegexOption.IGNORE_CASE).containsMatchIn(url) && !Regex("\\.m3u(\\?|$)", RegexOption.IGNORE_CASE).containsMatchIn(url)) b.setMimeType(MimeTypes.APPLICATION_M3U8)
                c.setMediaItem(b.build())
                c.prepare()
                c.play()
            }
        }
        /** Ulubione, ich foldery i ostatnie stacje dla Android Auto i sterowania z kierownicy (k = "favs", "dirs" lub "recent"). */
        @JavascriptInterface fun lists(k: String, json: String) {
            if ((k == "favs" || k == "dirs" || k == "recent" || k == "line") && json.length <= 1024 * 1024) PlaybackService.saveList(this@MainActivity, k, json)
        }
        /** Pasek radia nad mapą i innymi aplikacjami; na telewizorze go nie ma. */
        @JavascriptInterface fun floatState(): String = if (isTv) "" else if (FloatBar.wanted(this@MainActivity) && FloatBar.allowed(this@MainActivity)) "on" else "off"
        @JavascriptInterface fun floatAllowed(): Boolean = FloatBar.allowed(this@MainActivity)
        @JavascriptInterface fun setFloat(on: Boolean) { runOnUiThread {
            if (on && !FloatBar.allowed(this@MainActivity)) floatOn() else FloatBar.want(this@MainActivity, on)
        } }
        /** Nowsze Androidy blokują tę zgodę programom spoza sklepu; odblokowuje się ją w „Informacjach o aplikacji”. */
        @JavascriptInterface fun floatUnlock() { runOnUiThread { askedInfo = true; if (!FloatBar.info(this@MainActivity)) { askedInfo = false; toast(tr(R.string.no_app)) } } }
        /* Statystyki słuchania; zostają na tym urządzeniu. */
        @JavascriptInterface fun stats(): String = Stats.json(this@MainActivity)
        @JavascriptInterface fun statsOn(): Boolean = Stats.on(this@MainActivity)
        @JavascriptInterface fun statsSet(on: Boolean) { Stats.set(this@MainActivity, on) }
        @JavascriptInterface fun statsClear() { Stats.clear(this@MainActivity) }
        /** Prosi system o dodanie dużego widżetu; false, gdy ekran główny tego nie umie. */
        @JavascriptInterface fun widgetAdd(): Boolean = RadioWidget.pin(this@MainActivity)
        /** „Ucieknij od reklam” albo powrót; odpowiedź wraca do Radio.onDodge. */
        @JavascriptInterface fun dodge() { PlaybackService.dodge() }
        @JavascriptInterface fun dodgeOff() { PlaybackService.dodgeOff() }
        @JavascriptInterface fun dodgeState(): String = PlaybackService.dodgeState
        /** Zapamiętane utwory: jedna lista dla programu, powiadomienia i Android Auto. */
        @JavascriptInterface fun songs(): String = SavedSongs.json(this@MainActivity)
        @JavascriptInterface fun saveSongs(json: String) { if (json.length <= 1024 * 1024) SavedSongs.save(this@MainActivity, json) }
        /** Telepilot: sterowanie radiem z drugiego telefonu; pilotState() → {on, used, urls}. */
        @JavascriptInterface fun pilot(on: Boolean) { Telepilot.want(this@MainActivity, on) }
        @JavascriptInterface fun pilotNew() { Telepilot.newKey(this@MainActivity) }
        @JavascriptInterface fun pilotState(): String = Telepilot.state(this@MainActivity).toString()
        /** Kraj wybrany w programie – z niego samochód bierze popularne stacje. */
        @JavascriptInterface fun country(cc: String) { PlaybackService.saveCountry(this@MainActivity, cc) }
        /** Okładki płyt przy utworach (tytuł jest wysyłany do bazy MusicBrainz). */
        @JavascriptInterface fun setCovers(on: Boolean) { getSharedPreferences("radio", Context.MODE_PRIVATE).edit().putBoolean("covers", on).apply() }
        /** Region wybrany w programie (JSON z core.js albo pusty): jego stacje są pierwsze także w samochodzie. */
        @JavascriptInterface fun region(json: String) { if (json.length <= 8192) PlaybackService.saveRegion(this@MainActivity, json) }
        /** Stacje włączone w samochodzie od ostatniego razu (od najstarszej); program dopisuje je do ostatnio słuchanych. */
        @JavascriptInterface fun carPlayed(): String {
            val w = getSharedPreferences("w", 0); val s = w.getString("car", null) ?: return "[]"
            w.edit().remove("car").apply(); return s
        }
        @JavascriptInterface fun stop() { silence() }
        /* Nagrywanie stacji; zmiany wracają do Radio.onRec. */
        @JavascriptInterface fun recStart() { runOnUiThread { record() } }
        @JavascriptInterface fun recStop() { Recorder.stop() }
        @JavascriptInterface fun recState(): String = Recorder.state().toString()
        @JavascriptInterface fun recPlay() {
            val u = Recorder.recording() ?: return
            runOnUiThread { try { startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(u, "audio/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)) } catch (e: Exception) { toast(tr(R.string.no_app)) } }
        }
        @JavascriptInterface fun setVolume(v: Float) { withController { c -> if (v.isFinite()) c.volume = v.coerceIn(0f, 1f) } }
        /** Stan po ponownym otwarciu programu: {station, playing, title} */
        @JavascriptInterface fun current(): String {
            val o = JSONObject()
            try { if (PlaybackService.stationJson.isNotBlank()) o.put("station", JSONObject(PlaybackService.stationJson)) } catch (e: Exception) { /* brak */ }
            val c = controller
            if (c != null) {
                o.put("playing", c.isPlaying || (c.playWhenReady && c.mediaItemCount > 0))
                val t = c.mediaMetadata.title?.toString() ?: ""
                o.put("title", if (t == stationName) "" else t)
                if (t.isNotEmpty() && PlaybackService.cover.first == t) o.put("cover", PlaybackService.cover.second)
            }
            return o.toString()
        }
        /** Timer snu liczony po stronie Androida, żeby działał także przy wygaszonym ekranie. */
        @JavascriptInterface fun sleepTimer(ms: Long) { PlaybackService.sleepTimer(ms) }
        /** Budzik: systemowy alarm (AlarmManager) uruchamia program o wskazanej porze, nawet gdy telefon śpi. 0 = anuluj. */
        @JavascriptInterface fun alarm(atMs: Long) {
            try {
                val am = getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager
                val i = Intent(this@MainActivity, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("alarm", true)
                val pi = android.app.PendingIntent.getActivity(this@MainActivity, 42, i, android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT)
                if (atMs <= 0) am.cancel(pi) else am.setAlarmClock(android.app.AlarmManager.AlarmClockInfo(atMs, pi), pi)
            } catch (e: Exception) { /* brak uprawnień – budzik zadziała tylko przy otwartym programie */ }
        }
        /** Dźwięk: {all: {g: [10 pasm], night, level}, st: {id stacji: to samo}}. Ustawia go usługa, więc działa też w Android Auto. */
        @JavascriptInterface fun sounds(json: String) { if (json.length <= 262144) PlaybackService.sounds(this@MainActivity, json) }
        @JavascriptInterface fun openUrl(url: String) { runOnUiThread { openExternal(url) } }
        @JavascriptInterface fun copy(text: String) {
            runOnUiThread { (getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Radio by Paker", text)) }
        }
    }
}
