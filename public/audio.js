'use strict';

// Tüm sesler Web Audio ile üretilir. Yalnız butona tıklanınca başlar.
const sound = (() => {
  let ctx = null;
  let master = null;
  let engine = null;
  let engineGain = null;
  let noise = null;
  let on = false;
  let lastCrash = 0;

  function init() {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.connect(ctx.destination);

    const filter = ctx.createBiquadFilter();
    filter.frequency.value = 600;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    filter.connect(engineGain).connect(master);
    engine = [1, 1.5].map((ratio) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 50 * ratio;
      osc.connect(filter);
      osc.start();
      return { osc, ratio };
    });

    noise = ctx.createBuffer(1, ctx.sampleRate / 5, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  }

  function tone(freq, delay, length, type = 'square', volume = 0.15) {
    if (!on) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + length);
  }

  return {
    toggle() {
      if (!ctx) init();
      ctx.resume();
      on = !on;
      master.gain.value = on ? 1 : 0;
      tone(880, 0, 0.1);
      return on;
    },
    // speed: en hızlı arabanın hızı (px/s).
    motor(speed) {
      if (!ctx) return;
      for (const { osc, ratio } of engine) osc.frequency.setTargetAtTime((50 + speed * 0.35) * ratio, ctx.currentTime, 0.08);
      engineGain.gain.setTargetAtTime(speed > 5 ? 0.06 : 0, ctx.currentTime, 0.1);
    },
    beep: () => tone(440, 0, 0.25),
    go: () => tone(880, 0, 0.6),
    lap: () => { tone(660, 0, 0.1); tone(990, 0.1, 0.15); },
    fanfare: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.16, i === 5 ? 0.6 : 0.15)),
    crash() {
      if (!on || ctx.currentTime - lastCrash < 0.1) return;
      lastCrash = ctx.currentTime;
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.connect(master);
      source.start();
    },
  };
})();
