// Living ASCII Portrait — WebGL glyph renderer.
// One full-screen fragment shader turns the prepared portrait (luminance + mask) into glyph cells,
// then layers: load-in assembly, cursor gaze (2.5D parallax + iris shift), water-ripple "puddles",
// a cursor trail, click splashes, breathing shimmer and blinks.
(() => {
  "use strict";
  const RAMP = " .:-=+*#%@";            // dark -> light
  const MAX_RIPPLES = 24;
  // Subject framing inside the source image (normalised uv), and facial landmarks (same space).
  const CROP = { x0: 0.31, y0: 0.08, x1: 0.76, y1: 0.97 };
  const FACE = [0.525, 0.53];
  const EYES = [[0.497, 0.470], [0.580, 0.519]];
  const EYE_R = [0.024, 0.020];

  const canvas = document.getElementById("c");
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, preserveDrawingBuffer: true });
  if (!gl) { canvas.style.display = "none"; document.getElementById("fallback").style.display = "block"; return; }

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const STILL = /[?&]still\b/.test(location.search);   // test aid: no shimmer/blink

  const VS = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
  const FS = `
precision highp float;
uniform sampler2D uImg, uDepth, uAtlas, uField;   // uDepth: R depth, G hair, B hair x tip
uniform vec2 uRes, uCell, uImgSize;
uniform vec4 uCrop;          // x0,y0,x1,y1 in image uv
uniform vec4 uFrame;         // portrait rect on screen in px: x, y, w, h (y from top)
uniform float uTime, uLoad, uBlink, uGlyphs;
uniform vec2 uGaze;          // -1..1
uniform vec4 uEyes;          // eye1.xy, eye2.xy (image uv)
uniform vec2 uEyeR;
uniform vec4 uRip[${MAX_RIPPLES}]; // x, y (px, top-left origin), start time, strength
uniform float uMotion;       // 1 normal, ~0.35 reduced motion
uniform float uShimmer;
uniform float uFieldMax;     // px that a full-scale field value represents

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p){ return vec2(hash(p), hash(p + 19.19)); }

vec2 toImg(vec2 px){
  vec2 f = (px - uFrame.xy) / uFrame.zw;               // 0..1 inside the frame
  return vec2(mix(uCrop.x, uCrop.z, f.x), mix(uCrop.y, uCrop.w, f.y));
}
float eyeW(vec2 uv, vec2 c){
  vec2 d = (uv - c) / uEyeR;
  return 1.0 - smoothstep(0.55, 1.0, length(d));
}
void main(){
  vec2 frag = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);   // top-left origin, px
  vec2 cell = floor(frag / uCell);
  vec2 inCell = fract(frag / uCell);
  vec2 cc = (cell + 0.5) * uCell;                              // cell centre

  // ---- ripples ("puddles"): radial push + bright crest
  vec2 disp = vec2(0.0); float crest = 0.0;
  for (int i = 0; i < ${MAX_RIPPLES}; i++){
    vec4 r = uRip[i];
    if (r.w <= 0.0) continue;
    float age = uTime - r.z;
    if (age < 0.0 || age > 3.2) continue;
    vec2 d = cc - r.xy; float dist = length(d);
    float rad = age * 300.0;
    float w = 22.0 + age * 18.0;
    float ring = exp(-pow((dist - rad) / w, 2.0));
    float wave = sin((dist - rad) * 0.11) * ring;
    float amp = r.w * exp(-age * 1.35);
    if (dist > 0.001) disp += (d / dist) * wave * amp * 22.0 * uMotion;
    crest += ring * amp;
  }

  // ---- load-in: each cell flies in from a scattered position and fades up
  float h = hash(cell);
  float appear = smoothstep(h * 0.8, h * 0.8 + 0.2, uLoad);
  vec2 scatter = (hash2(cell + 3.7) - 0.5) * vec2(uFrame.z, uFrame.w) * 0.9 * pow(1.0 - appear, 2.0);

  // ---- cursor field: a spring-mass grid (JS) pushes the glyphs away from the cursor; they spring back
  vec4 fld = texture2D(uField, cc / uRes);
  vec2 push = (fld.xy * 2.0 - 1.0) * uFieldMax;
  float stir = fld.z;                                  // how hard this spot is being shoved right now
  vec2 hair0 = texture2D(uDepth, toImg(cc)).gb;       // hair weight / tip at rest
  push *= 1.0 + 1.6 * hair0.x;                         // hair is lighter: it gets flung further

  vec2 uv = toImg(cc - push + disp + scatter);

  // ---- hair: layered wind sway, growing from the crown to the tips (still at the scalp)
  float tip = hair0.y;
  float t = uTime * uShimmer;
  vec2 sway = vec2(
      sin(t * 0.9 + uv.y * 7.0) * 0.55 + sin(t * 1.7 + uv.y * 19.0 + 1.3) * 0.3 + sin(t * 3.1 + uv.y * 41.0 + cell.x * 0.07) * 0.15,
      sin(t * 1.2 + uv.x * 11.0) * 0.25);
  uv -= sway * vec2(0.010, 0.004) * tip * uMotion;

  // ---- gaze: 2.5D parallax from the depth map (near parts move more)
  float dep = texture2D(uDepth, uv).r;
  uv -= uGaze * vec2(0.020, 0.012) * dep;
  // iris shift inside the eye regions
  float e = max(eyeW(uv, uEyes.xy), eyeW(uv, uEyes.zw));
  uv -= uGaze * vec2(0.0085, 0.006) * e;

  // ---- blink: an upper lid sweeps down each eye, filled with skin from just above it, lashes at its edge
  float lash = 0.0;
  for (int k = 0; k < 2; k++){
    vec2 c = k == 0 ? uEyes.xy : uEyes.zw;
    vec2 d = (uv - c) / (uEyeR * vec2(1.25, 1.15));
    float inEye = step(length(d), 1.0);
    float lid = -1.0 + 2.1 * uBlink;                    // lid edge, in eye-space y
    if (uBlink > 0.01 && inEye > 0.5){
      if (d.y < lid) uv = vec2(uv.x, c.y - uEyeR.y * 2.0 + (d.y + 1.0) * uEyeR.y * 0.25);
      lash = max(lash, (1.0 - smoothstep(0.0, 0.28, abs(d.y - lid))) * smoothstep(0.0, 0.15, uBlink));
    }
  }

  vec4 px = texture2D(uImg, uv);
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  float mask = px.a * inside;
  float lum = smoothstep(0.10, 0.95, px.r);
  lum = max(lum, 0.07 * mask);                                   // hair keeps a faint texture
  lum *= 0.9 + 0.1 * sin(uTime * 1.1 + cell.y * 0.21 + h * 6.28) * uMotion * uShimmer;   // breathing shimmer
  lum = clamp(lum + crest * 0.6 * mask, 0.0, 1.0);
  lum *= 1.0 - 0.85 * lash;

  // load-in sparkle: noise glyphs before a cell settles
  float noiseGlyph = step(0.985, hash(cell + floor(uTime * 12.0))) * (1.0 - appear) * step(0.001, uLoad) * step(uLoad, 0.999);

  float g = floor(clamp(lum, 0.0, 0.999) * uGlyphs);
  // glyphs being shoved tumble through neighbouring characters
  float tumble = step(1.0 - stir * 0.9, hash(cell + floor(uTime * 20.0) * 0.37));
  g = clamp(g + tumble * (floor(hash(cell * 1.3 + floor(uTime * 20.0)) * 5.0) - 2.0), 0.0, uGlyphs - 1.0);
  float glyph = texture2D(uAtlas, vec2((g + inCell.x) / uGlyphs, inCell.y)).r;
  float bright = glyph * (0.55 + 0.95 * lum) * mask * appear;
  float ng = texture2D(uAtlas, vec2((uGlyphs - 1.0 + inCell.x) / uGlyphs, inCell.y)).r * noiseGlyph * 0.5;
  float v = clamp(bright + ng, 0.0, 1.0);
  gl_FragColor = vec4(vec3(v) * vec3(0.96, 0.97, 1.0), 1.0);
}`;

  function shader(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  for (const n of ["uImg", "uDepth", "uAtlas", "uRes", "uCell", "uImgSize", "uCrop", "uFrame", "uTime", "uLoad",
    "uBlink", "uGlyphs", "uGaze", "uEyes", "uEyeR", "uRip", "uMotion", "uShimmer", "uField", "uFieldMax"]) U[n] = gl.getUniformLocation(prog, n);

  function texture(unit, source, filter) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  // Glyph atlas: one row of RAMP glyphs, white on black.
  function buildAtlas(cw, ch) {
    const scale = 4, c = document.createElement("canvas");
    c.width = cw * scale * RAMP.length; c.height = ch * scale;
    const x = c.getContext("2d");
    x.fillStyle = "#000"; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle";
    x.font = `bold ${Math.round(ch * scale * 0.92)}px ui-monospace, Menlo, Consolas, "Courier New", monospace`;
    for (let i = 0; i < RAMP.length; i++) x.fillText(RAMP[i], (i + 0.5) * cw * scale, ch * scale * 0.54);
    return c;
  }

  const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

  let W = 0, H = 0, dpr = 1, cell = [7, 12], frame = [0, 0, 1, 1];
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.floor(innerWidth * dpr); H = Math.floor(innerHeight * dpr);
    canvas.width = W; canvas.height = H;
    gl.viewport(0, 0, W, H);
    // aim for ~95 rows on the subject regardless of screen; clamp so glyphs stay readable
    const ch = Math.max(Math.round(4.5 * dpr), Math.min(12 * dpr, Math.round(H / 140)));
    cell = [Math.round(ch * 0.62), ch];
    // fit the cropped subject into the screen ("contain"), slightly inset
    const cropAspect = ((CROP.x1 - CROP.x0) * img.width) / ((CROP.y1 - CROP.y0) * img.height);
    let fh = H * 0.98, fw = fh * cropAspect;
    if (fw > W * 0.96) { fw = W * 0.96; fh = fw / cropAspect; }
    frame = [(W - fw) / 2, H - fh, fw, fh];          // anchored to the bottom, like a bust
    gl.activeTexture(gl.TEXTURE2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, buildAtlas(cell[0], cell[1]));
  }

  // ---- interaction state
  const ripples = new Float32Array(MAX_RIPPLES * 4); let rIdx = 0;
  function addRipple(x, y, s) {
    ripples.set([x * dpr, y * dpr, now(), s * (reduced ? 0.45 : 1)], rIdx * 4);
    rIdx = (rIdx + 1) % MAX_RIPPLES;
  }
  let mouse = null, lastMove = -1e9, lastTrail = 0, lastPos = null;
  const gaze = [0, 0];
  let start = performance.now(), paused = 0, hiddenAt = 0;
  const now = () => (performance.now() - start - paused) / 1000;
  let loadStart = 0, skip = false;
  // Blink timing after Trutoiu et al. (2011): fast close, short closed hold, slower opening, irregular gaps.
  let nextBlink = 2.2, blinkT = -1, blinkDouble = false;
  const CLOSE = 0.075, HOLD = 0.035, OPEN = 0.17;
  function blinkCurve(b) {
    if (b < CLOSE) { const x = b / CLOSE; return x * x; }
    if (b < CLOSE + HOLD) return 1;
    const x = Math.min(1, (b - CLOSE - HOLD) / OPEN); return 1 - (1 - Math.pow(1 - x, 3));
  }
  const gap = () => 1.8 + Math.min(7, -Math.log(1 - Math.random()) * 2.6);   // exponential-ish, 2-9 s

  // ---- cursor spring field: a coarse grid of springs; the cursor shoves nodes, springs pull them home
  const GW = 96, GH = 60, FIELD_MAX = 60;
  const fx = new Float32Array(GW * GH), fy = new Float32Array(GW * GH), vx = new Float32Array(GW * GH), vy = new Float32Array(GW * GH), stir = new Float32Array(GW * GH);
  const fieldBytes = new Uint8Array(GW * GH * 4);
  let fieldTex, prevMouse = null, lastStep = 0;
  function stepField(dt) {
    const sx = W / GW, sy = H / GH;                     // device px per node
    const R = 110 * dpr, R2 = R * R;
    let mx = 0, my = 0, mvx = 0, mvy = 0, act = false;
    if (mouse && prevMouse) {
      mx = mouse[0] * dpr; my = mouse[1] * dpr;
      mvx = (mouse[0] - prevMouse[0]) * dpr / Math.max(dt, 1 / 240); mvy = (mouse[1] - prevMouse[1]) * dpr / Math.max(dt, 1 / 240);
      act = Math.hypot(mvx, mvy) > 1;
    }
    prevMouse = mouse ? [mouse[0], mouse[1]] : null;
    const speed = Math.min(Math.hypot(mvx, mvy), 4000 * dpr);
    const k = 70, damp = 9;                             // spring stiffness, damping (per second)
    const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
    for (let s = 0; s < n; s++) for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const id = j * GW + i;
      if (act && s === 0) {
        const px = (i + 0.5) * sx + fx[id], py = (j + 0.5) * sy + fy[id];
        const dx = px - mx, dy = py - my, d2 = dx * dx + dy * dy;
        if (d2 < R2) {
          const d = Math.sqrt(d2) + 1e-3, f = Math.pow(1 - d / R, 2);
          // impulse: radial shove (stronger the faster the cursor) + a wake that drags glyphs along the stroke
          const shove = (120 * dpr + speed * 0.35) * f * Math.min(1, dt * 60);
          vx[id] += (dx / d) * shove + mvx * f * 0.08;
          vy[id] += (dy / d) * shove + mvy * f * 0.08;
          stir[id] = Math.min(1, stir[id] + f * (0.25 + speed / (1500 * dpr)));
        }
      }
      vx[id] += (-k * fx[id] - damp * vx[id]) * h; vy[id] += (-k * fy[id] - damp * vy[id]) * h;
      fx[id] += vx[id] * h; fy[id] += vy[id] * h;
    }
    const lim = FIELD_MAX * dpr, decay = Math.exp(-dt * 3.5);
    for (let id = 0; id < GW * GH; id++) {
      if (fx[id] > lim) fx[id] = lim; else if (fx[id] < -lim) fx[id] = -lim;
      if (fy[id] > lim) fy[id] = lim; else if (fy[id] < -lim) fy[id] = -lim;
      stir[id] *= decay;
      const o = id * 4;
      fieldBytes[o] = Math.round(127.5 + 127.5 * fx[id] / lim);
      fieldBytes[o + 1] = Math.round(127.5 + 127.5 * fy[id] / lim);
      fieldBytes[o + 2] = Math.round(255 * stir[id]);
      fieldBytes[o + 3] = 255;
    }
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, fieldTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GW, GH, 0, gl.RGBA, gl.UNSIGNED_BYTE, fieldBytes);
  }

  addEventListener("pointermove", (e) => {
    mouse = [e.clientX, e.clientY]; lastMove = now();
    const t = now();
    if (lastPos) {
      const d = Math.hypot(e.clientX - lastPos[0], e.clientY - lastPos[1]);
      if (t - lastTrail > 0.07 && d > 6) { addRipple(e.clientX, e.clientY, Math.min(0.55, 0.18 + d / 160)); lastTrail = t; lastPos = [e.clientX, e.clientY]; }
    } else lastPos = [e.clientX, e.clientY];
  });
  addEventListener("pointerdown", (e) => {
    if (now() - loadStart < 2.4) skip = true;
    addRipple(e.clientX, e.clientY, 1.6);
    if (e.pointerType === "touch") { mouse = [e.clientX, e.clientY]; lastMove = now(); }
  });
  addEventListener("pointerleave", () => { mouse = null; });
  addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hiddenAt = performance.now(); else if (hiddenAt) { paused += performance.now() - hiddenAt; hiddenAt = 0; requestAnimationFrame(tick); }
  });
  const fpsEl = document.getElementById("fps");
  addEventListener("keydown", (e) => {
    if (e.key === "f" || e.key === "F") fpsEl.style.display = fpsEl.style.display === "block" ? "none" : "block";
    if (e.key === "r" || e.key === "R") { loadStart = now(); skip = false; }
  });

  let img, frames = 0, fpsT = performance.now();
  let forceBlink = null;
  const lastTarget = [0, 0]; let lastBlinkJump = 0;
  window.__portrait = { fps: 0, addRipple: (x, y, s) => addRipple(x, y, s ?? 1), setMouse: (x, y) => { mouse = [x, y]; lastMove = now(); }, blink: () => { nextBlink = now(); }, blinkAt: (v) => { forceBlink = v; },
    // face centre and portrait height in CSS px, for overlays
    layout: () => ({ x: (frame[0] + ((FACE[0] - CROP.x0) / (CROP.x1 - CROP.x0)) * frame[2]) / dpr,
                     y: (frame[1] + ((FACE[1] - CROP.y0) / (CROP.y1 - CROP.y0)) * frame[3]) / dpr, h: frame[3] / dpr }) };

  function tick() {
    if (document.hidden) return;
    const t = now();
    // load progress (eased); reduced motion: quick fade
    const dur = reduced ? 0.6 : 2.2;
    let L = skip ? 1 : Math.min(1, (t - loadStart) / dur);
    L = L < 0.5 ? 4 * L * L * L : 1 - Math.pow(-2 * L + 2, 3) / 2;
    // gaze target: cursor relative to the face, eased; drift home when idle 5 s or no pointer
    let tx = 0, ty = 0;
    if (mouse && t - lastMove < 5) {
      const fx = frame[0] / dpr + ((FACE[0] - CROP.x0) / (CROP.x1 - CROP.x0)) * frame[2] / dpr;
      const fy = frame[1] / dpr + ((FACE[1] - CROP.y0) / (CROP.y1 - CROP.y0)) * frame[3] / dpr;
      tx = Math.max(-1, Math.min(1, (mouse[0] - fx) / (innerWidth * 0.45)));
      ty = Math.max(-1, Math.min(1, (mouse[1] - fy) / (innerHeight * 0.45)));
    }
    const k = (mouse && t - lastMove < 5) ? 0.08 : 0.025;
    gaze[0] += (tx * (reduced ? 0.5 : 1) - gaze[0]) * k;
    gaze[1] += (ty * (reduced ? 0.5 : 1) - gaze[1]) * k;
    // blink: asymmetric lid curve, random gaps, sometimes a double blink; also blink after a big gaze jump
    if (!STILL && t > nextBlink && blinkT < 0) { blinkT = t; }
    let blink = 0;
    if (blinkT >= 0) {
      const b = t - blinkT; blink = blinkCurve(b);
      if (b > CLOSE + HOLD + OPEN) {
        blinkT = -1;
        if (!blinkDouble && Math.random() < 0.15) { blinkDouble = true; nextBlink = t + 0.12; }
        else { blinkDouble = false; nextBlink = t + gap(); }
      }
    }
    const jump = Math.hypot(tx - lastTarget[0], ty - lastTarget[1]); lastTarget[0] = tx; lastTarget[1] = ty;
    if (!STILL && jump > 0.35 && blinkT < 0 && t - lastBlinkJump > 2 && Math.random() < 0.5) { nextBlink = t; lastBlinkJump = t; }
    const dt = Math.min(0.05, Math.max(0.001, t - lastStep)); lastStep = t;
    if (!reduced) stepField(dt);

    gl.uniform2f(U.uRes, W, H);
    gl.uniform2f(U.uCell, cell[0], cell[1]);
    gl.uniform2f(U.uImgSize, img.width, img.height);
    gl.uniform4f(U.uCrop, CROP.x0, CROP.y0, CROP.x1, CROP.y1);
    gl.uniform4f(U.uFrame, frame[0], frame[1], frame[2], frame[3]);
    gl.uniform1f(U.uTime, t);
    gl.uniform1f(U.uLoad, L);
    gl.uniform1f(U.uBlink, forceBlink ?? blink);
    gl.uniform1f(U.uGlyphs, RAMP.length);
    gl.uniform2f(U.uGaze, gaze[0], gaze[1]);
    gl.uniform4f(U.uEyes, EYES[0][0], EYES[0][1], EYES[1][0], EYES[1][1]);
    gl.uniform2f(U.uEyeR, EYE_R[0], EYE_R[1]);
    gl.uniform4fv(U.uRip, ripples);
    gl.uniform1f(U.uMotion, reduced ? 0.35 : 1);
    gl.uniform1f(U.uShimmer, STILL ? 0 : 1);
    gl.uniform1f(U.uFieldMax, FIELD_MAX * dpr);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    frames++;
    const pn = performance.now();
    if (pn - fpsT > 500) { window.__portrait.fps = Math.round(frames * 1000 / (pn - fpsT)); fpsEl.textContent = window.__portrait.fps + " fps"; frames = 0; fpsT = pn; }
    requestAnimationFrame(tick);
  }

  Promise.all([load("assets/portrait.png"), load("assets/depth.png")]).then(([a, d]) => {
    img = a;
    texture(0, a, gl.LINEAR); texture(1, d, gl.LINEAR);
    gl.activeTexture(gl.TEXTURE2); const at = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, at);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(U.uImg, 0); gl.uniform1i(U.uDepth, 1); gl.uniform1i(U.uAtlas, 2); gl.uniform1i(U.uField, 3);
    gl.activeTexture(gl.TEXTURE3); fieldTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, fieldTex);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    fieldBytes.fill(127); for (let i = 3; i < fieldBytes.length; i += 4) { fieldBytes[i] = 255; } for (let i = 2; i < fieldBytes.length; i += 4) fieldBytes[i] = 0;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GW, GH, 0, gl.RGBA, gl.UNSIGNED_BYTE, fieldBytes);
    resize();
    loadStart = now();
    requestAnimationFrame(tick);
  });
})();
