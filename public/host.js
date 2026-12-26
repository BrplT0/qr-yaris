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
socket.on('disconnect', () => { offline.hidden = false; });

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
  $('hud').hidden = phase !== 'racing' && phase !== 'finished';
  back.hidden = phase !== 'finished';
  action.disabled = lobby && players.length === 0;
  const label = { lobby: 'BAŞLAT', countdown: 'LOBİYE DÖN', racing: 'LOBİYE DÖN', finished: 'TEKRAR OYNA' }[phase];
  if (action.textContent !== label) action.textContent = label;

  let big = '';
  if (phase === 'countdown') big = String(race.count);
  if (phase === 'racing' && race.time < 1000) big = 'GO!';
  if (phase === 'finished') big = 'BİTTİ!';
  setText(banner, big);

  const rows = race.standings.map((r, i) => {
    let result = `LAP ${r.lap}/${race.laps}`;
    if (r.finishTime !== null) result = formatTime(r.finishTime);
    else if (phase === 'finished') result = '—';
    return { color: r.color, text: `${i + 1}. ${r.name.padEnd(10)} ${result}` };
  });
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
  showRoom(state);
});

socket.on('track', (track) => {
  trackName = track.name;
  ground = makeGround(track);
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

// Benekli zemin ve pist, pist verisi gelince bir kez çizilir.
function makeGround(track) {
  const ground = document.createElement('canvas');
  ground.width = canvas.width;
  ground.height = canvas.height;
  const g = ground.getContext('2d');
  g.fillStyle = '#1f5c2e';
  g.fillRect(0, 0, ground.width, ground.height);
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = i % 2 ? '#266b37' : '#1a5027';
    g.fillRect(Math.floor(Math.random() * 320) * 4, Math.floor(Math.random() * 180) * 4, 4, 4);
  }
  if (!track) return ground;

  const path = new Path2D();
  track.points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  path.closePath();
  const stroke = (color, width, dash = []) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.setLineDash(dash);
    g.stroke(path);
  };
  const road = track.halfWidth * 2;
  const outer = road + track.shoulder * 2;
  g.lineJoin = 'round';
  stroke('#d8d8d8', outer + 10);        // duvar
  stroke('#3f9b4f', outer);             // çim şeridi
  stroke('#eee', road + 14);            // kerb
  stroke('#d33', road + 14, [18, 18]);
  stroke('#33353b', road);              // asfalt

  // Damalı start çizgisi.
  const [[ax, ay], [bx, by]] = track.points;
  g.save();
  g.translate(ax, ay);
  g.rotate(Math.atan2(by - ay, bx - ax));
  const size = road / 14;
  for (let row = 0; row < 14; row++) {
    for (let col = 0; col < 2; col++) {
      g.fillStyle = (row + col) % 2 ? '#000' : '#fff';
      g.fillRect((col - 1) * size, -track.halfWidth + row * size, size, size);
    }
  }
  g.restore();
  return ground;
}

// 16x24 sprite, burnu yukarı bakar.
function makeCarSprite(color) {
  const sprite = document.createElement('canvas');
  sprite.width = 16;
  sprite.height = 24;
  const s = sprite.getContext('2d');
  const rect = (c, x, y, w, h) => { s.fillStyle = c; s.fillRect(x, y, w, h); };
  rect('#fff', 2, 0, 12, 2);                       // ön kanat
  rect(color, 6, 2, 4, 6);                         // burun
  for (const x of [0, 12]) { rect('#000', x, 4, 4, 6); rect('#000', x, 15, 4, 6); } // lastikler
  rect(color, 4, 8, 8, 13);                        // gövde
  rect(color, 2, 11, 12, 4);                       // yan podlar
  rect('#ffd400', 6, 11, 4, 4);                    // kask
  rect('#fff', 2, 21, 12, 3);                      // arka kanat
  return sprite;
}

let ground = makeGround(null);
let trackName = '';
const sprites = new Map();

function drawCar(car) {
  if (!sprites.has(car.color)) sprites.set(car.color, makeCarSprite(car.color));
  ctx.save();
  ctx.globalAlpha = car.ghost ? 0.35 : 1;
  ctx.translate(car.x, car.y);
  ctx.strokeStyle = car.color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 27, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.rotate(car.angle + Math.PI / 2);
  ctx.drawImage(sprites.get(car.color), -16, -24, 32, 48);
  ctx.restore();
  ctx.restore();
}

function drawName(car) {
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#000';
  ctx.strokeText(car.name, car.x, car.y - 32);
  ctx.fillStyle = car.color;
  ctx.fillText(car.name, car.x, car.y - 32);
}

let lastFrame = 0;
function draw(now) {
  const dt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(ground, 0, 0);

  const cars = interpolatedCars(now);
  cars.forEach(drawCar);
  ctx.font = 'bold 18px "Courier New", monospace';
  ctx.textAlign = 'center';
  cars.forEach(drawName);

  sparks = sparks.filter((s) => now - s.born < 300);
  for (const s of sparks) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    ctx.fillStyle = Math.random() < 0.5 ? '#ffd400' : '#fff';
    ctx.fillRect(s.x - 2, s.y - 2, 4, 4);
  }
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
