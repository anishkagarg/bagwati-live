// Material manager: loads leather and suede texture sets, shares them between bags, and frees what is no longer used.
import * as T from 'three';
const CM = 48.48;              // bag.js: one unit of texture space, in cm
const meta = new Map();        // material id -> promise of metadata
const sets = new Map();        // "id/files" -> { promise, textures, used }
export const stats = { textureMs: 0, loaded: 0 };

export const getMeta = id => {
  if (!meta.has(id)) meta.set(id, fetch(`materials/${id}/metadata.json?v=${__VER__}`).then(r => { if (!r.ok) throw Error(`material ${id}: ${r.status}`); return r.json(); }).catch(e => { meta.delete(id); throw e; }));
  return meta.get(id);
};

async function loadTexture(url, color, repeat, anisotropy, centred) {
  const r = await fetch(url); if (!r.ok) throw Error(`${url}: ${r.status}`);
  // decoded off the main thread, without colour conversion, so normal and roughness numbers stay exact
  const image = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new T.Texture(image);
  // centred: the middle of the bag, at u = .5, falls on the edge of the tile
  t.flipY = false; t.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(...repeat); if (centred) t.offset.x = -.5 * repeat[0]; t.anisotropy = anisotropy; t.needsUpdate = true; stats.loaded++;
  return t;
}

/** Texture set for one material at one quality level. Repeat calls share the same textures. */
export async function loadSet(id, level, renderer) {
  const m = await getMeta(id), files = m.qualityLevels[level] ?? m.qualityLevels.low, key = `${id}/${files.normal}`;
  if (!sets.has(key)) {
    const t0 = performance.now(), rep = [CM / 100 / m.tileWidthMeters, CM / 100 / m.tileHeightMeters], an = Math.min(level === 'low' ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
    const jobs = ['baseColor', 'normal', 'roughness'].map(k => loadTexture(`materials/${id}/${files[k]}?v=${__VER__}`, k === 'baseColor', rep, an, m.centred));
    const entry = { textures: null, promise: Promise.all(jobs).then(([map, normalMap, roughnessMap]) => { stats.textureMs = performance.now() - t0; return entry.textures = { key, meta: m, map, normalMap, roughnessMap }; }) };
    entry.promise.catch(() => { sets.delete(key); for (const j of jobs) j.then(t => drop(t), () => {}); });   // one file failed: forget the set so it can be tried again
    sets.set(key, entry);
  }
  return sets.get(key).promise;
}
const drop = t => { t.dispose(); t.image?.close?.(); };

/** Keep the sets in `keep` plus the `spare` most recently used, dispose of the rest. */
export function trim(keep, spare = 1) {
  for (const k of keep) { const e = sets.get(k); if (e) { sets.delete(k); sets.set(k, e); } }
  const old = [...sets].filter(([k, e]) => e.textures && !keep.includes(k));
  for (const [k, e] of old.slice(0, Math.max(0, old.length - spare))) { sets.delete(k); for (const m of ['map', 'normalMap', 'roughnessMap']) drop(e.textures[m]); }
}

const rgb = c => new T.Color().setRGB(...c.map(v => v / 255), T.SRGBColorSpace);
/** The materials for one bag. `tex` is null before its textures arrive: the bag then shows in its plain colour. */
export function bagMaterials(B, tex, rich, shared, shine) {
  const m = tex?.meta, base = rgb(B.c), trim = new T.Color(B.s), croc = B.tex === 'croc', physical = rich && m && (m.clearcoat || m.sheen);
  const lift = m ? (255 / m.neutralBaseColor) ** 2.2 : 1, n = m?.normalScale ?? 1;
  const skin = side => {
    // clearcoat and sheen need the heavier material, so only High uses it; elsewhere a lower roughness stands in for the coat
    const o = { color: base.clone().multiplyScalar(lift), vertexColors: true, metalness: 0, side, roughness: m ? m.roughness : croc ? .4 : .7 };
    if (shine) Object.assign(o, { envMap: shine, envMapIntensity: croc ? .62 : .52 });
    if (tex) Object.assign(o, { map: tex.map, normalMap: tex.normalMap, normalScale: new T.Vector2(n, n), roughnessMap: tex.roughnessMap });
    if (!physical) return new T.MeshStandardMaterial(o);
    if (m.clearcoat) Object.assign(o, { clearcoat: m.clearcoat, clearcoatRoughness: .3, clearcoatNormalMap: tex.normalMap, clearcoatNormalScale: new T.Vector2(n * .7, n * .7) });
    if (m.sheen) Object.assign(o, { sheen: 1, sheenRoughness: .55, sheenColor: base.clone().lerp(new T.Color(1, 1, 1), .12).multiplyScalar(.6), envMapIntensity: .75 });
    return new T.MeshPhysicalMaterial(o);
  };
  const plain = (c, roughness = .3) => new T.MeshStandardMaterial({ color: c, roughness, metalness: 0, side: T.DoubleSide, vertexColors: true, ...(shine && { envMap: shine, envMapIntensity: .62 }) });
  const body = skin(T.FrontSide), both = croc ? plain(trim) : skin(T.DoubleSide);     // only Plum has smooth trim, the others are one leather all over
  const calm = both.clone(); if (!croc) calm.normalScale.multiplyScalar(.3);               // the charm is pressed flat, so its grain is much softer
  const lining = c => new T.MeshStandardMaterial({ color: c, roughness: .95, side: T.BackSide, vertexColors: true }), lc = B.lining ? rgb(B.lining) : new T.Color(0x0d0b0c), l2 = lining(lc); l2.side = T.DoubleSide;
  return { ...shared, leather: body, leatherPlain: body, smooth: both, base: croc ? plain(trim.clone().multiplyScalar(.7)) : both, charm: B.charm ? plain(rgb(B.charm), .45) : calm, lining: lining(lc), lining2: l2,
    stitch: new T.MeshStandardMaterial({ color: croc ? trim.clone().lerp(new T.Color(1, .8, .8), .13) : trim.clone().multiplyScalar(.6), roughness: .8 }) };
}
/** Free a bag's materials. Textures belong to the cache above and are left alone. */
export const freeMaterials = (mats, shared) => { for (const m of new Set(Object.values(mats))) if (!Object.values(shared).includes(m)) m.dispose(); };
