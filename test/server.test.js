'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { io } = require('socket.io-client');
const { createGameServer, cleanInput } = require('../server');
const { joinUrl, lanIp } = require('../game/join-url');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const next = (socket, event) => new Promise((r) => socket.once(event, r));

async function setup(t, options) {
  const game = createGameServer({ publicUrl: '', ...options });
  await new Promise((r) => game.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${game.server.address().port}`;
  const sockets = [];
  t.after(async () => {
    sockets.forEach((s) => s.close());
    await game.close();
  });
  const connect = async () => {
    const socket = io(base, { transports: ['websocket'], forceNew: true, reconnection: false });
    sockets.push(socket);
    await next(socket, 'connect');
    return socket;
  };
  const join = async (playerId) => {
    const socket = await connect();
    socket.on('you', (y) => { socket.you = y; });
    socket.on('room', (r) => { socket.room = r; });
    const first = next(socket, 'you');
    socket.emit('player:join', { playerId });
    return { socket, role: (await first).role };
  };
  const host = async () => {
    const socket = await connect();
    socket.on('state', (s) => { socket.state = s; socket.car = s.cars[0]; socket.race = s.race; });
    const info = next(socket, 'host:info');
    socket.emit('host:join', { origin: 'https://ornek.trycloudflare.com' });
    socket.info = await info;
    return socket;
  };
  return { base, join, host };
}

test('sayfalar açılır, host QR alır', async (t) => {
  const { base, host } = await setup(t);
  for (const path of ['/', '/host', '/controller', '/controller.js', '/socket.io/socket.io.min.js']) {
    assert.strictEqual((await fetch(base + path)).status, 200, path);
  }
  const { info } = await host();
  assert.strictEqual(info.url, 'https://ornek.trycloudflare.com/controller');
  assert.ok(info.qr.startsWith('data:image/png;base64,'));
});

test('telefon gazı arabayı sürer; girdi kesilince bırakılmış sayılır', async (t) => {
  const { join, host } = await setup(t, { inputTimeoutMs: 100 });
  const screen = await host();
  const phone = await join('a');
  assert.strictEqual(phone.role, 'driver');
  await sleep(100);
  const startX = screen.car.x;
  phone.socket.emit('input', { gas: true });
  await sleep(100);
  assert.ok(screen.car.x > startX);
  await sleep(2500);
  const x = screen.car.x;
  await sleep(200);
  assert.ok(Math.abs(screen.car.x - x) < 10, 'araba durmaya yakın olmalı');
});

test('aynı playerId süresinde dönerse araba kaldığı yerde', async (t) => {
  const { join, host } = await setup(t, { graceMs: 1000 });
  const screen = await host();
  const first = await join('a');
  await sleep(100);
  const startX = screen.car.x;
  first.socket.emit('input', { gas: true });
  await sleep(300);
  first.socket.close();
  await sleep(100);
  assert.strictEqual(screen.car.ghost, true);
  const again = await join('a');
  assert.strictEqual(again.role, 'driver');
  await sleep(100);
  assert.strictEqual(screen.car.ghost, false);
  assert.ok(screen.car.x > startX);
});

test('geri sayımda araba kıpırdamaz, sonra yarışır; lobiye dönülür', async (t) => {
  const { join, host } = await setup(t, { countdownMs: 400 });
  const screen = await host();
  const phone = await join('a');
  await sleep(100);
  const startX = screen.car.x;
  phone.socket.emit('race:start');
  phone.socket.emit('input', { gas: true });
  await sleep(200);
  assert.strictEqual(screen.race.phase, 'countdown');
  assert.strictEqual(screen.car.x, startX);
  await sleep(400);
  assert.strictEqual(screen.race.phase, 'racing');
  assert.ok(screen.car.x > startX);
  screen.emit('race:lobby');
  await sleep(100);
  assert.strictEqual(screen.race.phase, 'lobby');
});

test('8 telefon: benzersiz renk, üst üste binmeyen grid, yarış ve tekrar oyna', { timeout: 40000 }, async (t) => {
  const { join, host } = await setup(t, { countdownMs: 200, laps: 1 });
  const screen = await host();
  const phones = [];
  for (let i = 0; i < 8; i++) phones.push(await join(`p${i}`));
  await sleep(100);
  assert.strictEqual(new Set(phones.map((p) => p.socket.you.color)).size, 8);
  assert.deepStrictEqual(phones.map((p) => p.socket.you.moderator), [true, false, false, false, false, false, false, false]);

  phones[0].socket.emit('race:start');
  await sleep(100);
  const { cars } = screen.state;
  assert.strictEqual(cars.length, 8);
  for (const a of cars) {
    for (const b of cars) {
      if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 40);
    }
  }
  const gas = setInterval(() => phones.forEach((p) => p.socket.emit('input', { gas: true })), 100);
  t.after(() => clearInterval(gas));
  for (let i = 0; i < 300 && screen.race.phase !== 'finished'; i++) await sleep(100);
  assert.strictEqual(screen.race.phase, 'finished');
  assert.strictEqual(screen.race.standings.length, 8);
  assert.ok(screen.race.standings[0].finishTime > 0);
  phones[0].socket.emit('race:start');
  await sleep(100);
  assert.strictEqual(screen.race.phase, 'countdown');
});

test('yalnız moderatör komut verir; moderatör ayrılınca sıradakine geçer', async (t) => {
  const { join, host } = await setup(t, { graceMs: 100 });
  const screen = await host();
  const first = await join('a');
  const second = await join('b');
  second.socket.emit('race:start');
  second.socket.emit('settings', { chaos: false });
  await sleep(100);
  assert.strictEqual(screen.race.phase, 'lobby');
  assert.strictEqual(screen.state.settings.chaos, true);
  first.socket.emit('settings', { chaos: false, autoGas: 'evet' });
  await sleep(100);
  assert.deepStrictEqual(screen.state.settings, { chaos: false, autoGas: false, track: 'oval' });
  first.socket.close();
  await sleep(250);
  assert.strictEqual(second.socket.you.moderator, true);
  assert.strictEqual(screen.state.players.length, 1);
});

test('yarışta katılan bekler; herkes ayrılırsa lobiye dönülür', async (t) => {
  const { join, host } = await setup(t, { graceMs: 100 });
  const screen = await host();
  const first = await join('a');
  first.socket.emit('race:start');
  await sleep(100);
  const late = await join('b');
  assert.strictEqual(late.role, 'waiting');
  screen.emit('race:lobby');
  await sleep(100);
  assert.strictEqual(late.socket.you.role, 'driver');
  first.socket.emit('race:start');
  screen.emit('race:start');
  await sleep(100);
  first.socket.close();
  late.socket.close();
  await sleep(250);
  assert.strictEqual(screen.race.phase, 'lobby');
  assert.strictEqual(screen.state.players.length, 0);
});

test('takma ad en çok 10 karakter ve yeniden bağlanınca renk korunur', async (t) => {
  const { join, host } = await setup(t, { graceMs: 1000 });
  const screen = await host();
  const phone = await join('a');
  phone.socket.emit('name', '  <b>çokuzunbirad</b>  ');
  await sleep(100);
  assert.strictEqual(screen.state.players[0].name, '<b>çokuzun');
  const { color } = phone.socket.you;
  phone.socket.close();
  const again = await join('a');
  assert.strictEqual(again.socket.you.color, color);
  assert.strictEqual(screen.state.players.length, 1);
});

test('moderatör pist seçer; geçersiz pist reddedilir', async (t) => {
  const { join, host } = await setup(t);
  const screen = await host();
  screen.on('track', (track) => { screen.track = track; });
  const phone = await join('a');
  await sleep(100);
  const before = screen.car.y;
  phone.socket.emit('settings', { track: 'constructor' });
  phone.socket.emit('settings', { track: 'monaco' });
  await sleep(100);
  assert.strictEqual(screen.state.settings.track, 'monaco');
  assert.strictEqual(screen.track.name, 'Orta — Monaco Virajları');
  assert.notStrictEqual(screen.car.y, before);
});

test('↺ arabayı start gerisine koyar ve kısa süre hayalet yapar', async (t) => {
  const { join, host } = await setup(t);
  const screen = await host();
  const phone = await join('a');
  await sleep(100);
  const startX = screen.car.x;
  phone.socket.emit('input', { gas: true });
  await sleep(400);
  phone.socket.emit('input', {});
  phone.socket.emit('reset');
  await sleep(150);
  assert.ok(Math.abs(screen.car.x - startX) < 5);
  assert.strictEqual(screen.car.ghost, true);
  await sleep(1600);
  assert.strictEqual(screen.car.ghost, false);
});

test('girdi yalnız gerçek boolean kabul eder', () => {
  assert.deepStrictEqual(cleanInput({ gas: 'true', left: 1, right: true }), { gas: false, left: false, right: true, nitro: false });
  assert.deepStrictEqual(cleanInput(null), { gas: false, left: false, right: false, nitro: false });
});

test('QR adresi sırası ve localhost yasağı', () => {
  const ip = '192.168.1.5';
  assert.strictEqual(joinUrl({ publicUrl: 'https://x.dev/', origin: 'http://10.0.0.1', ip, port: 3000 }), 'https://x.dev/controller');
  assert.strictEqual(joinUrl({ origin: 'https://y.dev', ip, port: 3000 }), 'https://y.dev/controller');
  assert.strictEqual(joinUrl({ origin: 'http://localhost:3000', ip, port: 3000 }), 'http://192.168.1.5:3000/controller');
  assert.strictEqual(joinUrl({ origin: 'http://127.0.0.1:3000', ip: null, port: 3000 }), null);
});

test('yerel IP seçimi sanal adaptörü atlar', () => {
  const v4 = (address) => [{ family: 'IPv4', internal: false, address }];
  assert.strictEqual(lanIp({ 'vEthernet (WSL)': v4('172.20.0.1'), 'Wi-Fi': v4('192.168.1.5') }), '192.168.1.5');
  assert.strictEqual(lanIp({ 'Ethernet 2': v4('192.168.56.1'), 'Wi-Fi': v4('10.10.27.65') }), '10.10.27.65');
});
