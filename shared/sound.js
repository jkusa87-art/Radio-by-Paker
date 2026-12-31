/* Radio by Paker — dźwięk: korektor 10 pasm, równa głośność stacji i tryb nocny (komputer; na Androidzie to samo robi SoundFx.kt),
   oraz czytanie profili słuchawek. Wzory korektora i profili są takie same jak w Muzyce by Paker. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.PakerSound = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const F = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000], Q = 1.4, FS = 48000;
  const TYPE = i => (i === 0 ? 'lowshelf' : i === 9 ? 'highshelf' : 'peaking');

  /* ---------- wykres filtra w dB, te same wzory co w przeglądarce ---------- */
  function response(type, f0, gain, q, f) {
    const A = Math.pow(10, gain / 40), w = 2 * Math.PI * Math.min(f0, FS * 0.49) / FS, c = Math.cos(w), s = Math.sin(w); let b, a;
    if (type === 'peaking') { const al = s / (2 * q); b = [1 + al * A, -2 * c, 1 - al * A]; a = [1 + al / A, -2 * c, 1 - al / A]; } else {
      const k = 2 * Math.sqrt(A) * (s / 2) * Math.SQRT2, d = type === 'lowshelf' ? 1 : -1;
      b = [A * (A + 1 - d * (A - 1) * c + k), d * 2 * A * (A - 1 - d * (A + 1) * c), A * (A + 1 - d * (A - 1) * c - k)];
      a = [A + 1 + d * (A - 1) * c + k, d * -2 * (A - 1 + d * (A + 1) * c), A + 1 + d * (A - 1) * c - k];
    }
    const z = 2 * Math.PI * f / FS, m = v => { const re = v[0] + v[1] * Math.cos(z) + v[2] * Math.cos(2 * z), im = v[1] * Math.sin(z) + v[2] * Math.sin(2 * z); return re * re + im * im; };
    return 10 * Math.log10(m(b) / m(a));
  }
  const curve = gains => F.map(f => gains.reduce((n, g, i) => n + (g ? response(TYPE(i), F[i], g, Q, f) : 0), 0));

  /* Profil słuchawek (AutoEq, Equalizer APO, GraphicEQ) przeliczony na nasze 10 pasm. null = to nie jest taki plik. */
  function readProfile(text) {
    const want = new Array(10).fill(0), num = s => parseFloat(String(s).replace(',', '.')); let any = false;
    for (const l of String(text).slice(0, 200000).split(/\r?\n/)) {
      const g = /^\s*GraphicEQ:\s*(.+)$/i.exec(l);
      if (g) {
        const p = g[1].split(';').map(x => x.trim().split(/\s+/).map(num)).filter(x => x.length === 2 && x[0] > 0 && Number.isFinite(x[1])).sort((a, b) => a[0] - b[0]); if (!p.length) continue; any = true;
        F.forEach((f, i) => { let k = p.findIndex(x => x[0] >= f); if (k < 0) k = p.length - 1; const b = p[k], a = p[Math.max(0, k - 1)]; want[i] += a === b || b[0] <= f ? b[1] : a[1] + (b[1] - a[1]) * Math.log(f / a[0]) / Math.log(b[0] / a[0]); });
        continue;
      }
      const m = /^\s*Filter\s*\d*:\s*ON\s+(PK|PEQ|LSC?|HSC?)\b.*?\bFc\s+([\d.,]+)\s*Hz\s+Gain\s+([+-]?[\d.,]+)\s*dB(?:\s+Q\s+([\d.,]+))?/i.exec(l); if (!m) continue;
      const f0 = num(m[2]), v = num(m[3]), q = m[4] ? num(m[4]) : 1; if (!(f0 > 0 && f0 < 24000 && Math.abs(v) <= 40 && q > 0)) continue; any = true;
      const t = /^P/i.test(m[1]) ? 'peaking' : /^L/i.test(m[1]) ? 'lowshelf' : 'highshelf'; F.forEach((f, i) => { want[i] += response(t, f0, v, q, f); });
    }
    if (!any) return null;
    // sąsiednie pasma na siebie zachodzą, więc suwaki dochodzą do celu małymi krokami
    const g = want.slice(); for (let n = 0; n < 40; n++) { const c = curve(g); for (let i = 0; i < 10; i++) { const m = Math.abs(want[i]) + 3; g[i] = Math.max(-12, -m, Math.min(12, m, g[i] + (want[i] - c[i]) * 0.6)); }; }
    return g.map(x => Math.round(x * 2) / 2 + 0);
  }

  /* ---------- równa głośność: powoli sprowadza każdą stację do tego samego poziomu, nie ściskając muzyki ---------- */
  const GOAL = -18, SPAN = 10, GATE = -50;
  /* step(moc, sekundy) → wzmocnienie w dB; cisza między utworami niczego nie zmienia, a nowa stacja ustala się szybciej */
  function leveler() {
    let mean = 0, age = 0;
    return { fresh() { mean = 0; age = 0; }, step(p, dt) {
      if (10 * Math.log10(p + 1e-12) > GATE) { age += dt; const k = 1 - Math.exp(-dt / Math.min(4, Math.max(0.3, age))); mean = mean ? mean + (p - mean) * k : p; }
      return mean ? Math.max(-SPAN, Math.min(SPAN, GOAL - 10 * Math.log10(mean))) : 0;
    } };
  }

  /* ---------- tor dźwięku ---------- */
  const db = (x) => Math.pow(10, x / 20);
  class Chain {
    constructor(ctx) {
      const c = this.ctx = ctx || new AudioContext(), G = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
      this.pre = G(1); let n = this.pre; this.src = new Map();
      this.bands = F.map((f, i) => { const b = c.createBiquadFilter(); b.type = TYPE(i); b.frequency.value = f; b.Q.value = Q; n.connect(b); n = b; return b; });
      this.ear = c.createAnalyser(); this.ear.fftSize = 8192; this.buf = new Float32Array(8192); n.connect(this.ear);
      this.lift = G(1); n.connect(this.lift);
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -32; comp.knee.value = 18; comp.ratio.value = 5; comp.attack.value = 0.006; comp.release.value = 0.22;
      this.day = G(1); this.dusk = G(0); this.top = c.createWaveShaper(); this.lift.connect(this.day).connect(this.top); this.lift.connect(comp).connect(this.dusk).connect(this.top); this.top.connect(c.destination);
      this.soft = Float32Array.from({ length: 4097 }, (_, i) => { const v = (i - 2048) / 2048, x = Math.abs(v); return x <= 0.8 ? v : Math.sign(v) * (0.8 + 0.2 * (1 - Math.exp(-(x - 0.8) / 0.2))); });
      this.lev = leveler(); this.timer = 0; this.at = 0;
    }
    to(p, v, sec) { const t = this.ctx.currentTime; p.cancelScheduledValues(t); p.setTargetAtTime(v, t, sec || 0.03); }
    /* s: { g: [10 pasm w dB], night, level } */
    set(s) {
      this.bands.forEach((b, i) => { this.to(b.gain, s.g[i]); }); this.to(this.pre.gain, db(-Math.max(0, ...s.g)));
      this.to(this.day.gain, s.night ? 0 : 1); this.to(this.dusk.gain, s.night ? 0.8 : 0); this.top.curve = s.night || s.level ? this.soft : null;
      if (s.level && !this.timer) { this.lev.fresh(); this.at = this.ctx.currentTime; this.timer = setInterval(() => this.tick(), 100); }
      if (!s.level && this.timer) { clearInterval(this.timer); this.timer = 0; this.to(this.lift.gain, 1, 0.3); }
    }
    tick() {
      const t = this.ctx.currentTime, dt = t - this.at; if (dt < 0.05) return; this.at = t;
      this.ear.getFloatTimeDomainData(this.buf); let p = 0; for (const x of this.buf) p += x * x; this.to(this.lift.gain, db(this.lev.step(p / this.buf.length, Math.min(dt, 1))), 0.4);
    }
    add(el) { if (this.src.has(el)) return; const s = this.ctx.createMediaElementSource(el); s.connect(this.pre); this.src.set(el, s); }
    drop(el) { const s = this.src.get(el); if (s) { s.disconnect(); this.src.delete(el); } }
  }
  return { F, response, curve, readProfile, leveler, Chain };
});
