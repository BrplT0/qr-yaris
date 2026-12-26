'use strict';

// Yük testi: npm run load            (1, 5 ve 8 oyuncu)
//            npm run load -- 8 ice   (yalnız 8 oyuncu, buzlu pist)
// LOAD_JITTER=40 npm run load: büyük ekrana giden veriyi 20 + 0..40 ms geciktirir (Wi-Fi/tünel taklidi).
// Sunucu ayrı süreçte çalışır; Edge varsa büyük ekran da başsız tarayıcıda ölçülür.
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { fork, spawn } = require('node:child_process');
const { performance } = require('node:perf_hooks');

const PORT = 3150;
const DEBUG_PORT = 9350;
const SECONDS = Number(process.env.LOAD_SECONDS) || 20;
const JITTER = Number(process.env.LOAD_JITTER) || 0;
const PROXY_PORT = 3151;

// Sunucudan tarayıcıya giden veriyi rastgele geciktirir; TCP gibi sırayı korur.
function jitterProxy() {
  const open = new Set();
  const server = net.createServer((client) => {
    const upstream = net.connect(PORT, '127.0.0.1');
    let due = 0;
    open.add(client).add(upstream);
    client.pipe(upstream);
    upstream.on('data', (chunk) => {
      const now = performance.now();
      due = Math.max(due, now + 20 + Math.random() * JITTER);
      setTimeout(() => client.writable && client.write(chunk), due - now);
    });
    for (const socket of [client, upstream]) {
      socket.on('error', () => {});
      socket.on('close', () => { client.destroy(); upstream.destroy(); });
    }
  }).listen(PROXY_PORT, '127.0.0.1');
  return () => {
    open.forEach((s) => s.destroy());
    server.close();
  };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const at = (list, q) => (list.length ? [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * q)] : 0);
const ms = (v) => v.toFixed(1).padStart(6);

function serve() {
  const { createGameServer } = require('../server');
  let work = [];
  let gaps = [];
  let last = 0;
  const game = createGameServer({
    publicUrl: '', laps: 999, countdownMs: 1000,
    onTick(begin, duration) {
      if (last) gaps.push(begin - last);
      last = begin;
      work.push(duration);
    },
  });
  game.server.listen(PORT, '127.0.0.1', () => process.send('ready'));
  process.on('message', (message) => {
    if (message === 'reset') { work = []; gaps = []; }
    if (message === 'stats') process.send({ work, gaps });
    if (message === 'stop') process.exit(0);
  });
}

const EDGE = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find((file) => fs.existsSync(file));

async function openHost(port) {
  if (!EDGE) return null;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-yaris-load-'));
  const browser = spawn(EDGE, [
    '--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`,
    '--window-size=1920,1080', '--disable-extensions', 'about:blank',
  ], { stdio: 'ignore' });
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    await sleep(200);
    try {
      const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json();
      target = list.find((t) => t.type === 'page' && t.url === 'about:blank');
    } catch { /* tarayıcı henüz açılmadı */ }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0;
  const pending = new Map();
  const errors = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) pending.get(m.id)?.(m.result);
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description);
  };
  const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/host?perf` });
  await sleep(1500);
  return {
    errors,
    evaluate: async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value,
    async close() {
      await send('Browser.close');
      ws.close();
      await new Promise((r) => (browser.exitCode === null ? browser.once('exit', r) : r()));
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}

async function measure(count, trackId) {
  const { io } = require('socket.io-client');
  const { TRACKS, project, pointAt } = require('../game/tracks');
  const track = TRACKS[trackId];
  const server = fork(__filename, ['--server']);
  const reply = () => new Promise((r) => server.once('message', r));
  await reply();

  const url = `http://127.0.0.1:${PORT}`;
  const connect = async () => {
    const socket = io(url, { transports: ['websocket'], forceNew: true });
    await new Promise((r) => socket.once('connect', r));
    return socket;
  };
  const closeProxy = JITTER ? jitterProxy() : null;
  const browser = await openHost(JITTER ? PROXY_PORT : PORT);
  const screen = await connect();
  let cars = [];
  let bytes = 0;
  let packets = [];
  let gaps = [];
  let lastPacket = 0;
  screen.on('state', (state) => {
    const now = performance.now();
    if (lastPacket) gaps.push(now - lastPacket);
    lastPacket = now;
    cars = state.cars;
    const size = Buffer.byteLength(JSON.stringify(state));
    bytes += size;
    packets.push(size);
  });
  screen.emit('host:join', { origin: url });

  const phones = [];
  for (let i = 0; i < count; i++) {
    const phone = await connect();
    phone.emit('player:join', { playerId: `load${i}`, name: `Y${i}` });
    phones.push(phone);
  }
  await sleep(200);
  phones[0].emit('settings', { track: trackId });
  await sleep(200);
  phones[0].emit('race:start');

  // Sürücüler: pisti izler, gazlar, keskin dönüp drift yapar, ara ara nitro basar.
  let tick = 0;
  const drive = setInterval(() => {
    tick++;
    phones.forEach((phone, i) => {
      const car = cars.find((c) => c.name === `Y${i}`);
      let left = false;
      let right = false;
      if (car) {
        const goal = pointAt(track, project(track, car.x, car.y).s + 80 + i * 8);
        const diff = Math.atan2(goal.y - car.y, goal.x - car.x) - car.angle;
        const turn = Math.atan2(Math.sin(diff), Math.cos(diff));
        left = turn < -0.08;
        right = turn > 0.08;
      }
      phone.emit('input', { gas: true, left, right, nitro: (tick + i * 7) % 40 < 12 });
    });
  }, 100);

  await sleep(3000); // ısınma
  server.send('reset');
  await browser?.evaluate('perf.reset()');
  bytes = 0; packets = []; gaps = [];
  await sleep(SECONDS * 1000);
  const host = browser ? await browser.evaluate('perf.report()') : null;
  server.send('stats');
  const stats = await reply();

  clearInterval(drive);
  const errors = browser?.errors ?? [];
  await browser?.close();
  [screen, ...phones].forEach((s) => s.close());
  closeProxy?.();
  server.send('stop');
  await new Promise((r) => server.once('exit', r));

  console.log(`\n== ${count} oyuncu, ${track.name} (${SECONDS} sn${JITTER ? `, ekran ağında 20+0..${JITTER} ms` : ''}) ==`);
  console.log(`Sunucu döngüsü süresi (ms): tipik ${ms(at(stats.work, 0.5))}  %99 ${ms(at(stats.work, 0.99))}  en kötü ${ms(at(stats.work, 1))}`);
  console.log(`Döngüler arası (ms):        tipik ${ms(at(stats.gaps, 0.5))}  %99 ${ms(at(stats.gaps, 0.99))}  en kötü ${ms(at(stats.gaps, 1))}`);
  console.log(`Paketler arası (ms):        tipik ${ms(at(gaps, 0.5))}  %99 ${ms(at(gaps, 0.99))}  en kötü ${ms(at(gaps, 1))}`);
  console.log(`Veri: paket ${Math.round(at(packets, 0.5))} bayt, ${(bytes / SECONDS / 1024).toFixed(1)} KB/sn, ${(packets.length / SECONDS).toFixed(1)} paket/sn`);
  if (host) {
    console.log(`Büyük ekran kare (ms):      tipik ${ms(host.kareTipik)}  en kötü ${ms(host.kareEnKotu)}  (çizim kodu en kötü ${host.cizimEnKotu})`);
    console.log(`Büyük ekran paket (ms):     tipik ${ms(host.paketTipik)}  en kötü ${ms(host.paketEnKotu)}`);
    console.log(`Hareket sıçraması:          karelerin %${host.sicramaYuzde}`);
  }
  if (errors.length) console.log('TARAYICI HATASI:', errors[0]);
}

async function main() {
  const [players, trackId = 'oval'] = process.argv.slice(2);
  if (!EDGE) console.log('Tarayıcı bulunamadı: yalnız sunucu ölçülecek.');
  for (const count of (players || '1,5,8').split(',').map(Number)) await measure(count, trackId);
}

if (process.argv[2] === '--server') serve();
else main();
