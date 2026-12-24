package io.github.jkusa87art.radio

import android.content.pm.ActivityInfo
import android.webkit.WebView
import android.view.ViewGroup
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Test
import org.junit.Assert.assertTrue
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Real Activity + Android WebView; isolated emulator offline, no live stream or physical phone. */
@RunWith(AndroidJUnit4::class)
class BannerLayoutTest {
    private fun js(scenario: ActivityScenario<MainActivity>, script: String): String {
        val latch = CountDownLatch(1)
        var result = ""
        scenario.onActivity { activity ->
            val root = activity.findViewById<ViewGroup>(android.R.id.content)
            val web = findWeb(root)
            web.evaluateJavascript(script) { result = it; latch.countDown() }
        }
        assertTrue("JS callback timeout", latch.await(10, TimeUnit.SECONDS))
        return result
    }
    private fun expect(scenario: ActivityScenario<MainActivity>, script: String, description: String) {
        repeat(60) {
            if (js(scenario, script) == "true") return
            Thread.sleep(250)
        }
        val state = js(scenario, "JSON.stringify({w:innerWidth,h:innerHeight,ad:document.querySelector('#paker-ad')?.getBoundingClientRect().toJSON(),player:document.querySelector('#player')?.getBoundingClientRect().toJSON(),grid:document.querySelector('#grid')?.getBoundingClientRect().toJSON()})")
        throw AssertionError("$description: $state")
    }
    @Test fun bannerSurvivesRotationAndOffline() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            expect(scenario,"Boolean(document.querySelector('#paker-ad'))","Banner created")
            expect(scenario,"(()=>{const s=document.querySelector('#splash'); if(!s||s.hidden)return true; const b=s.querySelector('.lb.sel'); if(b){b.click();} return Boolean(s.hidden);})()","Welcome completed")
            for (landscape in listOf(false,true,false)) {
                scenario.onActivity { it.requestedOrientation = if (landscape) ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE else ActivityInfo.SCREEN_ORIENTATION_PORTRAIT }
                expect(scenario,if(landscape) "innerWidth>innerHeight" else "innerHeight>innerWidth","Orientation changed")
                expect(scenario,"""(()=>{const a=document.querySelector('#paker-ad'),p=document.querySelector('#player'),g=document.querySelector('#grid'); if(!a||!p||!g||a.hidden||getComputedStyle(a).display==='none')return false; const ar=a.getBoundingClientRect(),pr=p.getBoundingClientRect(),gr=g.getBoundingClientRect();return Math.abs(ar.height-(innerHeight<=420&&innerWidth>=560?32:48))<1 && ar.bottom<=innerHeight+1 && pr.height>0 && pr.bottom<=ar.top+1 && gr.bottom<=pr.top+1 && a.href.includes('?app=')&&!a.href.endsWith('app=radio');})()""","Visible banner and no overlap")
            }
        }
    }

    /** Strona jest w dodatkowej warstwie, która rysuje tło pod wycięciem aparatu. */
    private fun findWeb(v: android.view.View): WebView {
        if (v is WebView) return v
        for (i in 0 until (v as android.view.ViewGroup).childCount) { val c = v.getChildAt(i); if (c is WebView) return c; if (c is android.view.ViewGroup) return findWeb(c) }
        error("Brak WebView")
    }
}
