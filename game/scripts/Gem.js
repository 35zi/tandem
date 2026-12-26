import { Script, rand } from 'tandem';

export default class Gem extends Script {
  static props = { worth: 1 };
  start() { this.y = this.entity.position.y; this.t = rand(6); }
  update(dt) {
    this.t += dt; this.entity.rotation.y += dt * 2.2; if (this.taken) return;
    this.entity.position.y = this.y + Math.sin(this.t * 2.2) * 0.12;
  }
  onTrigger(other) {
    if (this.taken || !other.has('player')) return; this.taken = true;
    this.game.emit('gem', this.worth); this.game.burst(this.entity, { count: 22, color: '#5fe3ff', speed: 5, size: 0.2 });
    this.game.tween(this.entity.position, { y: this.y + 1.4 }, 0.25); this.game.tween(this.entity.scale, { x: 0.01, y: 0.01, z: 0.01 }, 0.28, 'in').then(() => this.entity.destroy());
  }
}
