import { Script } from 'tandem';

export default class Checkpoint extends Script {
  static props = { goal: false };
  onTrigger(o) {
    if (this.used || !o.has('player')) return; this.used = true; const at = this.entity.worldPosition; at.y += 0.3; o.script('Player').home = at; o.script('Player').hp = o.script('Player').hearts;
    this.game.burst(at.setY(at.y + 2.5), { count: 60, color: this.goal ? '#ffd23c' : '#6ee08c', speed: 7, life: 1.1 });
    if (this.goal) this.game.emit('goal'); else { this.audio.play('sfx:checkpoint'); this.ui.toast('Checkpoint'); }
  }
}
