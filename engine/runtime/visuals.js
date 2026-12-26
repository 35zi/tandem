import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { withDefaults } from './schema.js';
import { makeMaterial } from './materials.js';
import { Emitter } from './particles.js';
import { clamp, fbm, lerp, seeded } from './util.js';

// ---- shared resources, freed when the last user is gone
const pool = new Map();
function take(key, make) { let e = pool.get(key); if (!e) pool.set(key, (e = { v: make(), n: 0 })); e.n++; return e.v; }
function give(key) { const e = pool.get(key); if (e && --e.n <= 0) { e.v.dispose(); pool.delete(key); } }

// ---- models
const models = new Map(), loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
export function loadModel(url) {
  if (!models.has(url)) { const m = { ready: null }; m.promise = loader.loadAsync(url).then(g => (m.ready = g)).catch(e => { models.delete(url); throw new Error(`Could not load model ${url.split('/assets/')[1] || url}: ${e.message}`); }); models.set(url, m); }
  return models.get(url).promise;
}
export const readyModel = url => models.get(url)?.ready;
export const forgetModels = () => models.clear();

function wedge(w, h, d) {
  const x = w / 2, y = h / 2, z = d / 2, q = [[-x, -y, z], [x, -y, z], [x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]], P = [], U = [];
  const quad = (a, b, c, e, uw, uh) => { for (const [i, u, v] of [[a, 0, 0], [b, 1, 0], [c, 1, 1], [a, 0, 0], [c, 1, 1], [e, 0, 1]]) { P.push(...q[i]); U.push(u * uw, v * uh); } };
  const tri = (a, b, c) => { for (const i of [a, b, c]) { P.push(...q[i]); U.push(q[i][2], q[i][1]); } };
  quad(0, 1, 5, 4, w, Math.hypot(h, d)); quad(2, 3, 4, 5, w, h); quad(3, 2, 1, 0, w, d); tri(1, 2, 5); tri(3, 0, 4);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.computeVertexNormals(); g.userData.metres = true; return g;
}
function shapeGeometry(d, ws) {
  const [x, y, z] = d.size, r = x / 2; let g;
  switch (d.shape) {
    case 'rounded': g = new RoundedBoxGeometry(x, y, z, 4, Math.min(x, y, z) * 0.16); break;
    case 'sphere': g = new THREE.SphereGeometry(0.5, 40, 24).scale(x, y, z); break;
    case 'cylinder': g = new THREE.CylinderGeometry(r, r, y, 40); break;
    case 'cone': g = new THREE.ConeGeometry(r, y, 40); break;
    case 'capsule': g = new THREE.CapsuleGeometry(r, Math.max(0.01, y - x), 8, 28); break;
    case 'plane': g = new THREE.PlaneGeometry(x, z).rotateX(-Math.PI / 2); break;
    case 'wedge': g = wedge(x, y, z); break;
    case 'torus': g = new THREE.TorusGeometry(r, Math.min(y, r) * 0.25, 18, 48); break;
    case 'crystal': g = new THREE.OctahedronGeometry(0.5, 0).scale(x, y, z); break;
    default: g = new THREE.BoxGeometry(x, y, z);
  }
  // Stretch texture coordinates to metres, so bricks stay brick-sized on any object.
  const uv = g.attributes.uv, n = g.attributes.normal, X = x * ws.x, Y = y * ws.y, Z = z * ws.z;
  for (let i = 0; i < uv.count; i++) {
    let u = uv.getX(i), v = uv.getY(i);
    if (g.userData.metres) { /* already in metres */ } else if (d.shape === 'plane') { u *= X; v *= Z; } else if (d.shape === 'box' || d.shape === 'rounded') { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); if (ay >= ax && ay >= az) { u *= X; v *= Z; } else if (ax >= az) { u *= Z; v *= Y; } else { u *= X; v *= Y; } }
    else if (d.shape === 'torus') { u *= X * 3.14; v *= Y; } else { u *= Math.max(1, Math.round((X * 3.14) / d.tile)) * d.tile; v *= Math.abs(n.getY(i)) > 0.99 && d.shape !== 'sphere' ? X : Y; }
    uv.setXY(i, u / d.tile, v / d.tile);
  }
  return g;
}

const shadows = (o, on) => o.traverse(m => { if (m.isMesh) { m.castShadow = on && !(m.material.transparent && m.material.opacity < 0.6); m.receiveShadow = true; } });

// ---- one builder per component. Each returns { obj, update?, dispose?, ... }
export const BUILD = {
  mesh(d, e) {
    const ws = e.obj.getWorldScale(new THREE.Vector3()), gk = 'g' + JSON.stringify([d.shape, d.size, d.tile, ws.toArray().map(v => +v.toFixed(3))]), mk = 'm' + JSON.stringify([d.material, d.color, d.roughness, d.metalness, d.glow, d.opacity, d.flat || d.shape === 'crystal']);
    const obj = new THREE.Mesh(take(gk, () => shapeGeometry(d, ws)), take(mk, () => makeMaterial({ ...d, flat: d.flat || d.shape === 'crystal' }))); shadows(obj, d.shadow);
    return { obj, dispose() { give(gk); if (obj.userData.own) obj.material.dispose(); give(mk); } };
  },
  model(d, e, game) {
    const obj = new THREE.Group(); obj.position.fromArray(d.offset); obj.scale.setScalar(d.scale); obj.rotation.y = d.turn * Math.PI / 180;
    const c = { obj, mixer: null, actions: {}, own: [], gone: false };
    const fill = g => {
      if (c.gone) return; const m = cloneSkinned(g.scene); obj.add(m); shadows(m, d.shadow);
      if (d.glow > 0 || d.tint !== '#ffffff') m.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); c.own.push(o.material); o.material.color.multiply(new THREE.Color(d.tint)); if (d.glow > 0) { o.material.emissive = new THREE.Color(d.tint); o.material.emissiveIntensity = d.glow; } } });
      if (g.animations.length) { c.mixer = new THREE.AnimationMixer(m); for (const a of g.animations) c.actions[a.name] = c.mixer.clipAction(a); if (d.anim) c.play(d.anim); }
      game.onVisual?.(e);
    };
    /** play('Run', {fade, loop, speed}) */
    c.play = (name, o = {}) => { const a = c.actions[name]; if (!a) { console.warn(`${e.name} has no animation "${name}". It has: ${Object.keys(c.actions).join(', ') || 'none'}`); return; } if (c.now === a) { a.timeScale = o.speed ?? 1; return a; } a.reset(); a.timeScale = o.speed ?? 1; if (o.loop === false) { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; } else a.setLoop(THREE.LoopRepeat); a.play(); if (c.now) a.crossFadeFrom(c.now, o.fade ?? 0.2); c.now = a; return a; };
    if (d.src) { const url = game.url('assets/' + d.src), r = readyModel(url); if (r) fill(r); else c.wait = loadModel(url).then(fill).catch(x => { console.error(x.message); if (!c.gone) obj.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#ff00c8', wireframe: true }))); }); }
    c.update = dt => c.mixer?.update(dt); c.dispose = () => { c.gone = true; c.own.forEach(m => m.dispose()); c.mixer?.stopAllAction(); }; return c;
  },
  light(d) {
    const l = d.type === 'spot' ? new THREE.SpotLight(d.color, d.power * 3, d.range, d.angle * Math.PI / 180, 0.4) : new THREE.PointLight(d.color, d.power, d.range);
    l.castShadow = d.shadow; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.002; const obj = new THREE.Group(); obj.add(l); if (d.type === 'spot') { l.target.position.set(0, 0, -1); obj.add(l.target); } return { obj, light: l, dispose: () => l.dispose() };
  },
  camera(d) { return { obj: null, cam: d }; },
  particles(d, e, game) { const em = new Emitter(d); if (d.local) e.obj.add(em.obj); else game.scene.add(em.obj); return { obj: null, emitter: em, emit: n => em.emit(n, d.local ? null : e.obj.matrixWorld), get on() { return em.on; }, set on(v) { em.on = v; }, update(dt) { em.update(dt, e.obj.matrixWorld); }, dispose: () => em.dispose(), sleep: v => { em.obj.visible = !v; } }; },
  sound(d, e, game) { let h; const c = { obj: null, start() { if (d.autoplay && d.src) c.play(); }, play() { h?.stop(); h = game.audio.play(d.src, { volume: d.volume, loop: d.loop, at: d.range > 0 ? e : null, range: d.range }); return h; }, stop: f => h?.stop(f), dispose: () => h?.stop(0.1) }; return c; },
  text(d) {
    const cv = document.createElement('canvas'), x = cv.getContext('2d'), F = '800 96px "Segoe UI", system-ui, sans-serif', lines = String(d.text).split('\n'); x.font = F; const w = Math.max(8, ...lines.map(l => x.measureText(l).width)) + 48, h = lines.length * 112 + 32; cv.width = w; cv.height = h; x.font = F; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = 18; x.strokeStyle = d.outline; x.fillStyle = d.color;
    lines.forEach((l, i) => { const y = 16 + 56 + i * 112; x.strokeText(l, w / 2, y); x.fillText(l, w / 2, y); });
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const W = (w / 112) * d.size, H = (h / 112) * d.size, k = 1 + d.glow; let obj;
    if (d.billboard) { obj = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); obj.scale.set(W, H, 1); } else obj = new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    obj.material.color.setScalar(k); return { obj, dispose() { t.dispose(); obj.material.dispose(); if (obj.isMesh) obj.geometry.dispose(); } };
  },
  terrain(d) {
    const n = Math.round(d.detail), S = d.size, step = S / n, H = new Float32Array((n + 1) * (n + 1)), half = S / 2;
    const raw = (x, z) => { const r = Math.hypot(x, z); let h = fbm(x / d.scale + 100, z / d.scale + 100, d.seed, Math.round(d.rough)); h = clamp((h - 0.25) * 1.7, 0, 1.2); h = h * h * d.height; if (d.flat > 0) h *= clamp((r - d.flat) / (d.flat * 0.8 + 6)) ** 1.4; if (d.island) { const k = clamp((r / half - 0.62) / 0.36); h = lerp(h + 1.6, -d.height * 0.35 - 4, k * k * (3 - 2 * k)); } return h; };
    const P = new Float32Array(H.length * 3), U = new Float32Array(H.length * 2), C = new Float32Array(H.length * 3), I = new Uint32Array(n * n * 6), g = new THREE.BufferGeometry();
    for (let j = 0, i = 0; j <= n; j++) for (let k = 0; k <= n; k++, i++) { const x = k * step - half, z = j * step - half; H[i] = raw(x, z); P[i * 3] = x; P[i * 3 + 1] = H[i]; P[i * 3 + 2] = z; U[i * 2] = x / 5; U[i * 2 + 1] = z / 5; }
    for (let j = 0, q = 0; j < n; j++) for (let k = 0; k < n; k++) { const a = j * (n + 1) + k, b = a + n + 1; I.set([a, b, a + 1, a + 1, b, b + 1], q); q += 6; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeVertexNormals();
    const col = ['low', 'mid', 'high', 'peak'].map(k => new THREE.Color(d[k])), c = new THREE.Color(), N = g.attributes.normal, sm = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
    for (let i = 0; i < H.length; i++) { const j = fbm(P[i * 3] / 9 + 50, P[i * 3 + 2] / 9 + 50, 7, 3) - 0.5, h = H[i], t = h / Math.max(1, d.height); c.copy(col[1]).multiplyScalar(0.9 + j * 0.5); if (d.island) c.lerp(col[0], 1 - sm(0.5, 1.5, h + j)); c.lerp(col[2], sm(0.82, 0.66, N.getY(i) + j * 0.12)); c.lerp(col[3], sm(0.72, 0.85, t + j * 0.2) * sm(0.5, 0.75, N.getY(i))); c.toArray(C, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(C, 3)); const base = makeMaterial(withDefaults('mesh', { material: 'grass' })); base.color.set('#ffffff'); base.vertexColors = true; base.normalScale.setScalar(0.7);
    const obj = new THREE.Mesh(g, base); obj.receiveShadow = true; obj.castShadow = true;
    /** Ground height at a spot, in the terrain's own space. */
    const heightAt = (x, z) => { const fx = clamp((x + half) / step, 0, n - 1e-4), fz = clamp((z + half) / step, 0, n - 1e-4), k = Math.floor(fx), j = Math.floor(fz), u = fx - k, v = fz - j, a = j * (n + 1) + k, h00 = H[a], h10 = H[a + 1], h01 = H[a + n + 1], h11 = H[a + n + 2]; return u + v < 1 ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v); };
    return { obj, heightAt, half, tri: { P, I }, dispose() { g.dispose(); base.dispose(); } };
  },
  water(d, e, game) {
    const g = new THREE.PlaneGeometry(d.size, d.size, 160, 160).rotateX(-Math.PI / 2), nm = makeMaterial(withDefaults('mesh', { material: 'snow' })), u = { uT: { value: 0 }, uW: { value: d.waves }, uDeep: { value: new THREE.Color(d.deep) } };
    const m = new THREE.MeshStandardMaterial({ color: d.color, roughness: 0.09, metalness: 0, transparent: true, opacity: d.opacity, normalMap: nm.normalMap, normalScale: new THREE.Vector2(0.55, 0.55) }); nm.dispose();
    m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
      s.vertexShader = 'uniform float uT, uW; varying vec2 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wp = modelMatrix * vec4(position, 1.); vW = wp.xz; transformed.y += uW * (sin(wp.x * .22 + uT * 1.1) * .5 + sin(wp.z * .31 + uT * .8 + wp.x * .1) * .35 + sin((wp.x - wp.z) * .55 + uT * 1.7) * .15);`);
      s.fragmentShader = 'uniform float uT; uniform vec3 uDeep; varying vec2 vW;\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', `
        vec2 w1 = texture2D(normalMap, vW * .055 + uT * vec2(.012, .008)).xy * 2. - 1., w2 = texture2D(normalMap, vW * .13 - uT * vec2(.017, -.011)).xy * 2. - 1.; vec2 ww = (w1 + w2) * normalScale; float fade = 1. / (1. + length(vViewPosition) * .012);
        normal = normalize((viewMatrix * vec4(normalize(vec3(ww.x * fade, 1., ww.y * fade)), 0.)).xyz);`).replace('#include <color_fragment>', `#include <color_fragment>
        float look = abs(normalize(vViewPosition).y); diffuseColor.rgb = mix(diffuseColor.rgb, uDeep, .45 + .4 * look);`); };
    const obj = new THREE.Mesh(g, m); obj.receiveShadow = true; return { obj, update: dt => { u.uT.value += dt * d.speed; }, dispose() { g.dispose(); m.dispose(); } };
  },
  scatter(d, e, game) { const c = { obj: new THREE.Group(), late: true, own: [] }; c.obj.raycast = () => {}; const time = { value: 0 };
    c.fill = () => {
      c.clear(); const rnd = seeded(d.seed), at = [], ground = d.on && game.entities.get(d.on), ter = ground?.parts.terrain, M = new THREE.Matrix4(), inv = e.obj.matrixWorld.clone().invert(), p = new THREE.Vector3(), nn = new THREE.Vector3(), ray = new THREE.Raycaster(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), maxT = Math.cos(d.maxSlope * Math.PI / 180);
      const tm = ter && ground.obj.matrixWorld, ti = ter && tm.clone().invert();
      for (let i = 0; i < d.count; i++) {
        let x = (rnd() - 0.5) * d.area[0], z = (rnd() - 0.5) * d.area[2]; const turn = rnd() * 6.2832, k = lerp(d.min, d.max, rnd()), shade = rnd(); if (d.round && (x / d.area[0]) ** 2 + (z / d.area[2]) ** 2 > 0.25) continue; if (Math.hypot(x, z) < d.clear) continue;
        p.set(x, 0, z).applyMatrix4(e.obj.matrixWorld); nn.set(0, 1, 0);
        if (ter) { const l = p.clone().applyMatrix4(ti); if (Math.abs(l.x) > ter.half || Math.abs(l.z) > ter.half) continue; const h = ter.heightAt(l.x, l.z); nn.set(h - ter.heightAt(l.x + 0.5, l.z), 0.5, h - ter.heightAt(l.x, l.z + 0.5)).normalize(); l.y = h; p.copy(l.applyMatrix4(tm)); }
        else if (ground) { ray.set(p.clone().setY(5000), new THREE.Vector3(0, -1, 0)); const hit = ray.intersectObject(ground.obj, true)[0]; if (!hit) continue; p.copy(hit.point); nn.copy(hit.face.normal).transformDirection(hit.object.matrixWorld); }
        if (nn.y < maxT || p.y < d.minY) continue;
        q.setFromUnitVectors(up, nn.lerp(up, d.kind === 'grass' ? 0.2 : 0.8).normalize()); q.multiply(new THREE.Quaternion().setFromAxisAngle(up, turn)); at.push([M.compose(p, q, new THREE.Vector3(k, k * (d.kind === 'grass' ? 0.8 + shade * 0.5 : 1), k)).clone().premultiply(inv), shade]);
      }
      const add = (g, m, own, local) => { if (!at.length) return; const im = new THREE.InstancedMesh(g, m, at.length), a = new THREE.Color(d.color), b = new THREE.Color(d.color2), cc = new THREE.Color(), T = new THREE.Matrix4(); at.forEach(([mx, s], i) => { im.setMatrixAt(i, local ? T.multiplyMatrices(mx, local) : mx); if (d.kind !== 'model') im.setColorAt(i, cc.copy(a).lerp(b, s)); }); im.castShadow = d.shadow; im.receiveShadow = true; im.raycast = () => {}; c.obj.add(im); c.own.push(im); if (own) c.own.push(g, m); };
      if (d.kind === 'grass') {
        const P = [], C = [], N = [], r2 = seeded(3); for (let b = 0; b < 7; b++) { const a = r2() * 6.28, ox = (r2() - 0.5) * 0.34, oz = (r2() - 0.5) * 0.34, w = 0.035 + r2() * 0.025, h = 0.38 + r2() * 0.3, lean = 0.08 + r2() * 0.18, cx = Math.cos(a), sx = Math.sin(a), pt = (s, y, l) => [ox + cx * s - sx * l, y, oz + sx * s + cx * l], A = pt(-w, 0, 0), B = pt(w, 0, 0), D = pt(-w * 0.75, h * 0.55, lean * 0.35), E = pt(w * 0.75, h * 0.55, lean * 0.35), T = pt(0, h, lean); for (const [v, k] of [[A, 0.42], [B, 0.42], [E, 0.85], [A, 0.42], [E, 0.85], [D, 0.85], [D, 0.85], [E, 0.85], [T, 1.25]]) { P.push(...v); C.push(k, k, k * 0.9); N.push(0, 1, 0); } }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
        const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.8 });
        m.onBeforeCompile = s => { s.uniforms.uT = time; s.uniforms.uWind = { value: d.wind }; s.vertexShader = 'uniform float uT, uWind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          vec4 gw = modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.); float gb = position.y * position.y * uWind * 1.6; transformed.x += gb * (sin(uT * 1.7 + gw.x * .35 + gw.z * .2) + .4 * sin(uT * 4.3 + gw.x * 1.7)); transformed.z += gb * .6 * sin(uT * 1.3 + gw.z * .4);`); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/gl_FrontFacing \? 1\.0 : - 1\.0/, '1.0')); };
        add(g, m, true);
      } else if (d.kind === 'mesh') { add(shapeGeometry(withDefaults('mesh', { shape: d.shape }), new THREE.Vector3(1, 1, 1)).translate(0, 0.35, 0), new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }), true); }
      else if (d.src) { const url = game.url('assets/' + d.src), put = g => { g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (o.isMesh) add(o.geometry, o.material, false, o.matrixWorld); }); }; const r = readyModel(url); if (r) put(r); else c.wait = loadModel(url).then(g => { if (!c.gone) put(g); }).catch(x => console.error(x.message)); }
    };
    c.clear = () => { c.own.forEach(o => o.dispose()); c.own = []; c.obj.clear(); }; c.update = dt => { time.value += dt; }; c.dispose = () => { c.gone = true; c.clear(); }; return c;
  },
};
