// Secret layer: the right date in the top-right field builds a heart of "I love you" in many languages
// over her face (outline first, then it fills). The cursor burns a soft window through it, so her face shows
// underneath; the window heals shut when the cursor rests (after the scratch mask on Mihir's portfolio).
(() => {
  "use strict";
  // SHA-256 of the canonical date (YYYY-MM-DD). This only hides the key from casual readers; it is not security.
  const KEY_HASH = "9d2db884ba2ff4cae31613b3d6d4af25aa5686031f71feaa07b2a0250c466cd6";
  const WORDS = ["I love you", "Te amo", "Je t'aime", "Ich liebe dich", "Ti amo", "Eu te amo", "Σ' αγαπώ", "사랑해",
    "愛してる", "我爱你", "Я тебя люблю", "Я тебе кохаю", "Kocham cię", "Ik hou van jou", "Jag älskar dig",
    "Seni seviyorum", "Aku cinta kamu", "Anh yêu em", "ฉันรักเธอ", "मैं तुमसे प्यार करता हूँ", "હું તને પ્રેમ કરું છું",
    "ਮੈਂ ਤੈਨੂੰ ਪਿਆਰ ਕਰਦਾ ਹਾਂ", "Ke a go rata", "Ek is lief vir jou"];
  const RED = "#ff3d3d";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const STILL = /[?&]still\b/.test(location.search);

  // ---------- key ----------
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  function canonical(raw) {
    const s = raw.toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/[,.]/g, " ").trim();
    const p = (y, m, d) => (y >= 1000 && m >= 1 && m <= 12 && d >= 1 && d <= 31)
      ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;
    let m;
    if ((m = s.match(/^(\d{4})[-/ ](\d{1,2})[-/ ](\d{1,2})$/))) return p(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})[-/ ](\d{1,2})[-/ ](\d{4})$/))) return p(+m[3], +m[2], +m[1]);   // day/month/year
    const mon = (w) => { const i = MONTHS.indexOf(w.slice(0, 3)); return i < 0 ? 0 : i + 1; };
    if ((m = s.match(/^(\d{1,2})\s*(?:of\s+)?([a-z]+)\s+(\d{4})$/))) return p(+m[3], mon(m[2]), +m[1]);
    if ((m = s.match(/^([a-z]+)\s+(\d{1,2})\s+(\d{4})$/))) return p(+m[3], mon(m[1]), +m[2]);
    return null;
  }
  async function sha256(str) {
    const bytes = new TextEncoder().encode(str);
    if (crypto.subtle) return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
    return sha256js(bytes);   // plain http on a LAN address has no crypto.subtle
  }
  function sha256js(msg) {
    const K = [], H = [], isP = (n) => { for (let f = 2; f * f <= n; f++) if (n % f === 0) return false; return true; };
    for (let n = 2, i = 0; i < 64; n++) if (isP(n)) { if (i < 8) H[i] = (Math.pow(n, 1 / 2) * 2 ** 32) | 0; K[i++] = (Math.pow(n, 1 / 3) * 2 ** 32) | 0; }
    const l = msg.length, words = new Uint32Array(((l + 9 + 63) >> 6) << 4);
    for (let i = 0; i < l; i++) words[i >> 2] |= msg[i] << (24 - (i % 4) * 8);
    words[l >> 2] |= 0x80 << (24 - (l % 4) * 8); words[words.length - 1] = l * 8;
    const r = (x, n) => (x >>> n) | (x << (32 - n)), w = new Uint32Array(64);
    for (let j = 0; j < words.length; j += 16) {
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        w[i] = i < 16 ? words[j + i] : (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10)) + w[i - 7] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 16];
        const t1 = h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i];
        const t2 = (r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c));
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
    }
    return H.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
  }

  const box = document.getElementById("key"), input = document.getElementById("keyIn"), lockBtn = document.getElementById("lock");
  let busy = false;
  async function tryKey() {
    if (busy) return; busy = true;
    const c = canonical(input.value);
    const ok = c && (await sha256(c)) === KEY_HASH;
    busy = false;
    if (!ok) { box.classList.remove("bad"); void box.offsetWidth; box.classList.add("bad"); return; }
    box.classList.add("ok"); input.blur();
    try { sessionStorage.setItem("her-unlocked", "1"); } catch (e) {}
    setTimeout(() => { box.classList.add("gone"); lockBtn.style.display = "block"; }, 650);
    unlock();
  }
  input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") tryKey(); });
  input.addEventListener("input", () => { box.classList.remove("bad"); if (/\d{4}\s*$/.test(input.value)) tryKey(); });
  lockBtn.addEventListener("click", () => {
    try { sessionStorage.removeItem("her-unlocked"); } catch (e) {}
    lockBtn.style.display = "none"; input.value = ""; box.classList.remove("ok", "gone"); lockT = now();
  });

  // ---------- heart of words ----------
  const cv = document.getElementById("love"), ctx = cv.getContext("2d");
  const layer = document.createElement("canvas"), lctx = layer.getContext("2d");   // words + dark backdrop
  const mask = document.createElement("canvas"), mctx = mask.getContext("2d");     // where the window is cut
  let W = 0, H = 0, dpr = 1, items = [], heartPath = null, unlockT = -1, lockT = -1, layerDone = false;
  const now = () => performance.now() / 1000;

  function layout() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = cv.width = layer.width = Math.floor(innerWidth * dpr); H = cv.height = layer.height = Math.floor(innerHeight * dpr);
    mask.width = Math.ceil(W / 2); mask.height = Math.ceil(H / 2);
    const L = window.__portrait && window.__portrait.layout ? window.__portrait.layout() : { x: innerWidth / 2, y: innerHeight / 2, h: innerHeight };
    const S = Math.min(L.h * 0.40, innerWidth * 0.45) * dpr;               // heart half-width in px
    const cx = L.x * dpr, cy = L.y * dpr + S * 0.18;
    const toPx = (x, y) => [cx + x * S, cy - y * S];
    const base = Math.max(9 * dpr, S * 0.062);
    const rnd = mulberry(0x4c0e);
    items = [];
    const hp = (t, k) => { const hx = 16 * Math.pow(Math.sin(t), 3) / 17, hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17;
      return toPx(hx * k, (hy + 0.15) * k); };
    const pathAt = (k) => { const P = new Path2D(); for (let i = 0; i <= 96; i++) { const t = (i / 96) * 2 * Math.PI, [x, y] = hp(t, k); i ? P.lineTo(x, y) : P.moveTo(x, y); } P.closePath(); return P; };
    // outline: walk both halves from the top cleft down to the tip, like the reel
    heartPath = pathAt(1.08);
    // sample the curve evenly by arc length, so the words don't bunch at the cleft and the tip
    const SHORT = ["Te amo", "Ti amo", "사랑해", "我爱你", "愛してる", "I love you", "Je t'aime", "Σ' αγαπώ", "ฉันรักเธอ", "Eu te amo"];
    const pts = []; let len = 0, prev = hp(0, 1);
    for (let i = 1; i <= 400; i++) { const q = hp((i / 400) * Math.PI, 1); len += Math.hypot(q[0] - prev[0], q[1] - prev[1]); pts.push([len, i / 400]); prev = q; }
    const N = Math.max(8, Math.round(len / (base * 1.9)));
    for (let i = 0; i <= N; i++) {
      const target = (i / N) * len; let u = 1; for (const [l, uu] of pts) if (l >= target) { u = uu; break; }
      for (const side of [1, -1]) {
        if (side === -1 && (i === 0 || i === N)) continue;
        const [px, py] = hp(u * Math.PI * side, 1);
        items.push({ x: px, y: py, size: base * (1.0 + rnd() * 0.25), w: SHORT[(rnd() * SHORT.length) | 0], at: 0.05 + (i / N) * 0.8 + rnd() * 0.05 });
      }
    }
    const inner = pathAt(0.74);
    // fill: rows packed with words wherever they sit inside the (slightly shrunk) heart
    lctx.textBaseline = "middle"; lctx.textAlign = "center";
    const rowH = base * 1.75;
    for (let y = cy - S * 1.05; y < cy + S * 1.1; y += rowH) {
      let x = cx - S * 1.2 + rnd() * base * 2;
      while (x < cx + S * 1.2) {
        const size = base * (0.75 + rnd() * 0.5), w = WORDS[(rnd() * WORDS.length) | 0];
        lctx.font = font(size); const tw = lctx.measureText(w).width;
        if (lctx.isPointInPath(inner, x, y) && lctx.isPointInPath(inner, x + tw, y)) {
          items.push({ x: x + tw / 2, y, size, w, at: 0.85 + rnd() * 0.7 });
          x += tw + base * 0.9;
        } else x += base * 0.8;
      }
    }
    layerDone = false;
  }
  const font = (s) => `600 ${s.toFixed(1)}px "Segoe UI", system-ui, -apple-system, "Noto Sans", sans-serif`;
  function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  function drawLayer(p) {   // p: seconds since unlock (Infinity = finished)
    lctx.clearRect(0, 0, W, H);
    // dark backdrop in the heart, so her face goes quiet behind the words
    const bd = Math.min(1, Math.max(0, (p - 0.5) / 0.8));
    if (bd > 0) { lctx.save(); lctx.filter = `blur(${(5 * dpr) | 0}px)`; lctx.fillStyle = `rgba(0,0,0,${0.93 * bd})`; lctx.fill(heartPath); lctx.restore(); }
    lctx.textBaseline = "middle"; lctx.textAlign = "center";
    lctx.shadowColor = "rgba(255,40,40,.55)"; lctx.shadowBlur = 6 * dpr;
    for (const it of items) {
      const k = Math.min(1, Math.max(0, (p - it.at) / 0.35));
      if (k <= 0) continue;
      const e = 1 - Math.pow(1 - k, 3);
      lctx.globalAlpha = e;
      lctx.font = font(it.size * (reduced ? 1 : 1.35 - 0.35 * e));
      lctx.fillStyle = RED;
      lctx.fillText(it.w, it.x, it.y - (reduced ? 0 : (1 - e) * 10 * dpr));
    }
    lctx.globalAlpha = 1; lctx.shadowBlur = 0;
  }

  // ---------- cursor window ----------
  let mouse = null, pos = null, lastMove = -1e9, open = 0;
  addEventListener("pointermove", (e) => { mouse = [e.clientX * dpr, e.clientY * dpr]; lastMove = now(); });
  addEventListener("pointerdown", (e) => { mouse = [e.clientX * dpr, e.clientY * dpr]; lastMove = now(); });
  addEventListener("pointerleave", () => { mouse = null; });
  const R = () => Math.max(70, Math.min(110, innerHeight * 0.11)) * dpr;   // ~140-220 px across, feathered
  function stamp(x, y) {
    const r = R() / 2, sx = x / 2, sy = y / 2;
    const g = mctx.createRadialGradient(sx, sy, 0, sx, sy, r);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.45, "rgba(255,255,255,.95)"); g.addColorStop(1, "rgba(255,255,255,0)");
    mctx.globalCompositeOperation = "lighten"; mctx.fillStyle = g;
    mctx.beginPath(); mctx.arc(sx, sy, r, 0, 7); mctx.fill();
  }

  function unlock() { if (unlockT < 0 || lockT >= 0) { unlockT = STILL ? now() - 99 : now(); lockT = -1; layout(); } }

  let last = now();
  function frame() {
    const t = now(), dt = Math.min(0.05, t - last); last = t;
    ctx.clearRect(0, 0, W, H);
    if (unlockT >= 0) {
      let fade = 1;
      if (lockT >= 0) { fade = 1 - (t - lockT) / 0.5; if (fade <= 0) { unlockT = -1; lockT = -1; mctx.clearRect(0, 0, mask.width, mask.height); requestAnimationFrame(frame); return; } }
      const p = (t - unlockT) * (reduced ? 2.5 : 1);
      if (!layerDone) { drawLayer(p); if (p > 2.5) layerDone = true; }
      // the window: eased follow, stamped along the path; heals shut ~0.35 s after the cursor rests
      if (mouse && t - lastMove < 0.35) {
        const tgt = mouse;
        if (!pos) pos = [tgt[0], tgt[1]];
        const nx = pos[0] + (tgt[0] - pos[0]) * 0.32, ny = pos[1] + (tgt[1] - pos[1]) * 0.32;
        const d = Math.hypot(nx - pos[0], ny - pos[1]), n = Math.max(1, Math.ceil(d / (R() * 0.15)));
        for (let i = 1; i <= n; i++) stamp(pos[0] + (nx - pos[0]) * i / n, pos[1] + (ny - pos[1]) * i / n);
        pos = [nx, ny];
      } else {
        pos = null;
        mctx.globalCompositeOperation = "destination-out";
        mctx.fillStyle = `rgba(0,0,0,${Math.min(1, dt * 2.6)})`; mctx.fillRect(0, 0, mask.width, mask.height);
      }
      ctx.globalAlpha = fade; ctx.drawImage(layer, 0, 0);
      ctx.globalCompositeOperation = "destination-out"; ctx.drawImage(mask, 0, 0, W, H);
      ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
    }
    requestAnimationFrame(frame);
  }
  addEventListener("resize", () => { if (unlockT >= 0) layout(); });
  window.__secret = { canonical, sha256, sha256js, unlock, try: (v) => { input.value = v; return tryKey(); }, reveal: (x, y) => { mouse = [x * dpr, y * dpr]; lastMove = now(); } };

  let restored = false; try { restored = sessionStorage.getItem("her-unlocked") === "1"; } catch (e) {}
  // wait for the portrait to size itself so the heart lands on her face
  setTimeout(() => {
    if (restored) { box.classList.add("ok", "gone"); lockBtn.style.display = "block"; unlock(); }
    requestAnimationFrame(frame);
  }, 300);
})();
