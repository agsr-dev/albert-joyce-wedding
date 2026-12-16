/* THE 3D CURTAIN (2026-12-13): a brass rod, real rings and silk that hangs from them, drawn with Three.js r187 (MIT, vendor/three).
   The gate script in index.html stays in charge: drag, scroll, swipe, keys, the seal and the opening all set its --pl / --pr
   (0..0.76, how far each half is drawn). This file only draws the curtain to match, and lets the pointer push the silk.
   Cloth: two Verlet panels, 1.5x wider than the span their rings cover, pinned only at the ring clips; structural, shear and
   bend constraints, 10 iterations at a fixed 60 Hz step. Particles: phone ~21 x 34 per panel, 2560 wide ~49 x 30.
   Tested first as curtain-3d.html. */
import * as THREE from "three";
import { RoomEnvironment } from "./vendor/three/addons/RoomEnvironment.js";

const GATHER = .76;   // the gate's fully drawn value of --pl / --pr

export function start(gate, opts = {}) {
  performance.mark("c3d-start");   // timing marks: see them with performance.getEntriesByType("mark")
  const LITE = !!opts.lite;   // in-app browsers (Messenger, Facebook, Instagram) and low-memory phones: no shadows, plainer silk, fewer pixels; the folds stay
  const olive = gate.classList.contains("olive");
  const canvas = document.createElement("canvas");
  canvas.className = "c3d"; canvas.setAttribute("aria-hidden", "true");
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch (e) { return false; }
  gate.insertBefore(canvas, gate.querySelector(".gate-c"));
  const PHONE = Math.min(innerWidth, innerHeight) < 700;   // phones: smoother folds (more points per fold) but less work per frame overall
  const ITER = LITE ? 6 : PHONE ? 7 : 10, MAXSTEPS = PHONE || LITE ? 2 : 3;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, LITE ? 1.25 : PHONE ? 1.5 : 1.75));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = !LITE;
  renderer.shadowMap.type = THREE.PCFShadowMap;   // soft via shadow.radius
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = olive ? 1.2 : 1.38;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = pmrem.fromScene(new RoomEnvironment(), .04).texture;   // reflections for the brass only: on the silk they flatten the folds

  // light: a soft warm key from the side, a faint green-olive fill, a sky/olive bounce into the folds
  const key = new THREE.DirectionalLight(0xfff1dc, 1.7);
  key.castShadow = true; key.shadow.mapSize.set(PHONE ? 1024 : 2048, PHONE ? 1024 : 2048); key.shadow.bias = -.0004; key.shadow.normalBias = 1.5; key.shadow.radius = 4;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xf3f3ea, .35); scene.add(fill);
  scene.add(new THREE.HemisphereLight(0xfffdf4, 0xa29f86, 1.15));
  const camera = new THREE.PerspectiveCamera(22, 1, 10, 20000);

  function weave() {   // a fine woven bump: thread lines across and down, a little irregular
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const x = c.getContext("2d"), img = x.createImageData(64, 64);
    for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) {
      const v = 128 + 38 * Math.sin(i * Math.PI / 2) * (j % 2 ? 1 : -1) + 22 * Math.sin(j * Math.PI / 2) + (Math.random() - .5) * 26;
      const k = (j * 64 + i) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = v; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  const silk = new (LITE ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial)({   // whiter silk, a faint olive in the sheen
    color: olive ? 0x76814a : 0xf6f5ec, roughness: .6, metalness: 0,
    ...(LITE ? {} : { sheen: .45, sheenRoughness: .45, sheenColor: new THREE.Color(olive ? 0xb4bd84 : 0xecebdc) }), side: THREE.DoubleSide, bumpMap: weave(), bumpScale: .35,
    transparent: true, opacity: .86,   // a little sheer: the invitation shows faintly through
  });
  silk.bumpMap.repeat.set(40, 60);
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a35a, metalness: 1, roughness: .27, envMap: roomEnv, envMapIntensity: 1.15 });
  const darkBrass = new THREE.MeshStandardMaterial({ color: 0x9c7a3a, metalness: 1, roughness: .35, envMap: roomEnv });

  // ---------- layout (screen pixels: x right from centre, y up from centre) ----------
  let W = 0, H = 0, big = false, S = {}, rodGroup = null;
  const panels = [];

  function layout() {
    W = innerWidth; H = innerHeight; big = W >= 1200;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.position.set(0, 0, (H / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.near = 10; camera.far = camera.position.z * 3; camera.updateProjectionMatrix();
    const M = Math.max(W, H);
    key.position.set(-M * .9, H * .7, camera.position.z * .45);   // low from the side, so every fold has a lit face and a shaded one
    key.target.position.set(0, 0, 0);
    const sc = key.shadow.camera, ext = M * .95;                 // the light comes in at a slant: cover the whole curtain
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = camera.position.z * 4; sc.updateProjectionMatrix();
    fill.position.set(W * .6, -H * .1, camera.position.z * .5);
    S = { rodR: big ? 8 : 5.5, rodY: H / 2 - (big ? 40 : 24), ringR: big ? 16 : 10.5, tube: big ? 2.6 : 1.7, gap: big ? 110 : 46, k: PHONE ? 7 : 4, fullness: 1.5 };   // k: cloth points per ring; 7 on phones so each fold is a smooth curve, not a few flat facets
    S.clipY = S.rodY - (S.ringR * 2 - S.rodR) - (big ? 16 : 11);   // where each clip grips the cloth
    buildRod();
    const g = panels.map(p => p.gather);
    panels.forEach(p => p.dispose()); panels.length = 0;
    panels.push(new Panel(-1), new Panel(1));
    panels.forEach((p, i) => { p.gather = g[i] || 0; });
    if (!reduced) for (let i = 0; i < 90; i++) panels.forEach(p => p.step(STEP));   // let the cloth settle into its folds first
  }

  function buildRod() {
    if (rodGroup) { scene.remove(rodGroup); rodGroup.traverse(o => o.geometry && o.geometry.dispose()); }
    rodGroup = new THREE.Group();
    const len = 2 * (W / 2 + (big ? 30 : 18) + S.ringR + (big ? 44 : 28));   // past the outermost ring, so no ring leaves the rod
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(S.rodR, S.rodR, len, 32), brass);
    rod.rotation.z = Math.PI / 2; rod.position.set(0, S.rodY, 0); rod.castShadow = true;
    rodGroup.add(rod);
    for (const s of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.SphereGeometry(S.rodR * 1.9, 32, 20), brass);
      fin.position.set(s * len / 2, S.rodY, 0); fin.castShadow = true; rodGroup.add(fin);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(S.rodR * 1.25, S.rodR * 1.25, S.rodR * 1.2, 24), darkBrass);
      collar.rotation.z = Math.PI / 2; collar.position.set(s * (len / 2 - S.rodR * 2.2), S.rodY, 0); rodGroup.add(collar);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(S.rodR * .55, S.rodR * .55, 80, 16), darkBrass);   // a wall bracket
      arm.rotation.x = Math.PI / 2; arm.position.set(s * (len / 2 - S.rodR * 3.6), S.rodY, -40); rodGroup.add(arm);
    }
    scene.add(rodGroup);
  }

  // ---------- a curtain panel: Verlet cloth pinned at its ring clips ----------
  class Panel {
    constructor(side) {   // side -1 = left, +1 = right
      this.side = side; this.gather = 0;
      const span = W / 2 + (big ? 30 : 18);                    // closed: from past the screen edge to just over the middle
      const nRings = Math.max(4, Math.round(span / S.gap));
      this.nRings = nRings + 1;
      const NX = nRings * S.k + 1, clothW = span * S.fullness, sx = clothW / (NX - 1);
      const clothH = S.clipY + H / 2 + 30;                      // the hem falls just past the bottom of the screen
      const NY = Math.max(16, Math.min(PHONE ? 30 : 36, Math.round(clothH / (sx * (PHONE ? 1.6 : 1.25))))), sy = clothH / (NY - 1);
      Object.assign(this, { span, NX, NY, sx, sy });
      const N = NX * NY;
      this.pos = new Float32Array(N * 3); this.prev = new Float32Array(N * 3); this.inv = new Float32Array(N).fill(1);
      this.outerX = side * span; this.innerX = -side * (big ? 6 : 4);
      const pleat = sx * S.k * .42;                              // start already hanging in a ripple fold
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const n = j * NX + i, x = this.outerX + (this.innerX - this.outerX) * i / (NX - 1);
        const z = Math.sin(i / S.k * Math.PI) * pleat * (1 - .25 * j / NY) + side * 1.5;
        this.pos.set([x, S.clipY - j * sy, z], n * 3); this.prev.set([x, S.clipY - j * sy, z], n * 3);
      }
      const C = [], add = (a, b, r, k) => C.push(a, b, r, k);   // constraints: [a, b, rest, stiffness]
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const n = j * NX + i;
        if (i < NX - 1) add(n, n + 1, sx, 1);
        if (j < NY - 1) add(n, n + NX, sy, 1);
        if (i < NX - 1 && j < NY - 1) { const d = Math.hypot(sx, sy); add(n, n + NX + 1, d, .7); add(n + 1, n + NX, d, .7); }
        if (i < NX - 2) add(n, n + 2, sx * 2, .12);             // silk resists folding only a little sideways
        if (j < NY - 2) add(n, n + 2 * NX, sy * 2, .35);        // and more down the drop, so folds run straight down
      }
      this.C = new Float32Array(C);
      this.pins = [];
      for (let r = 0; r < this.nRings; r++) { const i = r * S.k; this.inv[i] = 0; this.pins.push(i); }
      for (let i = 0; i < NX; i++) this.inv[(NY - 1) * NX + i] = .5;   // the weighted hem

      const geo = new THREE.BufferGeometry(), uv = new Float32Array(N * 2), idx = [];
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { uv[(j * NX + i) * 2] = i / (NX - 1); uv[(j * NX + i) * 2 + 1] = 1 - j / (NY - 1); }
      for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) { const a = j * NX + i; idx.push(a, a + NX, a + 1, a + 1, a + NX, a + NX + 1); }
      geo.setIndex(idx);
      geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      this.mesh = new THREE.Mesh(geo, silk);
      this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
      this.mesh.renderOrder = side > 0 ? 2 : 1;               // the right half laps over the left in the middle
      scene.add(this.mesh);

      this.rings = [];
      const ringGeo = new THREE.TorusGeometry(S.ringR, S.tube, 14, 40);
      const eyeGeo = new THREE.TorusGeometry(S.tube * 1.6, S.tube * .55, 8, 20);
      const clipGeo = new THREE.BoxGeometry(S.tube * 3.2, S.tube * 4.4, S.tube * 2.2);
      for (let r = 0; r < this.nRings; r++) {
        const g = new THREE.Group();                            // origin = the clip, where the ring holds the cloth
        const ring = new THREE.Mesh(ringGeo, brass);
        ring.rotation.y = Math.PI / 2 - (.55 + .2 * Math.sin(r * 2.3));   // across the rod, turned a little so it shows as an oval
        ring.position.y = S.rodY - S.clipY - (S.ringR - S.rodR);         // its top rests on the rod
        const eye = new THREE.Mesh(eyeGeo, brass); eye.position.y = ring.position.y - S.ringR - S.tube * 1.4;
        const clip = new THREE.Mesh(clipGeo, darkBrass); clip.position.y = S.tube * 1.4;
        for (const m of [ring, eye, clip]) { m.castShadow = true; g.add(m); }
        scene.add(g);
        this.rings.push({ g, px: null, pv: 0, a: 0, v: 0, rx: 0 });
      }
    }
    restX(r, gather) {   // a ring's place on the rod: evenly spread when closed, bunched at the outer end when drawn
      const closed = this.outerX + (this.innerX - this.outerX) * r / (this.nRings - 1);
      const open = this.outerX - this.side * (big ? 18 : 12) * r;
      return closed + (open - closed) * gather;
    }
    step(dt) {
      const { pos, prev, inv, C, NX, NY } = this;
      for (let r = 0; r < this.nRings; r++) {                  // pins follow their rings
        const n = this.pins[r] * 3;
        pos[n] = prev[n] = this.restX(r, this.gather); pos[n + 1] = prev[n + 1] = S.clipY; pos[n + 2] = prev[n + 2] = this.side * 1.5;
      }
      const g = -980 * dt * dt * 1.2, air = Math.sin(performance.now() * .0007 + this.side) * .012;
      for (let n = 0, N = NX * NY; n < N; n++) {
        if (!inv[n]) continue;
        const k = n * 3, j = (n / NX) | 0;
        const vx = (pos[k] - prev[k]) * .972, vy = (pos[k + 1] - prev[k + 1]) * .972, vz = (pos[k + 2] - prev[k + 2]) * .972;
        prev[k] = pos[k]; prev[k + 1] = pos[k + 1]; prev[k + 2] = pos[k + 2];
        pos[k] += vx; pos[k + 1] += vy + g; pos[k + 2] += vz + air * (j / NY);
      }
      for (let it = 0; it < ITER; it++) for (let c = 0; c < C.length; c += 4) {
        const a = C[c] * 3, b = C[c + 1] * 3, wa = inv[C[c]], wb = inv[C[c + 1]], w = wa + wb;
        if (!w) continue;
        const dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        let f = (d - C[c + 2]) / d * C[c + 3];
        if (C[c + 3] < 1 && f < 0) f *= .25;                    // folding is easy, stretching is not
        const fa = f * wa / w, fb = f * wb / w;
        pos[a] += dx * fa; pos[a + 1] += dy * fa; pos[a + 2] += dz * fa;
        pos[b] -= dx * fb; pos[b + 1] -= dy * fb; pos[b + 2] -= dz * fb;
      }
      for (let n = 0, N = NX * NY; n < N; n++) { const k = n * 3 + 2; if (pos[k] < -60) pos[k] = -60; if (pos[k] > 80) pos[k] = 80; }
    }
    push(x, y, dx, dy, R) {   // the pointer moves the silk near it, more at the hem than at the rod
      const { pos, prev, inv, NX, NY } = this, R2 = R * R, sp = Math.min(40, Math.hypot(dx, dy));
      for (let n = 0, N = NX * NY; n < N; n++) {
        if (!inv[n]) continue;
        const k = n * 3, ex = pos[k] - x, ey = pos[k + 1] - y, d2 = ex * ex + ey * ey;
        if (d2 > R2) continue;
        const f = (1 - d2 / R2) ** 2 * (.3 + .7 * ((n / NX) | 0) / NY);
        prev[k] -= dx * .12 * f; prev[k + 1] += dy * .05 * f; prev[k + 2] += sp * .18 * f;
      }
    }
    sync() {
      this.mesh.geometry.attributes.position.needsUpdate = true;
      this.mesh.geometry.computeVertexNormals();
      for (let r = 0; r < this.nRings; r++) {   // each ring hangs from its clip: it lags when it slides, and rocks with the silk under it
        const R = this.rings[r], x = this.restX(r, this.gather);
        const vel = R.px === null ? 0 : x - R.px, acc = vel - R.pv; R.px = x; R.pv = vel;
        R.v += -R.a * .06 - acc * .02; R.v *= .9; R.a = Math.max(-.16, Math.min(.16, R.a + R.v));
        const below = (2 * this.NX + this.pins[r]) * 3 + 2;
        R.rx += ((this.pos[below] - this.side * 1.5) * -.012 - R.rx) * .2;
        R.g.position.set(x, S.clipY, this.side * 1.5);
        R.g.rotation.set(Math.max(-.25, Math.min(.25, R.rx)), 0, R.a);
      }
    }
    edge(y) {   // the cloth's inner edge at height y (the whole drop if y is not given)
      const { pos, NX, NY, side } = this; let e = side < 0 ? -1e9 : 1e9;
      for (let j = 0; j < NY; j++) {
        if (y !== undefined && Math.abs(S.clipY - j * this.sy - y) > this.sy * 1.5) continue;
        for (let i = 0; i < NX; i++) { const x = pos[(j * NX + i) * 3]; e = side < 0 ? Math.max(e, x) : Math.min(e, x); }
      }
      return e;
    }
    dispose() {
      scene.remove(this.mesh); this.mesh.geometry.dispose();
      this.rings.forEach(R => { scene.remove(R.g); R.g.traverse(o => o.geometry && o.geometry.dispose()); });
    }
  }

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const STEP = 1 / 60;
  layout();
  addEventListener("resize", () => { clearTimeout(layout.t); layout.t = setTimeout(layout, 150); });

  // the gate asks: is this tap in the gap, where the invitation shows? (measured at the cloth itself, at the tap's height)
  window.clothGap = (cx, cy) => { const x = cx - W / 2, y = H / 2 - cy; return x > panels[0].edge(y) + 4 && x < panels[1].edge(y) - 4; };
  window.__curtain = { panels, scene, S };

  let last = null;
  gate.addEventListener("pointermove", e => {
    if (last && !reduced) {
      const dx = e.clientX - last.x, dy = e.clientY - last.y, soft = gate.classList.contains("grab") ? .25 : 1;   // held: led, not flung
      panels.forEach(p => p.push(e.clientX - W / 2, H / 2 - e.clientY, dx * soft, dy * soft, Math.max(90, Math.min(W, H) * .22)));
    }
    last = { x: e.clientX, y: e.clientY };
  });
  gate.addEventListener("pointerleave", () => { last = null; });

  const gcs = getComputedStyle(gate);
  let acc = 0, prevT = 0;
  let drawn = false;
  function frame(t) {
    if (!gate.isConnected) {   // the gate is gone: free the GPU
      panels.forEach(p => p.dispose()); rodGroup.traverse(o => o.geometry && o.geometry.dispose());
      silk.bumpMap.dispose(); silk.dispose(); brass.dispose(); darkBrass.dispose(); roomEnv.dispose(); pmrem.dispose(); renderer.dispose();
      delete window.clothGap; return;
    }
    const dt = prevT ? Math.min(.1, (t - prevT) / 1000) : STEP; prevT = t;
    const want = [gcs.getPropertyValue("--pl"), gcs.getPropertyValue("--pr")].map(v => Math.min(1, (parseFloat(v) || 0) / GATHER));
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < MAXSTEPS) {
      panels.forEach((p, i) => { p.gather += (want[i] - p.gather) * .5; if (!reduced) p.step(STEP); });
      acc -= STEP; steps++;
    }
    if (acc > STEP) acc = 0;
    panels.forEach(p => p.sync());
    renderer.render(scene, camera);
    if (!drawn) { drawn = true; performance.mark("c3d-first-frame"); gate.dispatchEvent(new Event("c3dready")); }   // the first frame is on screen: the loading screen can go
    requestAnimationFrame(frame);
  }
  performance.mark("c3d-built");
  gate.classList.add("g3d");   // hides the flat CSS curtain, rod and rings
  requestAnimationFrame(frame);
  return true;
}
