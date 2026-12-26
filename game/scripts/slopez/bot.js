// A test driver: `slopez.bot = bot(1)` from the console rides by itself. Also used to check every run quickly.
import { clamp } from 'tandem';
export function bot(skill = 1, plan = {}) {
  let st = {}; return (r, dt) => {
    const o = { x: 0, y: 0.6, jump: false, jumpDown: false, trick: false, trickDown: false }; if (r.state === 'gate') { o.jumpDown = true; return o; } const v = r.speed, s = r.s, look = 6 + v * 0.75, feats = r.map.feats.filter(f => f.t !== 'roll' && f.t !== 'isle' && f.s + (f.L || 0) > s + 1).sort((a, b) => a.s - b.s), f = feats.find(f => f.s + (f.L || 0) - s < 90); let u = 0; if (f) { const same = feats.filter(k => k.s === f.s); u = (st.pick === f.s ? st.f : ((st.pick = f.s), (st.f = same[Math.floor((s * 7 + skill * 3) % same.length)] || same[0]))).u; }
    const isle = r.map.feats.find(f => f.t === 'isle' && f.s > s - 6 && f.s - s < 50); if (isle && Math.abs(u - isle.u) < isle.r + 1.5) u = isle.u + (isle.u > 0 ? -1 : 1) * (isle.r + 3); const tx = r.t.cx(s + look) + u, want = Math.atan2(-(tx - r.pos.x), look), vy = Math.atan2(-r.vel.x, -r.vel.z), e = Math.atan2(Math.sin(want - vy), Math.cos(want - vy));
    if (r.state === 'ground') { o.x = clamp(-e * 3.2, -1, 1); const k = r.t.lipOf(s, r.u) - s; o.jump = k < 11 && k > v * 0.05 + 0.3; st.did = false; if (v > (plan.max || 27)) o.y = -0.4; }
    else if (r.state === 'air') { const T = r.airtimeLeft(0); if (!st.did && r.air > 0.12) { st.did = true; st.n = (st.n || 0) + 1; st.spin = T > 1.1 ? (st.n % 3) - 1 : 0; if (T > 0.8) { r.pick = plan.trick ?? st.n % r.tricks.length; if (!r.tricks[r.pick].flip || T > (r.tricks[r.pick].need || 0.9) + 0.3) { o.trickDown = true; st.hold = 0.55 * T; } } } if (st.hold > 0) { st.hold -= dt; o.trick = true; } if (T > 0.55 && !r.auto) o.x = st.spin || 0; o.y = 0; }
    return o;
  };
}
