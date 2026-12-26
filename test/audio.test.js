'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'audio.js'), 'utf8');

// Web Audio yerine sahte nesneler; storage sayfa yenilemeleri arasında kalır.
function load(storage = new Map()) {
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime(v) { this.value = v; } });
  const node = () => ({
    gain: param(), frequency: param(), connect(target) { return target; }, start() {}, stop() {},
  });
  const contexts = [];
  class AudioContext {
    constructor() { this.state = 'suspended'; this.currentTime = 0; this.sampleRate = 100; this.destination = {}; this.gains = []; contexts.push(this); }
    resume() { this.state = 'running'; }
    createGain() { const g = node(); this.gains.push(g); return g; }
    createOscillator() { return node(); }
    createBiquadFilter() { return node(); }
    createBufferSource() { return node(); }
    createDynamicsCompressor() { return node(); }
    createBuffer(c, length) { return { getChannelData: () => new Float32Array(length) }; }
  }
  const sandbox = {
    AudioContext,
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
  };
  vm.runInNewContext(`${source}\nthis.sound = sound;`, sandbox);
  return { sound: sandbox.sound, contexts, storage };
}

const state = (phase, extra = {}) => ({
  race: { phase, count: 0, standings: [{ lap: 1, finishTime: null }], ...extra },
  cars: [{ speed: phase === 'racing' ? 300 : 0 }],
  sparks: [],
  events: { wall: 0, nitro: 0 },
});

function playRace(sound, context) {
  for (const count of [3, 3, 2, 1]) sound.update(state('countdown', { count }));
  sound.update(state('racing'));
  context.currentTime += 1;
  sound.update({ ...state('racing'), events: { wall: 0, nitro: 1 } });
  context.currentTime += 1;
  sound.update({ ...state('racing'), events: { wall: 1, nitro: 0 } });
  context.currentTime += 1;
  sound.update({ ...state('racing'), sparks: [{ x: 0, y: 0 }] });
  sound.update(state('finished'));
}

const counts = (sound) => ({ ...sound.status().played });
const ONE_RACE = { beep: 3, go: 1, nitro: 1, wall: 1, crash: 1, fanfare: 1 };

test('yarış olayları ses çalar; lobi ve tekrar oynadan sonra da', () => {
  const { sound, contexts } = load();
  sound.toggle();
  playRace(sound, contexts[0]);
  assert.deepStrictEqual(counts(sound), ONE_RACE);
  playRace(sound, contexts[0]); // tekrar oyna
  sound.update(state('lobby'));
  playRace(sound, contexts[0]);
  assert.strictEqual(sound.status().played.fanfare, 3);
  assert.strictEqual(sound.status().played.go, 3);
});

test('askıya alınan ses bağlamı olayda yeniden başlatılır', () => {
  const { sound, contexts } = load();
  sound.toggle();
  contexts[0].state = 'suspended';
  sound.update(state('countdown', { count: 3 }));
  assert.strictEqual(contexts[0].state, 'running');
});

test('yenilemeden sonra ilk tıklama sesi geri getirir; kapatılmışsa getirmez', () => {
  const first = load();
  first.sound.toggle();
  const reloaded = load(first.storage);
  assert.strictEqual(reloaded.sound.on, false);
  reloaded.sound.gesture();
  assert.strictEqual(reloaded.sound.on, true);
  playRace(reloaded.sound, reloaded.contexts[0]);
  assert.deepStrictEqual(counts(reloaded.sound), ONE_RACE);
  reloaded.sound.toggle();
  const muted = load(first.storage);
  muted.sound.gesture();
  assert.strictEqual(muted.sound.on, false);
});
