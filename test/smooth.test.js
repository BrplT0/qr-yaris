'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { io } = require('socket.io-client');
const { createGameServer } = require('../server');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('ekrana saniyede yaklaşık 30 paket gider, her biri sunucu zamanını taşır', async (t) => {
  const game = createGameServer({ publicUrl: '' });
  await new Promise((r) => game.server.listen(0, '127.0.0.1', r));
  const screen = io(`http://127.0.0.1:${game.server.address().port}`, { transports: ['websocket'] });
  t.after(async () => { screen.close(); await game.close(); });
  const times = [];
  screen.on('state', (s) => times.push(s.t));
  screen.emit('host:join', {});
  await sleep(1500);
  const seconds = (times.at(-1) - times[0]) / 1000;
  const rate = (times.length - 1) / seconds;
  assert.ok(rate > 26 && rate < 33, `${rate} paket/sn`);
});

function createPlayout() {
  const sandbox = {};
  vm.runInNewContext(`${fs.readFileSync(path.join(__dirname, '..', 'public', 'playout.js'), 'utf8')}\nthis.make = createPlayout;`, sandbox);
  return sandbox.make();
}

// 30 Hz paketleri verilen gecikmeyle oynatır; tampon boşalmalarını ve saat adımlarını ölçer.
function simulate(latency) {
  const playout = createPlayout();
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const packets = [];
  let due = 0;
  for (let i = 0; i < 600; i++) {
    const t = i * (1000 / 30);
    due = Math.max(due, t + latency(random));
    packets.push({ t, arrival: due });
  }
  let next = 0;
  let newest = 0;
  let previous = null;
  let starved = 0;
  let frames = 0;
  let worstStep = 0;
  for (let now = 0; now < packets.at(-1).arrival; now += 1000 / 60) {
    while (next < packets.length && packets[next].arrival <= now) {
      newest = packets[next].t;
      playout.add(packets[next].t, packets[next].arrival);
      next++;
    }
    if (now < 4000) continue; // ısınma
    const time = playout.time(now);
    frames++;
    if (time > newest) starved++;
    if (previous !== null) worstStep = Math.max(worstStep, Math.abs(time - previous - 1000 / 60));
    previous = time;
  }
  return { starved: starved / frames, worstStep, delay: playout.delay() };
}

test('düzgün ağda tampon 50 ms kalır', () => {
  const result = simulate(() => 20);
  assert.strictEqual(result.starved, 0);
  assert.ok(Math.abs(result.delay - 50) < 2, `${result.delay}`);
});

test('titrek ağda tampon büyür; boşalmaz ve saat sıçramaz', () => {
  const result = simulate((random) => 20 + random() * 40);
  assert.ok(result.starved < 0.01, `boş kare ${result.starved}`);
  assert.ok(result.worstStep <= 4.1, `saat adımı ${result.worstStep}`);
  assert.ok(result.delay > 60 && result.delay <= 100, `${result.delay}`);
});
