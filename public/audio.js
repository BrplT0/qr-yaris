'use strict';

// Tüm sesler Web Audio ile üretilir. Tarayıcı, sayfada bir tıklama olmadan ses başlatmaz.
const sound = (() => {
  let ctx = null;
  let master = null;
  let engine = null;
  let engineGain = null;
  let noise = null;
  let on = false;
  let lastCrash = 0;
  let heard = { phase: 'lobby', count: 0, laps: 0 };
  const played = {}; // teşhis için: konsolda sound.status()

  let wanted = false;
  try { wanted = localStorage.getItem('sound') === '1'; } catch { /* gizli mod */ }

  function init() {
    ctx = new AudioContext();
    master = ctx.createDynamicsCompressor();
    master.connect(ctx.destination);

    const filter = ctx.createBiquadFilter();
    filter.frequency.value = 1400;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    filter.connect(engineGain).connect(master);
    engine = [1, 1.5].map((ratio) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 90 * ratio;
      osc.connect(filter);
      osc.start();
      return { osc, ratio };
    });

    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  // Ses açıksa bağlamı hazır tutar; tarayıcı askıya aldıysa yeniden başlatır.
  function ready(name) {
    if (!on) return false;
    if (ctx.state !== 'running') ctx.resume();
    played[name] = (played[name] || 0) + 1;
    return true;
  }

  function tone(freq, delay, length, volume = 0.35, type = 'square', endFreq = freq) {
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(endFreq, t + length);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + length);
  }

  // Filtreli gürültü: çarpışma ve nitro püskürmesi.
  function burst(from, to, length, volume) {
    const t = ctx.currentTime;
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = noise;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + length);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    source.connect(filter).connect(gain).connect(master);
    source.start(t);
    source.stop(t + length);
  }

  // speed: en hızlı arabanın hızı (px/s).
  function motor(speed) {
    if (!ctx) return;
    const moving = on && speed > 5;
    if (moving && ctx.state !== 'running') ctx.resume();
    for (const { osc, ratio } of engine) osc.frequency.setTargetAtTime((90 + speed * 0.5) * ratio, ctx.currentTime, 0.08);
    engineGain.gain.setTargetAtTime(moving ? 0.12 : 0, ctx.currentTime, 0.1);
  }

  const beep = () => ready('beep') && tone(440, 0, 0.25);
  const go = () => ready('go') && tone(880, 0, 0.6);
  const lap = () => ready('lap') && (tone(660, 0, 0.1), tone(990, 0.1, 0.15));
  const fanfare = () => ready('fanfare')
    && [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.16, i === 5 ? 0.6 : 0.15));
  const nitro = () => ready('nitro') && (burst(400, 4000, 0.5, 0.5), tone(150, 0, 0.45, 0.25, 'sawtooth', 700));

  function crash(name, volume) {
    if (!on || ctx.currentTime - lastCrash < 0.1) return;
    lastCrash = ctx.currentTime;
    if (ready(name)) burst(name === 'wall' ? 700 : 2500, 120, 0.25, volume);
  }

  function enable(value) {
    if (value && !ctx) init();
    on = value;
    if (on) ctx.resume();
    else if (ctx) motor(0);
    return on;
  }

  return {
    get on() { return on; },
    // Buton: tercih saklanır.
    toggle() {
      wanted = enable(!on);
      try { localStorage.setItem('sound', wanted ? '1' : '0'); } catch { /* gizli mod */ }
      if (on) tone(880, 0, 0.15);
      return on;
    },
    // Sayfa yenilendikten sonraki ilk tıklama ya da tuşta, açık bırakılmış sesi geri getirir.
    gesture() {
      if (wanted && !on) enable(true);
      else if (on && ctx.state !== 'running') ctx.resume();
      return on;
    },
    // Sunucu durumundan olayları çıkarır ve çalar (30 Hz).
    update({ race, cars, sparks, events }) {
      const laps = race.standings.reduce((sum, r) => sum + r.lap + (r.finishTime === null ? 0 : 1), 0);
      if (race.phase === 'countdown' && (heard.phase !== 'countdown' || race.count !== heard.count)) beep();
      if (race.phase === 'racing' && heard.phase === 'countdown') go();
      if (race.phase === 'racing' && heard.phase === 'racing' && laps > heard.laps) lap();
      if (race.phase === 'finished' && heard.phase === 'racing') fanfare();
      if (events?.nitro) nitro();
      if (sparks.length) crash('crash', 0.8);
      else if (events?.wall) crash('wall', 0.6);
      motor(race.phase === 'finished' || race.phase === 'countdown' ? 0 : Math.max(0, ...cars.map((c) => c.speed)));
      heard = { phase: race.phase, count: race.count, laps };
    },
    stop: () => motor(0),
    status: () => ({ on, context: ctx && ctx.state, played: { ...played } }),
  };
})();
