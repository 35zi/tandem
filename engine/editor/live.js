// Working together live: every edit and every camera is sent as it happens. Git still does the saving.
import { THREE, same } from 'tandem';
import { Net, hash, newKey, keyId } from './net.js';

const plain = v => v && typeof v === 'object' && !Array.isArray(v), COLORS = ['#ff4545', '#3b8cff', '#3ecf6b', '#ffb52e', '#b678ff'];
/** Changes from a to b as [path, value], or [path] for something removed. */
export function delta(a, b, path = [], out = []) { if (a === b) return out; if (!plain(a) || !plain(b)) { if (!same(a, b)) out.push([path, structuredClone(b)]); return out; } for (const k in b) if (!(k in a)) { if (b[k] !== undefined) out.push([[...path, k], structuredClone(b[k])]); } else delta(a[k], b[k], [...path, k], out); for (const k in a) if (!(k in b) || b[k] === undefined) out.push([[...path, k]]); return out; }
/** Puts such changes on top of an object. Only the touched branches are new, so the scene sees what changed. */
export function applyOps(obj, ops) { for (const [path, ...v] of ops) { if (!path.length || path.includes('__proto__')) continue; obj = { ...obj }; let o = obj; for (const k of path.slice(0, -1)) o = o[k] = plain(o[k]) ? { ...o[k] } : {}; const k = path[path.length - 1]; if (v.length) o[k] = structuredClone(v[0]); else delete o[k]; } return obj; }

export class Live {
  /** ed: what the editor offers, see the bottom of editor.js */
  constructor(ed) {
    this.ed = ed; this.net = null; this.sent = null; this.stamps = new Map(); this.clock = 0; this.pending = false; this.people = new Map(); this.ghost = /Headless/.test(navigator.userAgent); this.mouse = null; this.lastSend = 0; this.lastPose = 0; this.aimAt = 0; this.aim = new THREE.Vector3(); this.pose = ''; this.moved = '';
    this.group = new THREE.Group(); ed.over.add(this.group); this.ray = new THREE.Raycaster(); this.bar = document.createElement('div'); this.bar.id = 'people'; ed.host.append(this.bar);
    ed.canvas.addEventListener('pointermove', e => { const r = ed.canvas.getBoundingClientRect(); this.mouse = document.pointerLockElement ? null : new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2); }); ed.canvas.addEventListener('pointerleave', () => { this.mouse = null; });
    setInterval(() => this.tick(), 16); addEventListener('pagehide', () => this.net?.close());
  }
  stop() { const n = this.net; this.net = null; for (const w of this.people.values()) this.wipe(w); this.people.clear(); this.sent = null; this.draw(); n?.close(); }
  /** Goes online when live sync is on, offline when it is off. */
  async sync(s) {
    const want = s.auto && s.remote ? s.remote.replace(/\.git$/, '').toLowerCase() + '|' + s.name : ''; if (want === this.want) return; this.want = want; this.stop(); if (!want) return;
    try {
      let jwk = await this.ed.api('livekey'); if (!jwk.d) jwk = await this.ed.api('livekey', { key: await newKey() }); const id = await keyId(jwk); if (this.want !== want) return;
      const me = { id, name: s.name, x: jwk.x, y: jwk.y }, file = `talk/live-${id}.json`, now = await fetch('/game/' + file).then(r => (r.ok ? r.json() : null)).catch(() => null); if (!same(now, me)) await this.ed.api('write', { path: file, text: JSON.stringify(me) });
      const room = (await hash('tandem live ' + want.split('|')[0])).slice(0, 32); if (this.want !== want) return; // the name was changed meanwhile
      this.net = new Net(room, id, jwk, { message: (p, m) => this.got(p, m), join: p => this.join(p), leave: p => this.leave(p), unknown: () => this.keys() }); await this.keys(true);
    } catch (e) { this.want = null; if (/unknown call/.test(e.message)) { if (!this.told) this.ed.note('Tandem was updated. Close this window and open Start.cmd again to see each other live.', 30); this.told = true; this.want = want; } else console.warn('Live link: ' + e.message); }
  }
  async keys(now) { if (!this.net || (!now && performance.now() - (this.asked || 0) < 5000)) return; this.asked = performance.now(); const list = (await this.ed.api('tree')).filter(f => /^talk\/live-[0-9a-f]{16}\.json$/.test(f.path)), out = []; for (const f of list) try { const k = await (await fetch('/game/' + f.path)).json(); if (k.id === f.path.slice(10, 26) && k.id === (await keyId(k))) out.push(k); } catch { /* half written */ } await this.net?.trust(out); }

  // ---- edits
  /** A new scene is open. */
  reset() { this.sent = null; this.stamps.clear(); if (this.people.size) this.sent = structuredClone(this.ed.data); this.pose = ''; }
  /** Something in the scene changed here. */
  touch() { this.pending = true; }
  flush() {
    this.pending = false; if (!this.sent || !this.net) return; const ops = delta(this.sent, this.ed.data); if (!ops.length) return; this.sent = applyOps(this.sent, ops); const c = ++this.clock; for (const [p] of ops) this.stamps.set(p.join('\n'), [c, this.net.key]); this.net.send({ t: 'edit', s: this.ed.scene, c, o: ops });
  }
  edit(p, m) {
    this.clock = Math.max(this.clock, m.c); if (m.s !== this.ed.scene || !this.sent) return; const want = new Set(), made = new Set(m.o.filter(o => o[0].length === 2 && o.length > 1).map(o => o[0][1]));
    // Both changed the same thing at the same moment: the later one counts, and both sides agree on which that is.
    const ops = m.o.filter(([path]) => { const k = path.join('\n'), old = this.stamps.get(k); if (old && (old[0] > m.c || (old[0] === m.c && old[1] > p.key))) return false; if (path[0] === 'entities' && path.length > 2 && !this.ed.data.entities[path[1]] && !made.has(path[1])) { want.add(path[1]); return false; } this.stamps.set(k, [m.c, p.key]); return true; });
    if (want.size) this.net.to(p, { t: 'want', s: m.s, ids: [...want] }); if (!ops.length) return; if (this.pending || this.ed.dragging) this.flush(); this.sent = applyOps(this.sent, ops); this.ed.applyRemote(ops);
  }
  got(p, m) {
    if (!this.net || !this.people.has(p.key)) return;
    if (m.t === 'edit') this.edit(p, m); else if (m.t === 'pull') this.ed.api('pull').catch(() => {});
    else if (m.t === 'want') { if (m.s === this.ed.scene) { const o = m.ids.filter(i => this.ed.data.entities[i]).map(i => [['entities', i], this.ed.data.entities[i]]); if (o.length) this.net.to(p, { t: 'edit', s: m.s, c: ++this.clock, o }); } }
    else if (m.t === 'pose') { const w = this.people.get(p.key); if (!w || m.n < w.n) return; w.n = m.n; w.ghost = m.g; w.scene = m.s; w.play = m.play; w.sel = m.sel || []; w.to.fromArray(m.p); w.toQ.fromArray(m.q); w.toAim.fromArray(m.a); if (!w.placed) { w.placed = true; w.at.copy(w.to); w.quat.copy(w.toQ); w.aim.copy(w.toAim); } if (w.shown !== `${m.g}${m.s}${m.play}`) { w.shown = `${m.g}${m.s}${m.play}`; this.draw(); } }
  }
  /** Tell the others that something new is on GitHub. */
  pushed() { this.net?.send({ t: 'pull' }); }

  // ---- people
  join(p) { if (!this.people.size) this.sent = structuredClone(this.ed.data); const w = { p, n: -1, sel: [], at: new THREE.Vector3(), to: new THREE.Vector3(), quat: new THREE.Quaternion(), toQ: new THREE.Quaternion(), aim: new THREE.Vector3(), toAim: new THREE.Vector3(), ghost: true }; this.people.set(p.key, w); this.pose = ''; this.draw(); }
  leave(p) { const w = this.people.get(p.key); if (!w) return; this.people.delete(p.key); if (!w.ghost) this.ed.note(`${w.p.name} left`); this.wipe(w); if (!this.people.size) this.sent = null; this.draw(); }
  wipe(w) { w.obj?.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); w.obj?.removeFromParent(); w.obj = null; }
  color(key) { return COLORS[[this.net.key, ...[...this.people.values()].filter(w => !w.ghost || w.p.key === key).map(w => w.p.key)].sort().indexOf(key) % COLORS.length]; }
  draw() {
    if (!this.net) { this.bar.replaceChildren(); return; }
    const seen = [...this.people.values()].filter(w => !w.ghost), chip = (color, text, title, click) => { const b = document.createElement('button'), i = document.createElement('i'); i.style.background = color; b.append(i, text); b.title = title; if (click) b.onclick = click; else b.disabled = true; return b; };
    this.bar.replaceChildren(...(seen.length ? [chip(this.color(this.net.key), 'You', 'Your color')] : []), ...seen.map(w => chip(this.color(w.p.key), `${w.p.name}${w.play ? ' (playing)' : w.scene !== this.ed.scene ? ` (in ${w.scene})` : ''}`, `Go to ${w.p.name}`, () => { if (w.scene === this.ed.scene) this.ed.lookAt(w.to, w.toAim); })));
    for (const w of this.people.values()) { const c = this.color(w.p.key), show = !w.ghost && w.scene === this.ed.scene; if (w.obj && (!show || w.color !== c || w.label !== w.p.name)) this.wipe(w); if (show && !w.obj) this.build(w, c); }
  }
  build(w, color) {
    const mat = (o = {}) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...o }), mesh = (g, m, n = 0) => { const x = new THREE.Mesh(g, m); x.renderOrder = n; return x; }; w.color = color; w.label = w.p.name; w.obj = new THREE.Group(); w.head = new THREE.Group();
    w.head.add(mesh(new THREE.SphereGeometry(0.33, 24, 16), mat({ color: '#ffffff', side: THREE.BackSide })), mesh(new THREE.SphereGeometry(0.28, 24, 16), mat(), 1), mesh(new THREE.ConeGeometry(0.17, 0.42, 20).rotateX(-Math.PI / 2).translate(0, 0, -0.52), mat(), 1));
    w.beam = mesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2), mat({ transparent: true, opacity: 0.55, depthWrite: false }), 2); w.dot = mesh(new THREE.SphereGeometry(1, 16, 12), mat(), 3); w.ring = mesh(new THREE.SphereGeometry(1.35, 16, 12), mat({ color: '#ffffff', side: THREE.BackSide }), 2);
    const cv = document.createElement('canvas'), x = cv.getContext('2d'), font = '600 40px "Segoe UI",sans-serif'; x.font = font; cv.width = Math.ceil(Math.min(600, x.measureText(w.label).width)) + 44; cv.height = 64; x.font = font; x.fillStyle = color; x.beginPath(); x.roundRect(0, 0, cv.width, 64, 14); x.fill(); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(w.label, 22, 33, 600);
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; w.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map, sizeAttenuation: false, depthTest: false, toneMapped: false })); w.tag.scale.set((0.036 * cv.width) / 64, 0.036, 1); w.tag.center.set(0.5, -0.9); w.tag.renderOrder = 5;
    w.boxes = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color, toneMapped: false })); w.boxes.frustumCulled = false; w.obj.add(w.head, w.beam, w.dot, w.ring, w.tag, w.boxes); this.group.add(w.obj);
  }
  /** Moves the heads. Runs with every picture. */
  frame(dt, cam) {
    const k = 1 - Math.exp(-18 * dt), eye = new THREE.Vector3(); cam?.getWorldPosition(eye);
    for (const w of this.people.values()) {
      if (!w.obj) continue; if (w.at.distanceTo(w.to) > 60) w.at.copy(w.to); w.at.lerp(w.to, k); w.quat.slerp(w.toQ, k); w.aim.lerp(w.toAim, Math.min(1, k * 1.4));
      const far = eye.distanceTo(w.at), size = Math.max(1, far * 0.035); w.head.position.copy(w.at); w.head.quaternion.copy(w.quat); w.head.scale.setScalar(size); w.head.visible = w.tag.visible = far > 0.9; w.tag.position.copy(w.at);
      const d = Math.max(0.05, eye.distanceTo(w.aim) * 0.0085); w.dot.position.copy(w.aim); w.dot.scale.setScalar(d); w.ring.position.copy(w.aim); w.ring.scale.setScalar(d); w.dot.visible = w.ring.visible = w.beam.visible = !w.play && far > 0.9;
      const mid = Math.min(far, eye.distanceTo(w.aim)); w.beam.position.copy(w.at); w.beam.lookAt(w.aim); const r = Math.max(0.006, mid * 0.0016); w.beam.scale.set(r, r, Math.max(0.01, w.at.distanceTo(w.aim)));
      if ((w.boxT = (w.boxT || 0) - dt) <= 0) { w.boxT = 0.08; const pts = []; if (!this.ed.run) for (const id of w.sel.slice(0, 12)) { const o = this.ed.edit.entities.get(id)?.obj; if (!o) continue; const b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) continue; b.expandByScalar(0.04); const c = i => [i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z]; for (let i = 0; i < 8; i++) for (const s of [1, 2, 4]) if (!(i & s)) pts.push(...c(i), ...c(i | s)); } w.boxes.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); w.boxes.visible = pts.length > 0; }
    }
  }
  tick() {
    if (!this.net || !this.people.size || !this.ed.edit?.scene) return; const now = performance.now(), slow = [...this.people.values()].some(w => !w.p.direct);
    if ((this.pending || this.ed.dragging) && now - this.lastSend > (slow ? 90 : 30)) { this.lastSend = now; this.flush(); }
    if (now - this.lastPose < (slow ? 110 : 33)) return; this.lastPose = now; const run = this.ed.run, cam = run ? run._cam : this.ed.cam; if (!cam) return; const p = cam.getWorldPosition(new THREE.Vector3()), q = cam.getWorldQuaternion(new THREE.Quaternion()), n3 = v => v.toArray().map(x => +x.toFixed(3));
    const m = this.mouse && !this.ed.flying && !run ? this.mouse : new THREE.Vector2(), key = [n3(p), n3(q), m.x, m.y].join();
    if (key !== this.moved && now > this.aimAt) { this.moved = key; this.ray.setFromCamera(m, cam); const t0 = performance.now(); let hit = null; if (!run) hit = this.ray.intersectObject(this.ed.edit.scene, true).find(h => { if (!h.object.isMesh) return false; for (let o = h.object; o; o = o.parent) if (!o.visible) return false; return true; }); if (hit) this.aim.copy(hit.point); else this.ray.ray.at(14, this.aim); this.aimAt = performance.now() + (performance.now() - t0) * 6; } // a heavy scene is looked through less often
    const body = { p: n3(p), q: n3(q), a: n3(this.aim), s: this.ed.scene, sel: this.ed.selected.slice(0, 12), play: !!run, g: this.ghost }, s = JSON.stringify(body); if (s === this.pose && now - (this.beat || 0) < 1000) return; this.pose = s; this.beat = now; this.net.send({ t: 'pose', n: Math.round(now * 10), ...body }, true);
  }
  status() { return { on: !!this.net, relays: this.net?.relays.filter(r => r.up).length || 0, people: [...this.people.values()].map(w => ({ name: w.p.name, link: w.p.direct ? 'direct' : 'relay', ms: w.p.ms, scene: w.scene, background: w.ghost })) }; }
}
