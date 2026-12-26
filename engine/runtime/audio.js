// Sound files, 3D sound, music, and built-in effects made on the spot ("sfx:coin").
let ctx, master;
const buffers = new Map();
export function audioContext() {
  if (!ctx) { ctx = new AudioContext(); master = ctx.createDynamicsCompressor(); master.connect(ctx.destination); }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
addEventListener('pointerdown', () => ctx && ctx.resume(), { passive: true });

// wave, start Hz, end Hz, seconds, volume, noise amount, extra
const SFX = {
  jump: { w: 'square', f: [220, 560], t: 0.18, v: 0.16 }, double: { w: 'square', f: [380, 900], t: 0.18, v: 0.15 }, land: { w: 'sine', f: [150, 50], t: 0.12, v: 0.5, n: 0.12 },
  coin: { seq: [[988, 0.07], [1319, 0.3]], w: 'square', v: 0.12 }, gem: { seq: [[784, 0.06], [1047, 0.06], [1568, 0.35]], w: 'triangle', v: 0.32 }, powerup: { seq: [[392, 0.07], [523, 0.07], [659, 0.07], [784, 0.07], [1047, 0.3]], w: 'square', v: 0.12 },
  win: { seq: [[523, 0.12], [659, 0.12], [784, 0.12], [1047, 0.18], [784, 0.1], [1047, 0.6]], w: 'triangle', v: 0.35 }, lose: { seq: [[392, 0.18], [330, 0.18], [262, 0.18], [196, 0.55]], w: 'triangle', v: 0.35 },
  hit: { w: 'square', f: [320, 80], t: 0.12, v: 0.2, n: 0.35 }, hurt: { w: 'sawtooth', f: [440, 110], t: 0.28, v: 0.2, n: 0.1 }, explosion: { w: 'sine', f: [120, 28], t: 0.9, v: 0.8, n: 0.7, lp: 900 },
  laser: { w: 'sawtooth', f: [1400, 180], t: 0.2, v: 0.14 }, dash: { w: 'sine', f: [500, 180], t: 0.25, v: 0.1, n: 0.35, lp: 2600 }, spring: { w: 'sine', f: [180, 980], t: 0.35, v: 0.35 }, step: { w: 'sine', f: [120, 70], t: 0.05, v: 0.12, n: 0.07, lp: 1200 },
  click: { w: 'sine', f: [900, 600], t: 0.05, v: 0.2 }, checkpoint: { seq: [[659, 0.1], [988, 0.35]], w: 'triangle', v: 0.35 }, splash: { w: 'sine', f: [300, 90], t: 0.6, v: 0.15, n: 0.5, lp: 1600 },
};
let noiseBuf;
function synth(name, out, pitch) {
  const s = SFX[name]; if (!s) throw new Error(`No built-in sound "sfx:${name}". There are: ${Object.keys(SFX).join(', ')}`);
  const t0 = ctx.currentTime, nodes = [];
  const tone = (f0, f1, at, len) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = s.w; o.frequency.setValueAtTime(f0 * pitch, at); o.frequency.exponentialRampToValueAtTime(f1 * pitch, at + len); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(s.v, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + len); o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.02); nodes.push(o); };
  let len = s.t;
  if (s.seq) { let at = t0; for (const [f, l] of s.seq) { tone(f, f, at, l + 0.08); at += l; } len = at - t0 + 0.1; } else tone(s.f[0], s.f[1], t0, s.t);
  if (s.n) {
    if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const b = ctx.createBufferSource(), g = ctx.createGain(), l = ctx.createBiquadFilter(); b.buffer = noiseBuf; b.loop = true; l.frequency.setValueAtTime(s.lp || 5000, t0); l.frequency.exponentialRampToValueAtTime(120, t0 + s.t); g.gain.setValueAtTime(s.n, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + s.t); b.connect(l).connect(g).connect(out); b.start(t0); b.stop(t0 + s.t); nodes.push(b);
  }
  return { len, stop: () => nodes.forEach(n => { try { n.stop(); } catch {} }) };
}

export class Audio {
  constructor(base) { this.base = base; this.live = new Set(); this.out = null; this.volume = 1; this._music = null; }
  _bus() { audioContext(); if (!this.out) { this.out = ctx.createGain(); this.out.gain.value = this.volume; this.out.connect(master); } return this.out; }
  setVolume(v) { this.volume = v; if (this.out) this.out.gain.value = v; }
  async load(src) {
    audioContext(); const url = this.base + 'assets/' + src;
    if (!buffers.has(url)) buffers.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(`Sound not found: assets/${src}`); return r.arrayBuffer(); }).then(b => ctx.decodeAudioData(b)));
    return buffers.get(url);
  }
  /** play('sfx:coin') or play('music/a.mp3', {volume, pitch, loop, at: entity or vector, range}). Returns {stop, volume}. */
  play(src, o = {}) {
    const bus = this._bus(), g = ctx.createGain(); g.gain.value = o.volume ?? 1;
    let pan = null, dead = false, stop = () => {};
    if (o.at) { pan = ctx.createPanner(); pan.panningModel = 'HRTF'; pan.distanceModel = 'linear'; pan.maxDistance = o.range || 25; pan.refDistance = Math.min(2, pan.maxDistance / 4); g.connect(pan).connect(bus); } else g.connect(bus);
    const h = { gain: g, pan, at: o.at, stop: (fade = 0) => { if (dead) return; dead = true; this.live.delete(h); g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3 + 0.01); setTimeout(() => { stop(); g.disconnect(); }, fade * 1000 + 80); }, set volume(v) { g.gain.setTargetAtTime(v, ctx.currentTime, 0.02); } };
    this.live.add(h); this._place(h);
    const pitch = o.pitch ?? 1;
    if (src.startsWith('sfx:')) { const s = synth(src.slice(4), g, pitch); stop = s.stop; setTimeout(() => this.live.delete(h), s.len * 1000 + 200); }
    else this.load(src).then(buf => { if (dead) return; const n = ctx.createBufferSource(); n.buffer = buf; n.loop = !!o.loop; n.playbackRate.value = pitch; n.connect(g); n.start(); stop = () => n.stop(); n.onended = () => this.live.delete(h); }).catch(e => console.error(e.message));
    return h;
  }
  /** One song at a time, with a soft change between them. music(null) stops. */
  music(src, o = {}) { this._music?.stop(o.fade ?? 1); this._music = src ? this.play(src, { loop: true, volume: 0.5, ...o }) : null; return this._music; }
  _place(h) { if (h.pan && h.at) { const p = h.at.isVector3 ? h.at : h.at.worldPosition; if (p) { h.pan.positionX.value = p.x; h.pan.positionY.value = p.y; h.pan.positionZ.value = p.z; } } }
  _update(cam) {
    if (!ctx || !this.live.size) return; const e = cam.matrixWorld.elements, l = ctx.listener;
    l.positionX.value = e[12]; l.positionY.value = e[13]; l.positionZ.value = e[14]; l.forwardX.value = -e[8]; l.forwardY.value = -e[9]; l.forwardZ.value = -e[10]; l.upX.value = e[4]; l.upY.value = e[5]; l.upZ.value = e[6];
    for (const h of this.live) this._place(h);
  }
  pause(on) { if (ctx && this.out) this.out.gain.setTargetAtTime(on ? 0 : this.volume, ctx.currentTime, 0.05); }
  dispose() { for (const h of [...this.live]) h.stop(); this.out?.disconnect(); this.out = null; }
}
