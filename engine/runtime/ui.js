// Simple on-screen UI for games. Everything is normal HTML, so a script can also style it freely.
const CSS = `
.tg-ui{position:absolute;inset:0;overflow:hidden;pointer-events:none;color:#fff;font:700 22px/1.25 "Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;user-select:none}
.tg-ui>.slot{position:absolute;display:flex;flex-direction:column;gap:10px;padding:24px;max-width:80%}
.tg-ui>.slot>*{pointer-events:auto}
.tg-text{text-shadow:0 2px 0 rgba(0,0,0,.55),0 0 10px rgba(0,0,0,.35);white-space:pre-wrap;font-variant-numeric:tabular-nums}
:where(.tg-ui button){font:800 22px/1 "Segoe UI Variable Display","Segoe UI",sans-serif;color:#141414;background:#fff;border:0;border-bottom:4px solid #b9b9b9;border-radius:8px;padding:15px 28px;cursor:pointer}
:where(.tg-ui button:hover){background:#ffe27a;border-color:#cf9d1e}:where(.tg-ui button:active){transform:translateY(3px);border-bottom-width:1px;margin-bottom:3px}
:where(.tg-ui button:focus-visible){outline:3px solid #ffe27a;outline-offset:3px}
.tg-bar{width:260px}.tg-bar i{display:block;height:16px;background:rgba(0,0,0,.55);border:2px solid #000;border-radius:5px;overflow:hidden}.tg-bar b{display:block;height:100%;transition:width .18s}
.tg-bar span{font-size:15px}
.tg-toast{animation:tgpop .25s cubic-bezier(.2,1.6,.4,1)}@keyframes tgpop{from{transform:scale(.6);opacity:0}}
@media(prefers-reduced-motion:reduce){.tg-toast{animation:none}}
.tg-fade{position:absolute;inset:0;pointer-events:none;opacity:0}`;
const AT = { 'top-left': 'top:0;left:0;align-items:flex-start', top: 'top:0;left:50%;transform:translateX(-50%);align-items:center;text-align:center', 'top-right': 'top:0;right:0;align-items:flex-end;text-align:right', left: 'top:50%;left:0;transform:translateY(-50%);align-items:flex-start', center: 'top:50%;left:50%;transform:translate(-50%,-50%);align-items:center;text-align:center', right: 'top:50%;right:0;transform:translateY(-50%);align-items:flex-end;text-align:right', 'bottom-left': 'bottom:0;left:0;align-items:flex-start', bottom: 'bottom:0;left:50%;transform:translateX(-50%);align-items:center;text-align:center', 'bottom-right': 'bottom:0;right:0;align-items:flex-end;text-align:right' };

export class UI {
  constructor(host) {
    if (!document.getElementById('tg-css')) { const s = document.createElement('style'); s.id = 'tg-css'; s.textContent = CSS; document.head.append(s); }
    this.root = document.createElement('div'); this.root.className = 'tg-ui'; host.append(this.root); this.items = new Map(); this.slots = {};
    this._fade = document.createElement('div'); this._fade.className = 'tg-fade'; this.root.append(this._fade);
  }
  _slot(at) { if (!this.slots[at]) { const d = document.createElement('div'); d.className = 'slot'; d.style.cssText = AT[at] || AT.center; this.root.append(d); this.slots[at] = d; } return this.slots[at]; }
  _item(id, tag, cls, o) {
    let el = this.items.get(id);
    if (!el) { el = document.createElement(tag); el.className = cls; this.items.set(id, el); this._slot(o.at || 'top-left').append(el); }
    if (o.size) el.style.fontSize = o.size + 'px'; if (o.color) el.style.color = o.color; if (o.css) el.style.cssText += ';' + o.css;
    return el;
  }
  /** text('score', 'Score 10', {at:'top-left', size:32, color:'#fff'}). Call again with the same id to change it. */
  text(id, text, o = {}) { const el = this._item(id, 'div', 'tg-text', o); if (el._t !== text) { el.textContent = text; el._t = text; } return el; }
  /** bar('hp', 0.5, {label:'Health', color:'#e33'}) with a value from 0 to 1. */
  bar(id, value, o = {}) {
    const el = this._item(id, 'div', 'tg-bar', { ...o, color: undefined }); if (!el.firstChild) el.innerHTML = '<span></span><i><b></b></i>';
    el.children[0].textContent = o.label || ''; el.children[1].firstChild.style.cssText = `width:${Math.max(0, Math.min(1, value)) * 100}%;background:${o.color || '#4fd06a'}`; return el;
  }
  button(id, text, onClick, o = {}) { const el = this._item(id, 'button', '', { at: 'center', ...o }); el.textContent = text; el.onclick = e => { e.stopPropagation(); onClick(e); }; return el; }
  /** Your own HTML. */
  html(id, html, o = {}) { const el = this._item(id, 'div', '', { at: 'center', ...o }); if (el._t !== html) { el.innerHTML = html; el._t = html; } return el; }
  /** A message that goes away by itself. */
  toast(text, seconds = 2, o = {}) { const id = 'toast' + Math.random(); const el = this._item(id, 'div', 'tg-text tg-toast', { at: 'top', size: 34, ...o }); el.textContent = text; setTimeout(() => this.remove(id), seconds * 1000); return el; }
  remove(id) { this.items.get(id)?.remove(); this.items.delete(id); }
  clear() { for (const id of [...this.items.keys()]) this.remove(id); }
  /** Fade the screen to a colour (to = 1) or back (to = 0). */
  fade(to, seconds = 0.4, color = '#000') { this._fade.style.background = color; return this._fade.animate({ opacity: [getComputedStyle(this._fade).opacity, to] }, { duration: seconds * 1000, fill: 'forwards' }).finished; }
  dispose() { this.root.remove(); }
}
