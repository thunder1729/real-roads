// Fully synthesized audio: engine, wind and ambient beds. No external assets.
export class AudioEngine {
  constructor() { this.ctx = null; this.muted = false; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6;
    this.master.connect(ctx.destination);

    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 900;
    this.engFilter.Q.value = 3;
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.engFilter.connect(this.engGain).connect(this.master);
    this.oscs = [['sawtooth', 1, 0.5], ['square', 0.5, 0.35], ['sawtooth', 2.01, 0.12]].map(([type, mul, g]) => {
      const o = ctx.createOscillator(); o.type = type;
      const gg = ctx.createGain(); gg.gain.value = g;
      o.connect(gg).connect(this.engFilter); o.start();
      return { o, mul };
    });

    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; data[i] = last * 3.5; }
    const mkNoise = (type, freq, q) => {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(f).connect(g).connect(this.master); src.start();
      return { f, g };
    };
    this.wind = mkNoise('bandpass', 600, 0.6);
    this.amb = mkNoise('lowpass', 500, 0.5);
    this.ambLfo = ctx.createOscillator();
    this.ambLfo.frequency.value = 0.09;
    this.ambLfoGain = ctx.createGain();
    this.ambLfoGain.gain.value = 0;
    this.ambLfo.connect(this.ambLfoGain).connect(this.amb.g.gain);
    this.ambLfo.start();
    this.setAmbience(this.pendingAmb || 'wind');
  }

  setAmbience(kind) {
    this.pendingAmb = kind;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const cfg = { ocean: [0.5, 420, 0.35], city: [0.18, 900, 0.03], forest: [0.12, 1800, 0.04], wind: [0.12, 700, 0.06], countryside: [0.08, 1200, 0.03] }[kind] || [0.1, 600, 0.05];
    this.amb.g.gain.setTargetAtTime(cfg[0], t, 0.5);
    this.amb.f.frequency.setTargetAtTime(cfg[1], t, 0.5);
    this.ambLfoGain.gain.setTargetAtTime(cfg[2], t, 0.5);
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.1);
  }

  update(speed, throttle) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = Math.abs(speed);
    const gears = [0, 14, 26, 38, 52, 68, 84, 120];
    let g = 1; while (g < gears.length - 1 && v > gears[g]) g++;
    const lo = gears[g - 1], hi = gears[g];
    const rpm = 0.25 + 0.75 * ((v - lo) / (hi - lo));
    const base = 38 + rpm * 120 + (g === 1 ? 0 : 10);
    for (const { o, mul } of this.oscs) o.frequency.setTargetAtTime(base * mul, t, 0.05);
    this.engFilter.frequency.setTargetAtTime(500 + rpm * 1400 + throttle * 900, t, 0.08);
    this.engGain.gain.setTargetAtTime(0.06 + throttle * 0.1 + rpm * 0.05, t, 0.1);
    this.wind.g.gain.setTargetAtTime(Math.min(0.5, (v / 90) ** 2 * 0.6), t, 0.2);
    this.wind.f.frequency.setTargetAtTime(400 + v * 10, t, 0.2);
  }
}
