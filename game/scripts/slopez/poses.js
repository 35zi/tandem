// Standing still in the lobby.
import { THREE, clamp } from 'tandem';
const E = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
/** o = where, turn = which way it faces, hype 0..1 = arms up when a new skin is chosen */
export function idle(c, t, gear, o = new THREE.Vector3(), turn = 0, hype = 0) {
  const p = c.pose, b = Math.sin(t * 1.9) * 0.006, sw = Math.sin(t * 0.55), R = E(0, turn, 0), at = (v, x, y, z) => v.set(x, y, z).applyQuaternion(R).add(o), k = hype * hype * (3 - 2 * hype);
  at(p.foot[0], 0.172, 0.135, -0.02); at(p.foot[1], -0.165, 0.135, 0.06); p.qF[0].copy(R).multiply(E(0, -0.38, 0)); p.qF[1].copy(R).multiply(E(0, 0.34, 0));
  at(p.pel, -0.035 + sw * 0.018, 0.905 + b - k * 0.03, 0.02); p.qP.copy(R).multiply(E(-0.03, 0.07, 0.045 + sw * 0.012)); p.qC.copy(R).multiply(E(-0.05 - b * 2, 0.02 - sw * 0.03, -0.045 - sw * 0.015)); p.qH.copy(R).multiply(E(0.03 + b, 0.12 + Math.sin(t * 0.43) * 0.14, 0.05));
  const lift = k * 0.62; at(p.hand[0], 0.455, 1.0 + b, -0.05); at(p.hand[1], -0.37 - k * 0.02, 0.93 + b * 2 + lift, -0.07 - k * 0.12);
  const up = E(0, Math.PI, 0).multiply(E(Math.PI / 2, 0, 0)); if (gear === 'ski') { for (const i of [0, 1]) { at(p.gear[i], 0.6 + i * 0.075, 0.875, -0.02 - i * 0.05); p.qG[i].copy(R).multiply(E(0, 0.25 - i * 0.35, -0.035 + i * 0.02)).multiply(up); p.pole[i].set(i ? -0.1 : 0.03, -1, i ? 0.22 : 0.1).applyQuaternion(R); } } else { at(p.gear[0], 0.63, 0.8, -0.0); p.qG[0].copy(R).multiply(E(0, 0.16, -0.05)).multiply(up); }
}
