import { Script, clamp, damp, vec } from 'tandem';

// Third-person camera. Follows game.camera.follow (the player sets it). Mouse or right stick turns it.
export default class FollowCamera extends Script {
  static props = { distance: 7.5, height: 1.5, sensitivity: 0.0026, pitch: -0.32 };

  start() { this.yaw = this.entity.rotation.y; this.tilt = this.pitch; this.d = this.distance; this.input.lock(); }

  lateUpdate(dt) {
    const target = this.game.camera.follow; if (!target || target.dead) return;
    const look = this.input.look; if (this.input.locked || !this.input.wantLock || look.x || look.y) { this.yaw -= look.x * this.sensitivity; this.tilt = clamp(this.tilt - look.y * this.sensitivity, -1.35, 0.5); }
    this.game.camera.yaw = this.yaw;
    const p = target.worldPosition; p.y += this.height; if (!this.at) this.at = p.clone();
    this.at.x = p.x; this.at.z = p.z; this.at.y = damp(this.at.y, p.y, 9, dt); // smooth up and down only
    const back = vec(Math.sin(this.yaw) * Math.cos(this.tilt), -Math.sin(this.tilt), Math.cos(this.yaw) * Math.cos(this.tilt));
    const wall = this.game.raycast(this.at, back, this.distance, { ignore: target }), want = wall ? Math.max(1.2, wall.distance - 0.3) : this.distance;
    this.d = want < this.d ? want : damp(this.d, want, 5, dt);
    this.entity.position = this.at.clone().addScaledVector(back, this.d); this.entity.rotation.set(this.tilt, this.yaw, 0, 'YXZ');
  }
}
