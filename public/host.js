'use strict';

const canvas = document.getElementById('track');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);
const joinBox = $('join');
const offline = $('offline');
const socket = io();

const DELAY = 50; // ara değerleme gecikmesi (ms)
let snapshots = [];

socket.on('connect', () => {
  offline.hidden = true;
  snapshots = [];
  socket.emit('host:join', { origin: location.origin });
});
socket.on('disconnect', () => {
  offline.hidden = false;
  sound.motor(0);
});

socket.on('host:info', ({ url, qr }) => {
  if (qr) {
    $('qr').src = qr;
    $('qr2').src = qr;
  }
  $('url').textContent = url || 'Ağ adresi bulunamadı';
});

const banner = $('banner');
const action = $('action');
const back = $('back');
let phase = 'lobby';
let shown = '';
let sparks = [];

action.addEventListener('click', () => {
  socket.emit(phase === 'countdown' || phase === 'racing' ? 'race:lobby' : 'race:start');
  action.blur();
});
back.addEventListener('click', () => socket.emit('race:lobby'));

const formatTime = (ms) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`;

function setText(element, text) {
  element.hidden = !text;
  if (element.textContent !== text) element.textContent = text;
}

// Oyuncu adları yalnız textContent ile basılır.
function chip(tag, color, text) {
  const element = document.createElement(tag);
  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.style.background = color;
  element.append(dot, document.createTextNode(text));
  return element;
}

function showRoom({ race, players, settings }) {
  phase = race.phase;
  const lobby = phase === 'lobby';
  joinBox.hidden = !lobby || players.length > 0 || !$('qr').getAttribute('src');
  $('lobby').hidden = !lobby || players.length === 0;
  $('hud').hidden = phase !== 'racing';
  back.hidden = phase !== 'finished';
  action.disabled = lobby && players.length === 0;
  const label = { lobby: 'BAŞLAT', countdown: 'LOBİYE DÖN', racing: 'LOBİYE DÖN', finished: 'TEKRAR OYNA' }[phase];
  if (action.textContent !== label) action.textContent = label;

  let big = '';
  if (phase === 'countdown') big = String(race.count);
  if (phase === 'racing' && race.time < 1000) big = 'GO!';
  setText(banner, big);

  const rows = race.standings.map((r, i) => {
    let result = `LAP ${r.lap}/${race.laps}`;
    if (r.finishTime !== null) result = formatTime(r.finishTime);
    else if (phase === 'finished') result = '—';
    return { color: r.color, text: `${i + 1}. ${r.name.padEnd(10)} ${result}` };
  });
  if (phase === 'finished') {
    results = race.standings.map((r) => ({ ...r, result: r.finishTime === null ? '—' : formatTime(r.finishTime) }));
  }
  if (phase === 'racing') setText($('clock'), formatTime(race.time));
  else setText($('clock'), '');

  // DOM yalnız içerik değişince yenilenir.
  const key = JSON.stringify([phase, players, settings, rows]);
  if (key === shown) return;
  shown = key;
  $('mode').textContent = `${trackName} · ${settings.chaos ? 'Kaos Modu' : 'Temiz Yarış'}${settings.autoGas ? ' · Oto gaz' : ''}`;
  $('cards').replaceChildren(...players.map((p) => {
    const card = chip('div', p.color, `${p.moderator ? '👑 ' : ''}${p.name}`);
    card.className = p.connected ? 'card' : 'card gone';
    card.style.borderColor = p.color;
    return card;
  }));
  $('list').style.gridTemplateRows = `repeat(${Math.max(1, Math.min(6, rows.length))}, auto)`;
  $('list').style.fontSize = rows.length > 12 ? '1.6vmin' : '';
  $('list').replaceChildren(...rows.map((r) => chip('div', r.color, r.text)));
}

socket.on('state', (state) => {
  snapshots.push({ time: performance.now(), cars: state.cars });
  if (snapshots.length > 10) snapshots.shift();
  for (const hit of state.sparks) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 80 + Math.random() * 160;
      sparks.push({ x: hit.x, y: hit.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, born: performance.now() });
    }
  }
  playSounds(state);
  showRoom(state);
});

let heard = { phase: 'lobby', count: 0, laps: 0 };

function playSounds({ race, cars, sparks: hits }) {
  const laps = race.standings.reduce((sum, r) => sum + r.lap + (r.finishTime === null ? 0 : 1), 0);
  if (race.phase === 'countdown' && (heard.phase !== 'countdown' || race.count !== heard.count)) sound.beep();
  if (race.phase === 'racing' && heard.phase === 'countdown') sound.go();
  if (race.phase === 'racing' && heard.phase === 'racing' && laps > heard.laps) sound.lap();
  if (race.phase === 'finished' && heard.phase === 'racing') sound.fanfare();
  if (hits.length) sound.crash();
  sound.motor(race.phase === 'finished' ? 0 : Math.max(0, ...cars.map((c) => c.speed)));
  // Yeni yarışta eski drift izleri silinir.
  if (race.phase !== heard.phase && (race.phase === 'countdown' || race.phase === 'lobby')) {
    mg.clearRect(0, 0, marks.width, marks.height);
  }
  heard = { phase: race.phase, count: race.count, laps };
}

socket.on('track', (track) => {
  trackName = track.name;
  ground = makeGround(track);
  mg.clearRect(0, 0, marks.width, marks.height);
  shown = '';
  // Lobi ve sıralama paneli pistin boş kalan yerine oturur.
  const panel = $('center').style;
  panel.top = `${(track.panelY - 0.13) * 100}%`;
  panel.bottom = `${(0.87 - track.panelY) * 100}%`;
});

function interpolatedCars(now) {
  const target = now - DELAY;
  for (let i = snapshots.length - 1; i > 0; i--) {
    const a = snapshots[i - 1];
    const b = snapshots[i];
    if (a.time <= target && b.time >= target) {
      const k = (target - a.time) / (b.time - a.time || 1);
      const before = new Map(a.cars.map((c) => [c.id, c]));
      return b.cars.map((car) => {
        const old = before.get(car.id);
        // Gride ışınlanan araba ara değerlenmez.
        if (!old || Math.hypot(car.x - old.x, car.y - old.y) > 100) return car;
        const turn = Math.atan2(Math.sin(car.angle - old.angle), Math.cos(car.angle - old.angle));
        return { ...car, x: old.x + (car.x - old.x) * k, y: old.y + (car.y - old.y) * k, angle: old.angle + turn * k };
      });
    }
  }
  return snapshots.length ? snapshots[snapshots.length - 1].cars : [];
}

let ground = makeGround(null);
let trackName = '';
const sprites = new Map();
const rings = new Map();
const cached = (map, make, color) => {
  if (!map.has(color)) map.set(color, make(color));
  return map.get(color);
};
const sprite = (color) => cached(sprites, makeCarSprite, color);

// Drift izleri ayrı katmanda birikir ve yavaşça solar.
const marks = document.createElement('canvas');
marks.width = canvas.width;
marks.height = canvas.height;
const mg = marks.getContext('2d');
let wheels = new Map();
let fadedAt = 0;

function drawMarks(cars, now) {
  const next = new Map();
  mg.strokeStyle = 'rgba(0,0,0,.45)';
  mg.lineWidth = 5;
  for (const car of cars) {
    if (!car.drift) continue;
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    const rear = [-12, 12].map((side) => [car.x - fx * 12 - fy * side, car.y - fy * 12 + fx * side]);
    const old = wheels.get(car.id);
    if (old) {
      mg.beginPath();
      rear.forEach(([x, y], i) => { mg.moveTo(...old[i]); mg.lineTo(x, y); });
      mg.stroke();
    }
    next.set(car.id, rear);
  }
  wheels = next;
  if (now - fadedAt > 500) {
    fadedAt = now;
    mg.globalCompositeOperation = 'destination-out';
    mg.fillStyle = 'rgba(0,0,0,.08)';
    mg.fillRect(0, 0, marks.width, marks.height);
    mg.globalCompositeOperation = 'source-over';
  }
  ctx.drawImage(marks, 0, 0);
}

function drawCar(car) {
  ctx.save();
  ctx.globalAlpha = car.ghost ? 0.35 : 1;
  ctx.translate(car.x, car.y);
  ctx.drawImage(cached(rings, makeRing, car.color), -40, -40);
  ctx.rotate(car.angle + Math.PI / 2);
  if (car.boost) drawFlame(ctx);
  ctx.drawImage(sprite(car.color), -16, -24, 32, 48);
  ctx.restore();
}

let results = [];
const confetti = makeConfetti();
const showFps = new URLSearchParams(location.search).has('fps');
let fps = 60;

let lastFrame = 0;
function draw(now) {
  const elapsed = (now - lastFrame) / 1000;
  const dt = Math.min(elapsed, 0.05);
  lastFrame = now;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(ground, 0, 0);

  const cars = interpolatedCars(now);
  drawMarks(cars, now);
  cars.forEach(drawCar);
  for (const car of cars) {
    drawTag(ctx, car.name, car.color, car.x, car.y - 38);
    if (car.wrong) drawTag(ctx, '↩ TERS YÖN', '#e00000', car.x, car.y + 40, 18);
  }

  sparks = sparks.filter((s) => now - s.born < 300);
  for (const s of sparks) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    ctx.fillStyle = Math.random() < 0.5 ? '#ffd400' : '#fff';
    ctx.fillRect(s.x - 2, s.y - 2, 4, 4);
  }

  if (phase === 'finished') drawPodium(ctx, results, sprite, confetti, dt, now);
  if (showFps && elapsed > 0) {
    fps += (1 / elapsed - fps) * 0.05;
    drawTag(ctx, `${Math.round(fps)} FPS`, '#fff', 60, 20);
  }
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);

$('sound').addEventListener('click', () => {
  $('sound').textContent = sound.toggle() ? '🔇 Sesi Kapat' : '🔊 Sesi Aç';
  $('sound').blur();
});
