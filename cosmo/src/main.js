import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildBag } from './bag.js';
import { loadSet, trim, bagMaterials, freeMaterials, stats } from './materials.js';
import { Quality } from './quality.js';
import S from './shape.json';

const $ = i => document.getElementById(i), V = (x, y, z) => new T.Vector3(x, y, z);
// One entry per bag, matched to the shop's photos. c = body colour, s = trim colour, tex = folder in materials/, fold = how much the front drapes, pull = the hollow around the hook.
const BAGS = [
  { id: 'plum', name: 'Plum', c: [38, 12, 20], s: 0x2c1119, tex: 'croc', fold: .2, pull: 1.9 },
  { id: 'prairie', name: 'Prairie', c: [72, 62, 42], s: 0x473d22, tex: 'suede', fold: .2, charm: [58, 28, 35] },
  { id: 'rouge', name: 'Rouge', c: [102, 64, 66], s: 0x542c2e, tex: 'pebbled', fold: .2, pull: .8, lining: [166, 128, 117] },
  { id: 'twilight', name: 'Twilight', c: [56, 56, 57], s: 0x222223, tex: 'pebbled', fold: .2, pull: .8 },
  { id: 'toffee', name: 'Toffee', c: [163, 98, 68], s: 0x8e4e30, tex: 'pebbled', fold: .2, pull: .8 }];
const NAMES = { croc: ['Croc-embossed vegan leather', 'Croc-embossed'], suede: ['Vegan suede', 'Vegan suede'], pebbled: ['Pebbled vegan leather', 'Pebbled leather'] };
const SIZES = { A: { w: 36, h: 42, d: 12, drop: 25 }, B: { w: 31, h: 36, d: 12, drop: 28 } };          // cm
const query = new URLSearchParams(location.search), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let cur = BAGS.find(b => '#' + b.id === location.hash) ?? BAGS[0], chooseBag = () => {};

const pick = (ids, id) => ids.forEach(i => $(i).setAttribute('aria-pressed', i === id));
function tell() {
  $('nm').textContent = 'Cosmo ' + cur.name; $('tn').textContent = NAMES[cur.tex][0];
  $('sw').style.background = `#${cur.s.toString(16).padStart(6, '0')} url(swatches/${cur.id}.webp?v=${__VER__}) center/cover`;
  for (const b of $('list').children) b.setAttribute('aria-pressed', b.dataset.id === cur.id);
}
for (const B of BAGS) {
  const b = document.createElement('button'); b.dataset.id = B.id; b.innerHTML = '<i></i><span></span><small></small>';
  b.children[0].style.background = '#' + B.s.toString(16).padStart(6, '0'); b.children[1].textContent = 'Cosmo ' + B.name; b.children[2].textContent = NAMES[B.tex][1];
  b.onclick = () => { cur = B; tell(); chooseBag(); try { history.replaceState(null, '', '#' + B.id); } catch {} };
  $('list').append(b);
}
addEventListener('hashchange', () => { const b = BAGS.find(b => '#' + b.id === location.hash); if (b && b !== cur) { cur = b; tell(); chooseBag(); } });
$('more').onclick = () => { const on = document.body.classList.toggle('open'); $('more').setAttribute('aria-expanded', on); $('hint').hidden = true; dispatchEvent(new Event('resize')); };
tell();

/** No 3D on this device: turn through ready-made pictures of the chosen bag instead. The bag list keeps working. */
function flatView(why) {
  console.warn('3D view unavailable:', why); document.body.classList.add('flat'); for (const i of ['bar', 'more', 'cubeBox', 'side', 'v']) $(i).hidden = true;
  $('msg').hidden = true; $('hint').textContent = 'Drag to turn the bag. This device is showing pictures instead of live 3D.'; $('hint').hidden = false;
  const N = 24, W = 640, H = 560, c = Object.assign(document.createElement('canvas'), { id: 'flat', width: W, height: H }), x = c.getContext('2d'); document.body.prepend(c);
  let a = -2, from = null, sheet = null; const draw = () => { if (!sheet) return; const k = ((Math.round(a) % N) + N) % N; x.drawImage(sheet, k % 6 * W, Math.floor(k / 6) * H, W, H, 0, 0, W, H); };
  chooseBag = async () => { const b = cur; try { const r = await fetch(`fallback/${b.id}.webp?v=${__VER__}`); if (!r.ok) throw Error(r.status); const i = await createImageBitmap(await r.blob()); if (b === cur) { sheet = i; draw(); } } catch { $('msg').textContent = 'The pictures did not load. Check your connection and pick the bag again.'; $('msg').hidden = false; } };
  c.onpointerdown = e => { from = [e.clientX, a]; c.setPointerCapture(e.pointerId); }; c.onpointermove = e => { if (from) { a = from[1] - (e.clientX - from[0]) / 22; draw(); } }; c.onpointerup = c.onpointercancel = () => from = null;
  chooseBag(); window.ready = true;
}

function start() {
  const R = new T.WebGLRenderer({ antialias: true, alpha: false });
  R.toneMapping = T.NeutralToneMapping; R.shadowMap.type = T.PCFShadowMap; R.shadowMap.autoUpdate = false; $('v').append(R.domElement);
  const sc = new T.Scene(); sc.background = new T.Color(0xeeeeee);
  const quality = new Quality(() => applyQuality());

  // ---- drawing on demand: a frame is drawn only after need() ----
  let asked = false, still = false, rest = 0; const count = { draws: 0 };
  const need = () => { still = false; if (!asked && !lost) { asked = true; requestAnimationFrame(tick); } };
  let lost = false;

  // ---- light: soft boxes prefiltered once, one key light, and a painted contact shadow (real shadows only on High) ----
  const pm = new T.PMREMGenerator(R);
  const studio = (() => {
    const s = new T.Scene(), add = (g, k, side) => { const m = new T.Mesh(g, new T.MeshBasicMaterial({ color: new T.Color(k, k, k), side })); s.add(m); return m; };
    add(new T.BoxGeometry(40, 24, 40), .13, T.BackSide); const f = add(new T.PlaneGeometry(40, 40), .34, T.FrontSide); f.rotation.x = -Math.PI / 2; f.position.y = -8;
    for (const [w, h, x, y, z, k] of [[20, 14, 0, 11, 3, 5], [15, 7, 2, -2.5, 16, .75], [15, 7, -2, -2.5, -16, .75], [5, 15, -15, 3, 9, 7], [4, 15, 16, 2, 7, 4], [7, 9, 3, 7, 17, 3.2], [5, 14, -10, 3, -15, 4.5], [5, 14, 12, 4, -14, 4.5]]) { const m = add(new T.PlaneGeometry(w, h), k, T.DoubleSide); m.position.set(x, y, z); m.lookAt(0, 0, 0); }
    return s;
  })();
  // What the shiny leathers reflect: one big soft light in front and above, a low glow for the base, dark on both sides, as in the shop's studio photos.
  const gloss = (() => {
    const s = new T.Scene(), add = (g, k, side) => { const m = new T.Mesh(g, new T.MeshBasicMaterial({ color: new T.Color(k, k, k), side })); s.add(m); return m; };
    add(new T.BoxGeometry(40, 30, 40), .1, T.BackSide);
    for (const [w, h, x, y, z, k] of [[9, 10, 0, 7.8, 14, 7.5], [18, 4, 0, -2.7, 15, 2.2], [5, 9, 8.6, 2.6, 14, 4.6], [5, 9, -8.6, 2.6, 14, 2.4], [5, 9, 8.6, 2.6, -14, 3.5], [5, 9, -8.6, 2.6, -14, 3.5], [20, 14, 0, 14, 0, 2.2], [3, 14, -15, 3, 6, 5], [3, 14, 15, 3, 6, 4], [9, 9, 0, 8, -14, 6], [18, 4.2, 0, -2.4, -15, 2]]) { const m = add(new T.PlaneGeometry(w, h), k, T.DoubleSide); m.position.set(x, y, z); m.lookAt(0, 0, 0); }
    return s;
  })();
  let env = null, shine = null; const light = () => { env?.dispose(); shine?.dispose(); env = pm.fromScene(studio, .02, .1, 100, { size: 128 }); shine = pm.fromScene(gloss, .03, .1, 100, { size: 128 }); sc.environment = env.texture; };
  light();
  const key = new T.DirectionalLight(0xffffff, 1.35); key.position.set(-60, 105, 85); key.target.position.set(0, 30, 0);
  const rim = new T.DirectionalLight(0xffffff, .75); rim.position.set(20, 120, -30); rim.target.position.set(0, 30, 0); sc.add(key, key.target, rim, rim.target);
  for (const [l, n] of [[key, 2048], [rim, 1024]]) { l.shadow.mapSize.set(n, n); Object.assign(l.shadow.camera, { left: -52, right: 52, top: 58, bottom: -52, near: 20, far: 260 }); l.shadow.normalBias = .13; l.shadow.bias = -.0007; l.shadow.radius = 4; }

  const cam = new T.PerspectiveCamera(30, 1, 1, 2000), ct = new OrbitControls(cam, R.domElement); ct.enableDamping = !calm; ct.dampingFactor = .12; ct.minDistance = 25; ct.maxDistance = 400;

  // ---- grid, shadows on the floor ----
  const cnv = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), ctex = c => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
  const plane = (() => { const c = cnv(512, 512), x = c.getContext('2d'); x.fillStyle = 'rgba(120,196,232,.20)'; x.fillRect(0, 0, 512, 512); x.strokeStyle = 'rgba(43,143,200,.35)'; x.lineWidth = 1.5; for (let i = 1; i < 10; i++) { const p = i * 51.2; x.beginPath(); x.moveTo(p, 0); x.lineTo(p, 512); x.moveTo(0, p); x.lineTo(512, p); x.stroke(); } x.strokeStyle = 'rgba(30,115,170,.75)'; x.lineWidth = 5; x.strokeRect(0, 0, 512, 512); const t = ctex(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(10, 8); return new T.Mesh(new T.PlaneGeometry(100, 80), new T.MeshBasicMaterial({ map: t, transparent: true, side: T.DoubleSide, depthWrite: false })); })();
  const contact = (() => { const c = cnv(256, 128), x = c.getContext('2d'), d = x.createImageData(256, 128); for (let j = 0; j < 128; j++) for (let i = 0; i < 256; i++) { const u = Math.max(0, Math.abs(i / 127.5 - 1) - .6) / .4, v = Math.max(0, Math.abs(j / 63.5 - 1) - .38) / .62, r = Math.max(0, 1 - Math.hypot(u, v)), k = (j * 256 + i) * 4; d.data[k] = 24; d.data[k + 1] = d.data[k + 2] = 22; d.data[k + 3] = 150 * r * r * (3 - 2 * r); } x.putImageData(d, 0, 0); return new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: ctex(c), transparent: true, depthWrite: false })); })();
  const cast = new T.Mesh(new T.PlaneGeometry(130, 130), new T.ShadowMaterial({ opacity: .2, depthWrite: false })); cast.receiveShadow = true;
  cast.material.onBeforeCompile = m => { m.vertexShader = 'varying vec2 vP;\n' + m.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position.xy;'); m.fragmentShader = 'varying vec2 vP;\n' + m.fragmentShader.replace(/gl_FragColor = vec4\( color, ([^;]*)\);/, 'gl_FragColor = vec4( color, ($1) * (1. - smoothstep(26., 62., length(vP))));'); };
  for (const [m, y] of [[plane, -.82], [contact, -.8], [cast, -.78]]) { m.rotation.x = -Math.PI / 2; m.position.y = y; sc.add(m); }

  // ---- size lines and axis ----
  let unit = 'cm', showD = true, dims = null; const DC = 0x14507a, lm = new T.LineBasicMaterial({ color: DC }), cm = new T.MeshBasicMaterial({ color: DC });
  const label = (t, p, k = '#14507a') => { const c = cnv(640, 112), x = c.getContext('2d'), F = '600 58px system-ui,sans-serif'; x.font = F; const w = x.measureText(t).width + 44; c.width = w; x.font = F; x.fillStyle = '#fff'; x.strokeStyle = k; x.lineWidth = 4; x.beginPath(); x.roundRect(3, 3, w - 6, 106, 18); x.fill(); x.stroke(); x.fillStyle = k; x.textBaseline = 'middle'; x.fillText(t, 22, 59); const s = new T.Sprite(new T.SpriteMaterial({ map: ctex(c), depthTest: false, sizeAttenuation: false, toneMapped: false })); s.scale.set(w / 112 * .028, .028, 1); s.position.copy(p); s.renderOrder = 9; return s; };
  const dimLine = (a, b, name, val, ext) => { const g = new T.Group(), d = b.clone().sub(a).normalize(); g.add(new T.LineSegments(new T.BufferGeometry().setFromPoints([a, b, ...ext.flat()]), lm)); for (const [p, s] of [[a, -1], [b, 1]]) { const c = new T.Mesh(new T.ConeGeometry(.42, 1.5, 8), cm); c.position.copy(p).addScaledVector(d, -s * .75); c.quaternion.setFromUnitVectors(V(0, 1, 0), d.clone().multiplyScalar(s)); g.add(c); } const m = a.clone().lerp(b, .5); g.add(label(name + ' ' + (unit === 'cm' ? +val.toFixed(1) + ' cm' : (val / 2.54).toFixed(1) + ' in'), m)); g.userData = { d, m }; return g; };
  function drawDims() {
    if (dims) { sc.remove(dims); dims.traverse(m => { if (m.isSprite) { m.material.map.dispose(); m.material.dispose(); } else if (m.geometry) m.geometry.dispose(); if (m.userData.own) m.material.dispose(); }); }
    const z = SIZES[size], u = info, X = z.w / 2, Z = z.d / 2; dims = new T.Group();
    dims.add(dimLine(V(-X, -.7, Z + 5), V(X, -.7, Z + 5), 'Width', z.w, [[V(-X, -.7, Z + .6), V(-X, -.7, Z + 6)], [V(X, -.7, Z + .6), V(X, -.7, Z + 6)]]),
      dimLine(V(-X - 5, 0, Z * .4), V(-X - 5, z.h, Z * .4), 'Height', z.h, [[V(-X - .6, 0, Z * .4), V(-X - 6, 0, Z * .4)], [V(-z.w * .21, z.h, Z * .4), V(-X - 6, z.h, Z * .4)]]),
      dimLine(V(X + 4, -.7, -Z), V(X + 4, -.7, Z), 'Depth', z.d, [[V(X + .6, -.7, Z), V(X + 5, -.7, Z)], [V(X + .6, -.7, -Z), V(X + 5, -.7, -Z)]]),
      dimLine(V(X + 1, u.dipY, 0), V(X + 1, u.apex, 0), 'Strap drop', z.drop, [[V(0, u.apex, 0), V(X + 2, u.apex, 0)], [V(1.5, u.dipY, 0), V(X + 2, u.dipY, 0)]]));
    const O = V(-X - 14, -.7, Z + 9); for (const [d, c, t] of [[V(1, 0, 0), '#d0342c', 'X'], [V(0, 0, -1), '#2a8f3c', 'Y'], [V(0, 1, 0), '#1f62c9', 'Z']]) { const g = new T.Group(), m = new T.MeshBasicMaterial({ color: c, toneMapped: false }), k = new T.Mesh(new T.CylinderGeometry(.16, .16, 10, 6), m), h = new T.Mesh(new T.ConeGeometry(.6, 1.8, 10), m); h.userData.own = 1; for (const [o, l] of [[k, 5], [h, 10.6]]) { o.quaternion.setFromUnitVectors(V(0, 1, 0), d); o.position.copy(O).addScaledVector(d, l); g.add(o); } g.add(label(t, O.clone().addScaledVector(d, 13.2), c)); g.userData = { d, m: O, axis: 1 }; dims.add(g); }
    dims.visible = plane.visible = showD; sc.add(dims);
  }

  // ---- the bag: geometry is rebuilt only when its size, sides, drape or detail change; a colour or leather change only swaps materials ----
  let size = 'A', clip = 1, look = 'leather', info = null, geoMs = 0, matMs = 0; const bag = new T.Group(), built = new Map(); sc.add(bag);
  const P = o => new T.MeshStandardMaterial(o);
  const shared = { goldDark: P({ color: 0x5a4020, metalness: 1, roughness: .5 }), gold: P({ color: 0xd0a866, metalness: 1, roughness: .38, envMapIntensity: 2 }), label: (() => { const c = cnv(420, 120), x = c.getContext('2d'); x.fillStyle = '#e6b36a'; x.font = '600 84px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('LAFOLI', 210, 62); return new T.MeshBasicMaterial({ map: ctex(c), transparent: true }); })() };
  const geoKey = (c = clip) => [size, c, cur.fold, cur.pull, quality.settings.detail].join();
  function geometryFor(c = clip) {
    const k = geoKey(c); let g = built.get(k);
    if (!g) { const t = performance.now(); g = buildBag(S, SIZES[size], { clip: c, fold: cur.fold, pull: cur.pull ?? 0, detail: quality.settings.detail }); geoMs = performance.now() - t; quality.pause(); }
    built.delete(k); built.set(k, g);
    while (built.size > 4) { const [old, o] = built.entries().next().value; if (old === shownKey) { built.delete(old); built.set(old, o); continue; } built.delete(old); for (const i in o.geometry) o.geometry[i].dispose(); }
    return g;
  }
  const meshes = {}; let stitches = null, beads = null, shownKey = '';
  function showGeometry() {
    const g = geometryFor(); shownKey = geoKey(); info = g.info; const st = quality.settings;
    for (const k in g.geometry) { const m = meshes[k] ??= bag.add(new T.Mesh(undefined, shared.gold)).children.at(-1); m.name = k; m.geometry = g.geometry[k]; m.castShadow = m.receiveShadow = k !== 'label'; }
    if (stitches) { bag.remove(stitches); stitches.geometry.dispose(); stitches.dispose?.(); } if (beads) { bag.remove(beads); beads.geometry.dispose(); beads.dispose(); }
    if (st.stitches === 'lines') { const p = new Float32Array(g.stitches.length * 6); g.stitches.forEach(([q, t], i) => { for (let j = 0; j < 3; j++) { const a = q.getComponent(j), b = t.getComponent(j) * .13; p[i * 6 + j] = a - b; p[i * 6 + 3 + j] = a + b; } }); const b = new T.BufferGeometry(); b.setAttribute('position', new T.BufferAttribute(p, 3)); stitches = new T.LineSegments(b, lineMat); }
    else { stitches = new T.InstancedMesh(new T.CylinderGeometry(.045, .045, .27, 5), shared.gold, g.stitches.length); const M = new T.Matrix4(), q = new T.Quaternion(), one = V(1, 1, 1), up = V(0, 1, 0); g.stitches.forEach(([p, t], i) => stitches.setMatrixAt(i, M.compose(p, q.setFromUnitVectors(up, t), one))); }
    const low = st.detail < .5; beads = new T.InstancedMesh(new T.SphereGeometry(.12, low ? 5 : 8, low ? 4 : 6), shared.gold, g.beads.length); const M = new T.Matrix4(); g.beads.forEach((p, i) => beads.setMatrixAt(i, M.makeTranslation(p.x, p.y, p.z)));
    bag.add(stitches, beads); contact.scale.set(SIZES[size].w * 1.5, SIZES[size].d * 2.6, 1); drawDims(); paint(); R.shadowMap.needsUpdate = true; need();
  }
  const lineMat = new T.LineBasicMaterial();
  let mats = null, setKey = null, ticket = 0;
  const flatLook = k => k.startsWith('gold') ? 0xf2b84b : /lining/.test(k) ? 0x7d8d99 : 0xd45f86, plainMats = {}, wireMats = {};
  function paint() {
    const get = k => look === 'leather' ? mats[k] : look === 'plain' ? plainMats[k] ??= P({ color: flatLook(k), roughness: .75, side: T.DoubleSide }) : wireMats[k] ??= new T.MeshBasicMaterial({ color: k === 'gold' ? 0xc98a12 : 0x5a1f38, wireframe: true, transparent: true, opacity: .35, visible: !/lining/.test(k) });
    for (const k in meshes) { meshes[k].material = get(k) ?? mats[k]; if (k === 'label') meshes[k].visible = look === 'leather'; }
    stitches.visible = look !== 'wire'; if (stitches.isLineSegments) lineMat.color.copy(get('stitch').color); else stitches.material = get('stitch'); beads.material = get('gold');
  }
  const setMats = tex => { const old = mats, t = performance.now(); mats = bagMaterials(cur, tex, quality.settings.rich, shared, cur.pull ? shine.texture : null); if (Object.keys(meshes).length) paint(); if (old) freeMaterials(old, shared); matMs = performance.now() - t; };
  /** Shows the bag at once, in plain colour if need be, then small textures, then the level's own. Late answers for an earlier choice are ignored. */
  async function loadLeather() {
    const mine = ++ticket, B = cur, want = quality.level; let shown = false;
    const use = tex => { if (mine !== ticket) return false; setMats(tex); setKey = tex.key; trim([tex.key]); quality.pause(); need(); return shown = true; };
    for (const level of want === 'low' ? ['low'] : ['low', want]) {
      try { const tex = await loadSet(B.tex, level, R); if (mine !== ticket) return; use(tex); $('note').hidden = true; if (level === want) setTimeout(() => { if (mine === ticket) quality.check(); }, 80); }
      catch (e) { if (mine !== ticket) return; console.warn(e); if (!shown) { $('note').textContent = 'The leather texture did not load. Showing plain colour. Pick the bag again to retry.'; $('note').hidden = false; } return; }   // keep whatever is already showing
    }
  }
  chooseBag = () => { setMats(null); if (geoKey() !== shownKey) showGeometry(); else need(); loadLeather(); };

  // ---- quality ----
  function applyQuality() {
    const q = quality.settings; R.shadowMap.enabled = key.castShadow = rim.castShadow = cast.visible = q.shadows; rim.visible = q.rim; sc.environmentIntensity = q.rim ? .62 : .6; key.intensity = q.shadows ? 1.35 : q.rim ? 1.25 : 1.22;
    contact.material.opacity = q.shadows ? .8 : 1; $('q').value = quality.auto ? 'auto' : quality.level; const name = quality.level[0].toUpperCase() + quality.level.slice(1); $('qa').textContent = quality.auto ? `Auto: ${name}` : 'Auto';
    fitCanvas(); if (info) { if (geoKey() !== shownKey || stitches.isLineSegments !== (q.stitches === 'lines')) showGeometry(); loadLeather(); } need();
  }
  $('q').onchange = e => quality.set(e.target.value);

  // ---- canvas size: only touched when the window or the sharpness changes ----
  let ratio = 0; const setRatio = r => { r = Math.min(devicePixelRatio || 1, r) * (r === quality.settings.moving ? quality.scale : 1); if (Math.abs(r - ratio) > .01) { ratio = r; R.setPixelRatio(r); } };
  let vw = 0, vh = 0, vb = 0; function fitCanvas() {
    const w = innerWidth, h = innerHeight, small = matchMedia('(max-width:700px),(max-height:500px)').matches, b = small ? innerHeight - $('list').getBoundingClientRect().top + 4 : $('bar').offsetHeight;
    if (w === vw && h === vh && b === vb) return; setRatio(quality.settings.moving); vw = w; vh = h; vb = b; R.setSize(w, h); cam.aspect = w / Math.max(120, h - b); cam.setViewOffset(w, h - b, 0, 0, w, h); cam.updateProjectionMatrix();
    overlay.style.opacity = 0; need();
  }
  let resizing = 0; addEventListener('resize', () => { cancelAnimationFrame(resizing); resizing = requestAnimationFrame(fitCanvas); });

  // ---- camera moves ----
  let goal = null, spin = calm ? 0 : performance.now() + 7000; const mid = () => V(0, info.top * .47, 0), fit = () => Math.max(150, 150 / cam.aspect * (cam.aspect < .8 ? .8 : .98));
  const stop = () => { spin = 0; $('hint').hidden = true; need(); };
  function go(x, y, z, now) { const d = V(x, y, z).normalize(); if (now || calm) { ct.target.copy(mid()); cam.position.copy(ct.target).addScaledVector(d, fit()); goal = null; } else goal = { d, r: fit(), t: mid() }; need(); }
  const HOME = [-.55, .32, 1], F = { Front: [0, .02, 1], Back: [0, .02, -1], Right: [1, .02, 0], Left: [-1, .02, 0], Top: [0, 1, .001], Bottom: [0, -1, .001] }, face = { Front: '', Back: 'rotateY(180deg)', Right: 'rotateY(90deg)', Left: 'rotateY(-90deg)', Top: 'rotateX(90deg)', Bottom: 'rotateX(-90deg)' };
  for (const n in F) { const b = document.createElement('button'); b.textContent = n; b.style.transform = face[n] + ' translateZ(35px)'; b.onclick = () => go(...F[n]); $('cube').append(b); }
  $('home').onclick = () => go(...HOME); for (const i of ['cube', 'side']) $(i).addEventListener('click', stop); let held = false; ct.addEventListener('start', () => { goal = null; held = true; stop(); }); ct.addEventListener('end', () => { held = false; need(); }); ct.addEventListener('change', need);
  const turn = a => { const o = cam.position.clone().sub(ct.target).applyAxisAngle(V(0, 1, 0), a); goal = { d: o.clone().normalize(), r: o.length(), t: ct.target.clone() }; need(); }; $('tl').onclick = () => turn(-Math.PI / 6); $('tr').onclick = () => turn(Math.PI / 6);

  // ---- buttons ----
  const setSize = s => { size = s; pick(['sA', 'sB'], 's' + s); morph = null; showGeometry(); }; $('sA').onclick = () => setSize('A'); $('sB').onclick = () => setSize('B');
  const setUnit = u => { unit = u; pick(['cm', 'inch'], u === 'cm' ? 'cm' : 'inch'); drawDims(); need(); }; $('cm').onclick = () => setUnit('cm'); $('inch').onclick = () => setUnit('in');
  $('dim').onclick = () => { showD = !showD; dims.visible = plane.visible = showD; $('dim').setAttribute('aria-pressed', showD); need(); };
  for (const k of ['leather', 'plain', 'wire']) $(k).onclick = () => { look = k; pick(['leather', 'plain', 'wire'], k); paint(); need(); };
  // Opening or clipping the sides builds the end shape once and slides the points there, instead of rebuilding the bag every frame.
  let morph = null; const setClip = v => {
    stop(); pick(['shut', 'open'], v ? 'shut' : 'open'); if (v === clip) return; goal = { d: V(1, .12, .25).normalize(), r: cam.position.distanceTo(ct.target), t: ct.target.clone() };
    if (morph) endMorph(); const a = geometryFor(clip), b = geometryFor(v); clip = v; if (calm) { cam.position.copy(goal.t).addScaledVector(goal.d, goal.r); goal = null; return showGeometry(); }
    morph = { t: performance.now(), parts: [] }; for (const k in meshes) { const g = a.geometry[k].clone(); morph.parts.push([g, a.geometry[k], b.geometry[k]]); meshes[k].geometry = g; } need();
  };
  const endMorph = () => { for (const [g] of morph.parts) g.dispose(); morph = null; showGeometry(); };
  function stepMorph() { const k = Math.min(1, (performance.now() - morph.t) / 700), e = k * k * (3 - 2 * k); if (k === 1) return endMorph(); for (const [g, a, b] of morph.parts) for (const n of ['position', 'normal']) { const o = g.attributes[n], p = a.attributes[n].array, q = b.attributes[n].array; if (p.length !== q.length) continue; for (let i = 0; i < p.length; i++) o.array[i] = p[i] + (q[i] - p[i]) * e; o.needsUpdate = true; } R.shadowMap.needsUpdate = true; }
  $('shut').onclick = () => setClip(1); $('open').onclick = () => setClip(0);

  // ---- one frame ----
  const sp = new T.Spherical(), sg = new T.Spherical(), v = V(), q = new T.Quaternion(), mt = new T.Matrix4();
  function draw() { R.render(sc, cam); count.draws++; }
  /** Milliseconds this device needs for one frame at the current level. Reading a pixel back makes the graphics chip finish each frame first. */
  quality.measure = () => {
    if (lost || document.hidden) return 0; const gl = R.getContext(), px = new Uint8Array(4), one = () => { const t = performance.now(); R.render(sc, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
    const was = ratio; setRatio(quality.settings.moving); one(); let sum = 0, k = 0; while (k < 6 && sum < 90) { sum += one(); k++; }   // the first one also prepares the materials, so it does not count
    if (still) { setRatio(was); draw(); } else need(); quality.pause(); return sum / k;
  };
  function tick(now) {
    asked = false; if (lost || document.hidden) { quality.pause(); return; } let moving = held;
    if (goal) { ct.target.lerp(goal.t, .16); sp.setFromVector3(v.copy(cam.position).sub(ct.target)); sg.setFromVector3(goal.d); let dt = sg.theta - sp.theta; dt = Math.atan2(Math.sin(dt), Math.cos(dt)); sp.theta += dt * .16; sp.phi += (sg.phi - sp.phi) * .16; sp.radius += (goal.r - sp.radius) * .16; sp.makeSafe(); cam.position.setFromSpherical(sp).add(ct.target); if (Math.abs(dt) + Math.abs(sg.phi - sp.phi) < .002 && Math.abs(goal.r - sp.radius) < .1) goal = null; need(); moving = true; }
    if (spin) { if (now < spin) { ct.autoRotate = true; moving = true; need(); } else spin = 0; } if (!spin) ct.autoRotate = false;
    if (morph) { stepMorph(); need(); }
    if (ct.update()) moving = true;                        // true while a flick is still slowing down; its change event asks for the next frame
    const e = mt.makeRotationFromQuaternion(q.copy(cam.quaternion).invert()).elements, f = n => Math.abs(n) < 1e-5 ? 0 : n;
    $('cube').style.transform = `matrix3d(${[e[0], -e[1], e[2], 0, -e[4], e[5], -e[6], 0, e[8], -e[9], e[10], 0, 0, 0, 0, 1].map(f)})`;
    for (const g of dims.children) g.visible = g.userData.axis || Math.abs(v.copy(cam.position).sub(g.userData.m).normalize().dot(g.userData.d)) < .93;
    setRatio(quality.settings.moving); overlay.style.opacity = 0; quality.frame(moving); if (lost) return; draw(); panel?.();
    clearTimeout(rest); rest = setTimeout(settle, 160);
  }
  ct.autoRotateSpeed = -4;

  // ---- once the bag is still: one sharper picture. High then averages 32 pictures lit from slightly different spots for soft shadows, and stops. ----
  const overlay = cnv(1, 1); overlay.className = 'still'; $('v').append(overlay); const k0 = key.position.clone(), r0 = rim.position.clone(), SN = 32; let n = 0;
  const h2 = (i, b) => { let f = 1, r = 0; while (i) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  function settle() { if (asked || lost || document.hidden || held) return; quality.pause(); const own = devicePixelRatio || 1; setRatio(own <= quality.settings.still + .75 ? own : quality.settings.still); draw();   // the screen's own sharpness where possible: stretching the picture puts dotted rows in the fine grain
    still = true; n = 0; panel?.(); if (quality.settings.shadows) rest = setTimeout(refine, 60); }
  function refine() {
    if (!still || lost || document.hidden) return; const x = overlay.getContext('2d'), w = R.domElement.width, h = R.domElement.height; if (!n) { overlay.width = w; overlay.height = h; }
    const a = h2(n + 1, 2), b = h2(n + 1, 3), d = Math.sqrt(a) * 26, p = b * 6.2832, s = Math.sqrt(b) * .86, f = a * 6.2832, o = { ...cam.view };
    key.position.set(k0.x + d * Math.cos(p), k0.y + d * Math.sin(p) * .7, k0.z + d * Math.sin(p) * .7); rim.position.set(120 * s * Math.cos(f), 30 + 120 * Math.sqrt(1 - s * s), 120 * s * Math.sin(f));
    cam.setViewOffset(o.fullWidth, o.fullHeight, o.offsetX + h2(n + 1, 5) - .5, o.offsetY + h2(n + 1, 7) - .5, o.width, o.height); R.shadowMap.needsUpdate = true; draw(); cam.setViewOffset(o.fullWidth, o.fullHeight, o.offsetX, o.offsetY, o.width, o.height);
    x.globalAlpha = 1 / (n + 1); x.drawImage(R.domElement, 0, 0); key.position.copy(k0); rim.position.copy(r0); R.shadowMap.needsUpdate = true; if (++n === 4) overlay.style.opacity = 1; if (n < SN) rest = setTimeout(refine, 16);
  }
  document.addEventListener('visibilitychange', () => { quality.pause(); if (document.hidden) clearTimeout(rest); else need(); });

  // ---- lost graphics: wait for the browser to give them back, else switch to pictures ----
  let giveUp = 0; R.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; clearTimeout(rest); overlay.style.opacity = 0; $('note').textContent = 'The 3D view paused to free memory. Restarting it…'; $('note').hidden = false; giveUp = setTimeout(() => { lost = true; $('note').hidden = true; flatView('graphics were lost'); }, 5000); });
  R.domElement.addEventListener('webglcontextrestored', () => { if (document.body.classList.contains('flat')) return; clearTimeout(giveUp); lost = asked = false; $('note').hidden = true; if (quality.auto && quality.level !== 'low') { quality.failed.add(quality.level); quality.level = 'low'; } light(); applyQuality(); });

  // ---- first picture: plain colour straight away, leather as it arrives ----
  const forced = query.get('q'); if (['low', 'medium', 'high'].includes(forced)) { quality.auto = false; quality.level = forced; }
  let panel = null; setMats(null); geometryFor(); showGeometry(); applyQuality(); go(...HOME, true); $('msg').hidden = true; window.ready = true;
  if (query.has('perf')) import('./perf.js').then(m => { panel = m.default({ R, quality, stats, count, times: () => ({ geoMs, matMs }) }); need(); });
  window.cosmo = { view: (...a) => { stop(); go(...a, true); }, near: (at, dir, dist) => { stop(); goal = null; ct.target.set(...at); cam.position.copy(ct.target).addScaledVector(V(...dir).normalize(), dist); need(); }, quality, count, distance: () => cam.position.distanceTo(ct.target), info: () => ({ calls: R.info.render.calls, tris: R.info.render.triangles, lines: R.info.render.lines, ...R.info.memory, ratio, level: quality.level, still, n, setKey, geoMs }), renderer: R };
}
try { start(); } catch (e) { flatView(e); }
