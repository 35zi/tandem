import { Script, dampAngle, pick } from 'tandem';

// Wanders near home, chases the player when close. Jump on it to beat it.
export default class Slime extends Script {
  static props = { speed: 2.2, chase: 3.6, sees: 6, area: 4 };
  start() { this.home = this.entity.worldPosition; this.t = Math.random() * 3; this.goal = this.home.clone(); this.yaw = 0; this.look = this.entity.child('Look'); this.player = this.game.withTag('player')[0]; }
  update(dt) {
    if (this.beaten) return; const e = this.entity, me = e.worldPosition, p = this.player?.worldPosition; this.t += dt;
    const near = p && me.distanceTo(p) < this.sees && Math.abs(p.y - me.y) < 2 && p.distanceTo(this.home) < this.area + 2;
    if (near) this.goal = p; else if (me.distanceTo(this.goal) < 0.6 || this.t > 4) { this.t = 0; const a = Math.random() * 6.28; this.goal = this.home.clone(); this.goal.x += Math.cos(a) * this.area; this.goal.z += Math.sin(a) * this.area; }
    const d = this.goal.clone().sub(me).setY(0), hop = Math.max(0, Math.sin(this.game.time * (near ? 11 : 7))), v = d.length() > 0.2 ? (near ? this.chase : this.speed) * (0.3 + hop) : 0; d.normalize();
    e.character.move(d.x * v, d.z * v); if (v) this.yaw = dampAngle(this.yaw, Math.atan2(-d.x, -d.z), 8, dt); e.rotation.y = this.yaw;
    this.look.scale.set(1.08 - hop * 0.16, 0.88 + hop * 0.24, 1.08 - hop * 0.16); this.look.position.y = hop * 0.18; if (me.y < -14) e.destroy();
  }
  onTouch(o, n) { if (o.has('player')) this.meet(o); }
  onTouched(o) { if (o.has('player')) this.meet(o); }
  meet(player) {
    if (this.beaten) return; const s = player.script('Player');
    if (player.worldPosition.y > this.entity.worldPosition.y + 0.55) {
      this.beaten = true; this.entity.character.move(0, 0); player.character.jump(11); s.jumps = 1; this.audio.play('sfx:hit'); this.game.camera.shake(0.25); this.game.burst(this.entity, { count: 34, color: pick(['#b76be6', '#a34fd6']), speed: 6 });
      this.game.tween(this.look.scale, { x: 1.7, y: 0.08, z: 1.7 }, 0.12).then(() => this.after(0.15, () => { this.game.spawn('Gem', { pos: this.entity.worldPosition.setY(this.entity.worldPosition.y + 1) }); this.entity.destroy(); }));
    } else s.hurt(this.entity);
  }
}
