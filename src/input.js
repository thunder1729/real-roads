export class Input {
  constructor() {
    this.keys = new Set();
    this.touch = { left: 0, right: 0, gas: 0, brake: 0 };
    this.state = { throttle: 0, brake: 0, steer: 0, handbrake: false };
    this.manual = false;
    this.handlers = {};
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if (!this.keys.has(k) && this.handlers[k]) this.handlers[k](e);
      this.keys.add(k);
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  on(key, fn) { this.handlers[key] = fn; }

  bindTouch(el, name) {
    const set = (v) => (e) => { e.preventDefault(); this.touch[name] = v; el.classList.toggle('active', !!v); };
    el.addEventListener('pointerdown', set(1));
    el.addEventListener('pointerup', set(0));
    el.addEventListener('pointerleave', set(0));
    el.addEventListener('pointercancel', set(0));
  }

  read() {
    const k = this.keys, t = this.touch;
    let throttle = k.has('w') || k.has('arrowup') || t.gas ? 1 : 0;
    let brake = k.has('s') || k.has('arrowdown') || t.brake ? 1 : 0;
    let steer = (k.has('d') || k.has('arrowright') || t.right ? 1 : 0) - (k.has('a') || k.has('arrowleft') || t.left ? 1 : 0);
    let pads = [];
    try { pads = navigator.getGamepads?.() || []; } catch { /* gamepad access blocked */ }
    for (const p of pads) {
      if (!p) continue;
      const ax = p.axes[0] || 0;
      if (Math.abs(ax) > 0.12) steer = ax;
      if (p.buttons[7]?.value > 0.05) throttle = p.buttons[7].value;
      if (p.buttons[6]?.value > 0.05) brake = p.buttons[6].value;
    }
    this.manual = !!(throttle || brake || steer);
    Object.assign(this.state, { throttle, brake, steer, handbrake: k.has(' ') });
    return this.state;
  }
}
