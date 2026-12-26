import { Script } from 'tandem';

export default class Spring extends Script {
  static props = { power: 20 };
  onTrigger(o) {
    if (!o.character || !o.has('player')) return; o.character.jump(this.power); const p = o.script('Player'); p.jumps = 1; p.squash = -0.35;
    this.audio.play('sfx:spring', { at: this.entity }); const top = this.entity.child('Top'); top.position.y = 0.75; this.game.tween(top.position, { y: 0.35 }, 0.7, 'elastic');
  }
}
