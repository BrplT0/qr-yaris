'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { io } = require('socket.io-client');
const { createGameServer } = require('../server');
const { HIT_COOLDOWN_MS, createFeedback, feedback } = require('../game/feedback');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('çarpışma ve nitro olay başına bir kez', () => {
  const state = createFeedback();
  const step = (input) => feedback(state, input, 16);
  assert.deepStrictEqual(step({ wallHit: true }), ['wall']);
  assert.deepStrictEqual(step({ carHit: true }), []);
  assert.deepStrictEqual(feedback(state, { carHit: true }, HIT_COOLDOWN_MS), ['car']);
  assert.deepStrictEqual(step({ nitroPressed: true, boost: true }), ['nitro']);
  for (const boost of [true, false, true, false, true]) assert.deepStrictEqual(step({ nitroPressed: true, boost }), []);
  step({ nitroPressed: false });
  assert.deepStrictEqual(step({ nitroPressed: true, boost: true }), ['nitro']);
  assert.deepStrictEqual(step({ nitroPressed: true, boost: false }), []);
});

test('telefon titreşimi: süreler ve navigator.vibrate yoksa sessiz', () => {
  const sandbox = {};
  vm.runInNewContext(`${fs.readFileSync(path.join(__dirname, '..', 'public', 'vibe.js'), 'utf8')}\nthis.buzz = buzz;`, sandbox);
  const calls = [];
  const phone = { vibrate: (ms) => calls.push(ms) };
  sandbox.buzz(phone, 'hit');
  sandbox.buzz(phone, 'nitro');
  assert.ok(calls[1] > calls[0]);
  assert.strictEqual(sandbox.buzz({}, 'hit'), false);
});

test('duvara çarpan oyuncunun telefonu titrer, diğerininki titremez', { timeout: 20000 }, async (t) => {
  const game = createGameServer({ publicUrl: '' });
  await new Promise((r) => game.server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${game.server.address().port}`;
  const sockets = [];
  let gas;
  t.after(async () => {
    clearInterval(gas);
    sockets.forEach((s) => s.close());
    await game.close();
  });
  const join = async (playerId) => {
    const socket = io(url, { transports: ['websocket'], forceNew: true });
    sockets.push(socket);
    socket.vibes = [];
    socket.on('vibe', (type) => socket.vibes.push(type));
    await new Promise((r) => socket.once('connect', r));
    socket.emit('player:join', { playerId });
    return socket;
  };
  const driver = await join('a');
  const idle = await join('b');
  gas = setInterval(() => driver.emit('input', { gas: true }), 100);
  for (let i = 0; i < 80 && !driver.vibes.length; i++) await sleep(100);
  await sleep(1500); // duvara yaslanıp gitmeye devam eder
  assert.deepStrictEqual(driver.vibes, ['hit']);
  assert.deepStrictEqual(idle.vibes, []);
});
