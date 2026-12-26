// The live link between two editors. Direct (WebRTC) when the networks allow it, else through public relays.
// The relays are open to everyone, so every message is encrypted for one receiver. The public keys are files in
// game/talk/live-*.json: only people who may push to the project can add one, and that is what makes a sender trusted.
const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'], STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
const utf = new TextEncoder(), txt = new TextDecoder(), hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const b64 = u => { let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s); }, unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', utf.encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const EC = { name: 'ECDH', namedCurve: 'P-256' };
export const newKey = async () => crypto.subtle.exportKey('jwk', (await crypto.subtle.generateKey(EC, true, ['deriveBits'])).privateKey);
export const keyId = async k => (await hash(k.x + '.' + k.y)).slice(0, 16);

/** The small part of MQTT 3.1.1 that is needed: connect, subscribe to one topic, publish without receipts. */
class Relay {
  constructor(url, topic, got) { this.url = url; this.topic = topic; this.got = got; this.wait = 1000; this.open(); }
  str(s) { const b = utf.encode(s); return [b.length >> 8, b.length & 255, ...b]; }
  packet(type, body) { const len = []; let n = body.length; do { len.push((n % 128) | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n); const out = new Uint8Array(1 + len.length + body.length); out[0] = type; out.set(len, 1); out.set(body, 1 + len.length); this.ws.send(out); }
  open() {
    this.up = false; let buf = new Uint8Array(0); const ws = (this.ws = new WebSocket(this.url, 'mqtt')); ws.binaryType = 'arraybuffer';
    ws.onopen = () => this.packet(0x10, [...this.str('MQTT'), 4, 2, 0, 40, ...this.str('t' + hex(10))]);
    ws.onmessage = ev => {
      const more = new Uint8Array(ev.data), all = new Uint8Array(buf.length + more.length); all.set(buf); all.set(more, buf.length); buf = all;
      for (;;) {
        let i = 1, len = 0, k = 1, b; if (buf.length < 2) return; do { if (i >= buf.length) return; b = buf[i++]; len += (b & 127) * k; k *= 128; } while (b & 128); if (buf.length < i + len) return;
        const type = buf[0] >> 4, body = buf.slice(i, i + len); buf = buf.slice(i + len);
        if (type === 2) { if (body[1]) { ws.close(); return; } this.packet(0x82, [0, 1, ...this.str(this.topic), 0]); } if (type === 9) { this.up = true; this.wait = 1000; }
        if (type === 3) { const t = (body[0] << 8) | body[1]; this.got(body.subarray(2 + t)); }
      }
    };
    clearInterval(this.beat); this.beat = setInterval(() => { if (ws.readyState === 1) this.packet(0xc0, []); }, 25000);
    ws.onclose = () => { this.up = false; clearInterval(this.beat); if (!this.dead) setTimeout(() => this.dead || this.open(), (this.wait = Math.min(30000, this.wait * 2))); };
  }
  send(topic, bytes) { if (this.up && this.ws.readyState === 1) { const t = this.str(topic), body = new Uint8Array(t.length + bytes.length); body.set(t); body.set(bytes, t.length); this.packet(0x30, body); } }
  close() { this.dead = true; this.ws.close(); }
}

export class Net {
  /** on: { message(peer, msg), join(peer), leave(peer), unknown() } */
  constructor(room, id, jwk, on) {
    this.id = id; this.sess = hex(4); this.key = id + this.sess; this.on = on; this.known = new Map(); this.peers = new Map(); this.seq = 0; this.base = `tandem/1/${room}/`; this.direct = !new URLSearchParams(location.search).has('relay');
    this.priv = crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d }, EC, false, ['deriveBits']);
    this.relays = RELAYS.map(u => new Relay(u, this.base + id, b => this.receive(b).catch(() => {}))); this.timer = setInterval(() => this.tick(), 1000);
  }
  /** keys: [{ id, name, x, y }] of everybody in the project. */
  async trust(keys) {
    for (const k of keys) { if (k.id === this.id) continue; const old = this.known.get(k.id); if (old) { old.name = k.name; continue; }
      const pub = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: k.x, y: k.y }, EC, false, []), bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, await this.priv, 256), hk = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
      this.known.set(k.id, { name: k.name, aes: await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: utf.encode('tandem live') }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) }); }
    for (const id of [...this.known.keys()]) if (!keys.some(k => k.id === id)) { this.known.delete(id); for (const p of [...this.peers.values()]) if (p.id === id) this.drop(p); }
    this.tick(true);
  }
  async relay(id, to, m) {
    const k = this.known.get(id); if (!k) return; const iv = crypto.getRandomValues(new Uint8Array(12)), n = ++this.seq, c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf.encode(this.id + id) }, k.aes, utf.encode(JSON.stringify({ s: this.sess, r: to, n, m }))));
    const out = utf.encode(JSON.stringify({ f: this.id, i: b64(iv), c: b64(c) })); for (const r of this.relays) r.send(this.base + id, out);
  }
  async receive(bytes) {
    if (this.over) return;
    const o = JSON.parse(txt.decode(bytes)), k = this.known.get(o.f); if (o.f === this.id) return; if (!k) { this.on.unknown(); return; }
    const d = JSON.parse(txt.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.i), additionalData: utf.encode(o.f + this.id) }, k.aes, unb64(o.c)))), key = o.f + d.s; if (this.over) return;
    // A hello may be an old recording. Everything else must name this very session, so recordings are worthless.
    if (d.r !== this.sess) { if (d.m.t === 'hello' && !(this.peers.get(key)?.live)) this.relay(o.f, d.s, { t: 'hi' }); return; }
    let p = this.peers.get(key); if (!p) this.peers.set(key, (p = { key, id: o.f, sess: d.s, live: false, had: new Set(), direct: false, ms: null }));
    if (p.had.has(d.n)) return; p.had.add(d.n); if (p.had.size > 2000) p.had = new Set([...p.had].slice(-500)); p.name = k.name; p.seen = performance.now();
    if (!p.live) { p.live = true; this.relay(p.id, p.sess, { t: 'hi' }); this.on.join(p); if (this.direct && this.key < p.key) this.call(p).catch(() => {}); }
    this.handle(p, d.m);
  }
  handle(p, m) {
    if (this.over) return;
    p.seen = performance.now();
    if (m.t === 'offer') this.answer(p, m.sdp).catch(() => {}); else if (m.t === 'answer') p.pc?.setRemoteDescription({ type: 'answer', sdp: m.sdp }).catch(() => {}); else if (m.t === 'ping') this.to(p, { t: 'pong', at: m.at }); else if (m.t === 'pong') p.ms = Math.round(performance.now() - m.at); else if (m.t === 'bye') this.drop(p); else if (m.t !== 'hi' && m.t !== 'hello') this.on.message(p, m);
  }
  link(p) {
    p.pc?.close(); if (this.over) throw new Error('closed'); const pc = (p.pc = new RTCPeerConnection({ iceServers: STUN })); p.direct = false; p.tried = performance.now();
    p.sure = pc.createDataChannel('sure', { negotiated: true, id: 0 }); p.fast = pc.createDataChannel('fast', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    for (const c of [p.sure, p.fast]) { c.onmessage = ev => { if (p.pc === pc && this.peers.get(p.key) === p) this.handle(p, JSON.parse(ev.data)); }; c.onopen = () => { if (p.pc === pc) { p.direct = p.sure.readyState === 'open' && p.fast.readyState === 'open'; if (p.direct) this.to(p, { t: 'ping', at: performance.now() }); } }; c.onclose = () => { if (p.pc === pc) { p.direct = false; p.seen = Math.min(p.seen, performance.now() - 5000); } }; }
    pc.onconnectionstatechange = () => { if (p.pc === pc && ['failed', 'disconnected', 'closed'].includes(pc.connectionState)) p.direct = false; }; return pc;
  }
  gathered(pc) { return new Promise(done => { if (pc.iceGatheringState === 'complete') return done(); setTimeout(done, 2500); pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') done(); }; }); }
  async call(p) { const pc = this.link(p); await pc.setLocalDescription(await pc.createOffer()); await this.gathered(pc); if (p.pc === pc) this.relay(p.id, p.sess, { t: 'offer', sdp: pc.localDescription.sdp }); }
  async answer(p, sdp) { if (!this.direct) return; const pc = this.link(p); await pc.setRemoteDescription({ type: 'offer', sdp }); await pc.setLocalDescription(await pc.createAnswer()); await this.gathered(pc); if (p.pc === pc) this.relay(p.id, p.sess, { t: 'answer', sdp: pc.localDescription.sdp }); }
  to(p, m, fast) { if (p.direct) { try { (fast ? p.fast : p.sure).send(JSON.stringify(m)); return; } catch { p.direct = false; } } this.relay(p.id, p.sess, m); }
  send(m, fast) { for (const p of this.peers.values()) if (p.live) this.to(p, m, fast); }
  get live() { return [...this.peers.values()].filter(p => p.live); }
  tick(now) {
    if (this.over) return;
    const t = performance.now(); this.n = (this.n || 0) + 1;
    for (const p of [...this.peers.values()]) { if (t - p.seen > 9000) this.drop(p); else if (p.live) { if (this.n % 3 === 0) this.to(p, { t: 'ping', at: t }); if (this.direct && !p.direct && this.key < p.key && t - p.tried > 20000) this.call(p).catch(() => {}); } }
    if (now || this.n % 3 === 0) for (const id of this.known.keys()) if (now || this.n % 9 === 0 || !this.live.some(p => p.id === id)) this.relay(id, null, { t: 'hello' });
  }
  drop(p) { if (!this.peers.delete(p.key)) return; const pc = p.pc; p.pc = null; p.direct = false; pc?.close(); if (p.live) this.on.leave(p); }
  close() { clearInterval(this.timer); this.send({ t: 'bye' }); this.over = true; const old = [...this.peers.values()]; this.peers.clear(); setTimeout(() => { for (const p of old) p.pc?.close(); this.relays.forEach(r => r.close()); }, 250); }
}
