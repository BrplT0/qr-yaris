'use strict';

const canvas = document.getElementById('track');
const ctx = canvas.getContext('2d');
const joinBox = document.getElementById('join');
const offline = document.getElementById('offline');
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
  if (qr) document.getElementById('qr').src = qr;
  document.getElementById('url').textContent = url || 'Ağ adresi bulunamadı';
  joinBox.hidden = false;
});

const hud = document.getElementById('hud');
const banner = document.getElementById('banner');
const action = document.getElementById('action');
let phase = 'lobby';

action.addEventListener('click', () => {
  socket.emit(phase === 'countdown' || phase === 'racing' ? 'race:lobby' : 'race:start');
  action.blur();
});

const back = document.getElementById('back');
back.addEventListener('click', () => socket.emit('race:lobby'));

const formatTime = (ms) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`;

function setText(element, text) {
  element.hidden = !text;
  if (element.textContent !== text) element.textContent = text;
}

function showRace(race, hasCar) {
  phase = race.phase;
  joinBox.hidden = phase !== 'lobby' || !document.getElementById('qr').src;
  joinBox.classList.toggle('small', hasCar);
  joinBox.classList.toggle('center', hasCar);

  const first = race.standings[0];
  let info = '';
  let big = '';
  if (phase === 'countdown') big = String(race.count);
  if (phase === 'racing') {
    if (race.time < 1000) big = 'GO!';
    info = race.standings.map((r, i) => `${i + 1}. ${r.name}  LAP ${r.lap}/${race.laps}`).join('\n') + `\n${formatTime(race.time)}`;
  }
  if (phase === 'finished' && first) {
    big = 'BİTTİ!';
    info = race.standings
      .map((r, i) => `${i + 1}. ${r.name}  ${r.finishTime === null ? '—' : formatTime(r.finishTime)}`).join('\n');
  }
  setText(hud, info);
  hud.style.whiteSpace = 'pre';
  setText(banner, big);
  back.hidden = phase !== 'finished';
  action.disabled = phase === 'lobby' && !hasCar;
  const label = { lobby: 'BAŞLAT', countdown: 'LOBİYE DÖN', racing: 'LOBİYE DÖN', finished: 'TEKRAR OYNA' }[phase];
  if (action.textContent !== label) action.textContent = label;
}

socket.on('state', ({ car, race }) => {
  snapshots.push({ time: performance.now(), car });
  if (snapshots.length > 10) snapshots.shift();
  showRace(race, Boolean(car));
});

socket.on('track', (track) => { ground = makeGround(track); });

function interpolatedCar(now) {
  const target = now - DELAY;
  for (let i = snapshots.length - 1; i > 0; i--) {
    const a = snapshots[i - 1];
    const b = snapshots[i];
    if (a.time <= target && b.time >= target) {
      if (!a.car || !b.car) return b.car;
      const k = (target - a.time) / (b.time - a.time || 1);
      const turn = Math.atan2(Math.sin(b.car.angle - a.car.angle), Math.cos(b.car.angle - a.car.angle));
      return {
        x: a.car.x + (b.car.x - a.car.x) * k,
        y: a.car.y + (b.car.y - a.car.y) * k,
        angle: a.car.angle + turn * k,
        ghost: b.car.ghost,
      };
    }
  }
  return snapshots.length ? snapshots[snapshots.length - 1].car : null;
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
const carSprite = makeCarSprite('#ff2e2e');

function draw(now) {
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(ground, 0, 0);

  const car = interpolatedCar(now);
  if (car) {
    ctx.save();
    ctx.globalAlpha = car.ghost ? 0.35 : 1;
    ctx.translate(car.x, car.y);
    ctx.strokeStyle = '#ff2e2e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('P1', 0, -36);
    ctx.rotate(car.angle + Math.PI / 2);
    ctx.drawImage(carSprite, -16, -24, 32, 48);
    ctx.restore();
  }
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
