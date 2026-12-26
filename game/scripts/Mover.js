import { Script, vec } from 'tandem';

// Slides back and forth. Needs a kinematic body, then the player rides along.
export default class Mover extends Script {
  static props = { by: [0, 4, 0], seconds: 3, delay: 0 };
  start() { this.from = this.entity.position.clone(); this.way = vec(this.by); this.t = -this.delay; }
  fixedUpdate(dt) { this.t += dt; this.entity.position = this.from.clone().addScaledVector(this.way, 0.5 - 0.5 * Math.cos((this.t / this.seconds) * Math.PI)); }
}
