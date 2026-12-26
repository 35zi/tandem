import { Script } from 'tandem';

// Counts gems and time, and shows the end screen.
export default class GameManager extends Script {
  start() {
    this.gems = 0; this.total = this.game.withTag('gem').length + this.game.withTag('slime').length; this.time = 0;
    this.game.on('gem', n => { this.gems += n; this.streak = this.game.time - (this.last || -9) < 1.2 ? Math.min(12, this.streak + 1) : 0; this.last = this.game.time; this.audio.play('sfx:gem', { pitch: 1 + this.streak * 0.06 }); });
    this.game.on('goal', () => this.win()); this.ui.text('help', 'WASD run   Space jump, twice   Shift dash', { at: 'bottom', size: 20 }); this.after(9, () => this.ui.remove('help'));
  }
  update(dt) {
    if (!this.done) this.time += dt; this.ui.text('gems', `${this.gems} / ${this.total}`, { at: 'top-right', size: 38, color: '#8ceaff' }); this.ui.text('time', this.clock(this.time), { at: 'top-right', size: 24 });
    if (this.done && this.input.pressed('enter')) this.game.loadScene(this.game.sceneName || 'main');
  }
  clock(t) { return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`; }
  win() {
    this.done = true; this.audio.play('sfx:win'); this.input.lock(false); const best = this.game.saved('best'), record = best === null || this.time < best; if (record) this.game.save('best', this.time);
    this.ui.text('won', 'You made it!', { at: 'center', size: 72, color: '#ffd23c' }); this.ui.text('result', `${this.clock(this.time)}   ${this.gems} of ${this.total} gems\n${record ? 'New best time!' : 'Best: ' + this.clock(best)}`, { at: 'center', size: 28 });
    this.ui.button('again', 'Play again', () => this.game.loadScene(this.game.sceneName || 'main'));
  }
}
