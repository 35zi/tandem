import { Script, clamp, damp, dampAngle, rand } from 'tandem';

// The fox: run, double jump, dash. Tune the numbers in the Inspector.
export default class Player extends Script {
  static props = { speed: 7.5, jump: 10.5, dash: 17, hearts: 3, fallLimit: -14 };

  start() {
    this.home = this.entity.worldPosition;
    this.body = this.entity.child('Body');
    this.feet = [this.entity.child('Foot L'), this.entity.child('Foot R')];
    this.hands = [this.entity.child('Hand L'), this.entity.child('Hand R')];
    this.rest = [...this.feet, ...this.hands].map(e => e.position.clone());
    this.hp = this.hearts; this.walk = 0; this.squash = 0; this.sinceJump = 9; this.jumps = 0; this.dashWait = 0; this.safe = 0; this.turn = 0;
    this.game.camera.follow = this.entity;
  }

  update(dt) {
    const { input, entity } = this, body = entity.character, m = input.move, yaw = this.game.camera.yaw || 0;
    // Walk the way the camera looks.
    let x = m.x * Math.cos(yaw) - m.y * Math.sin(yaw), z = -m.x * Math.sin(yaw) - m.y * Math.cos(yaw);
    this.vx = damp(this.vx || 0, x * this.speed, body.grounded ? 14 : 6, dt);
    this.vz = damp(this.vz || 0, z * this.speed, body.grounded ? 14 : 6, dt);
    body.move(this.vx, this.vz);
    if (Math.hypot(x, z) > 0.1) this.turn = dampAngle(this.turn, Math.atan2(-x, -z), 14, dt);
    entity.rotation.y = this.turn;

    // Jumping forgives you: a bit too early or a bit too late still counts.
    this.sinceJump += dt; this.dashWait -= dt; this.safe -= dt;
    if (input.pressed('jump')) this.sinceJump = 0;
    if (body.grounded) this.jumps = 0;
    if (this.sinceJump < 0.13) {
      if (body.airTime < 0.12 && this.jumps === 0) this.leap(this.jump, 'sfx:jump');
      else if (this.jumps === 1 || (this.jumps === 0 && body.airTime >= 0.12)) { this.jumps = 1; this.leap(this.jump * 0.92, 'sfx:double'); this.game.burst(entity.worldPosition, { count: 14, color: '#ffffff', speed: 3, size: 0.22, life: 0.4, gravity: 2 }); }
    }
    if (input.released('jump') && body.velocity.y > 4) body.velocity.y *= 0.55; // short press, short jump
    if (input.pressed('dash') && this.dashWait <= 0) {
      this.dashWait = 0.8; const f = entity.forward; body.push(f.x * this.dash, 0, f.z * this.dash); body.velocity.y = Math.max(body.velocity.y, 2);
      this.audio.play('sfx:dash'); this.squash = -0.25; this.game.burst(entity.worldPosition.setY(entity.worldPosition.y + 0.6), { count: 20, color: '#ffd27a', speed: 3, size: 0.25, life: 0.45, gravity: 0 });
    }

    this.animate(dt, Math.hypot(this.vx, this.vz) / this.speed, body);
    if (entity.position.y < this.fallLimit) this.hurt(null, true);
    this.ui.text('hearts', '♥'.repeat(this.hp) + '♡'.repeat(this.hearts - this.hp), { at: 'top-left', size: 38, color: '#ff5a52' });
  }

  leap(speed, sound) { this.jumps++; this.sinceJump = 9; this.entity.character.jump(speed); this.audio.play(sound, { pitch: rand(0.95, 1.05) }); this.squash = -0.22; }

  animate(dt, run, body) {
    const air = !body.grounded; this.walk += dt * (6 + run * 9) * (run > 0.05 ? 1 : 0); this.squash = damp(this.squash, 0, 9, dt);
    const s = Math.sin(this.walk), bob = run * Math.abs(Math.cos(this.walk)) * 0.09, breathe = Math.sin(this.game.time * 2.4) * 0.012;
    this.body.scale.set(1 + this.squash * 0.6, 1 - this.squash + breathe, 1 + this.squash * 0.6);
    this.body.position.y = bob; this.body.rotation.x = damp(this.body.rotation.x, air ? clamp(-body.velocity.y * 0.02, -0.25, 0.25) : -run * 0.14, 10, dt); this.body.rotation.z = s * run * 0.05;
    this.feet.forEach((f, i) => { const k = i ? -s : s, r = this.rest[i], c = i ? -Math.cos(this.walk) : Math.cos(this.walk); f.position.set(r.x, r.y + (air ? 0.1 + i * 0.08 : Math.max(0, c) * 0.2 * run), r.z - (air ? (i ? 0.16 : -0.12) : k * 0.3 * run)); });
    this.hands.forEach((h, i) => { const k = i ? s : -s, r = this.rest[i + 2]; h.position.set(r.x * (air ? 1.25 : 1), r.y + (air ? 0.3 : breathe * 2 + bob), r.z - k * 0.26 * run); });
    if (!air && run > 0.5 && Math.sign(s) !== this.side) { this.side = Math.sign(s); this.audio.play('sfx:step', { pitch: rand(0.8, 1.2), volume: 0.6 }); }
  }

  onLand(speed) { if (speed < 4) return; this.squash = Math.min(0.35, speed * 0.02); this.audio.play('sfx:land', { volume: 0.5 }); this.game.burst(this.entity.worldPosition, { count: 10, color: '#e9dcc0', speed: 2.4, spread: 85, size: 0.22, life: 0.4, gravity: 0 }); }

  hurt(from, fell) {
    if (this.safe > 0 && !fell) return; this.safe = 1.2; this.hp--; this.audio.play('sfx:hurt'); this.game.camera.shake(0.5);
    if (from && this.hp > 0) { const d = this.entity.worldPosition.sub(from.worldPosition).setY(0).normalize(); this.entity.character.push(d.x * 13, 6, d.z * 13); return; }
    if (this.hp <= 0) { this.hp = this.hearts; this.game.emit('lost'); }
    this.vx = this.vz = 0; this.entity.position = this.home; this.entity.character.velocity.set(0, 0, 0); this.game.burst(this.home, { count: 26, color: '#ffd27a', speed: 5 });
  }
}
