'use strict';

// Tüm görseller Canvas pixel art; resim dosyası yok.
function offscreen(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext('2d')];
}

// 16x24 sprite, burnu yukarı bakar.
function makeCarSprite(color) {
  const [sprite, s] = offscreen(16, 24);
  const rect = (c, x, y, w, h) => { s.fillStyle = c; s.fillRect(x, y, w, h); };
  rect('#fff', 1, 1, 14, 2);                        // ön kanat
  rect(color, 1, 0, 2, 3); rect(color, 13, 0, 2, 3); // kanat uçları
  rect(color, 6, 1, 4, 8);                          // burun
  rect('#888', 4, 6, 8, 1); rect('#888', 4, 18, 8, 1); // süspansiyon
  for (const x of [0, 12]) {                         // 4 lastik
    rect('#000', x, 4, 4, 6); rect('#000', x, 15, 4, 6);
    rect('#444', x + 1, 5, 1, 4); rect('#444', x + 1, 16, 1, 4);
  }
  rect(color, 5, 8, 6, 13);                         // gövde
  rect(color, 2, 11, 12, 5);                        // yan podlar
  rect('rgba(0,0,0,.35)', 2, 15, 3, 1); rect('rgba(0,0,0,.35)', 11, 15, 3, 1);
  rect('#111', 5, 10, 6, 6);                        // kokpit
  rect('#ffd400', 6, 11, 4, 4); rect('#d33', 6, 12, 4, 1); // kask
  rect('rgba(255,255,255,.5)', 7, 3, 2, 5);         // parlama
  rect('#111', 3, 21, 10, 1);
  rect('#fff', 2, 22, 12, 2);                       // arka kanat
  rect(color, 2, 21, 2, 3); rect(color, 12, 21, 2, 3);
  return sprite;
}

// Arabanın altındaki parlak halka. Bir kez çizilir (shadowBlur her karede pahalı).
function makeRing(color) {
  const [ring, g] = offscreen(80, 80);
  g.shadowColor = color;
  g.shadowBlur = 12;
  g.strokeStyle = color;
  g.lineWidth = 5;
  g.beginPath();
  g.arc(40, 40, 27, 0, Math.PI * 2);
  g.stroke();
  g.stroke();
  // Koyu renkler de asfaltta seçilsin diye ince beyaz çerçeve.
  g.shadowBlur = 0;
  g.strokeStyle = 'rgba(255,255,255,.75)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(40, 40, 30.5, 0, Math.PI * 2);
  g.stroke();
  return ring;
}

// Nitro alevi: arabanın arkasında titreşen pikseller.
function drawFlame(ctx) {
  const length = 14 + Math.random() * 12;
  ctx.fillStyle = '#ff7a00';
  ctx.fillRect(-8, 22, 16, length);
  ctx.fillStyle = '#ffd400';
  ctx.fillRect(-5, 22, 10, length * 0.65);
  ctx.fillStyle = '#fff';
  ctx.fillRect(-2, 22, 4, length * 0.35);
}

function textColorOn(color) {
  if (!color.startsWith('#')) return '#000';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 140 ? '#000' : '#fff';
}

// Renkli zeminli ad etiketi.
function drawTag(ctx, text, color, x, y, size = 16) {
  ctx.font = `bold ${size}px "Courier New", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const width = ctx.measureText(text).width + 8;
  ctx.fillStyle = '#000';
  ctx.fillRect(x - width / 2 - 2, y - size / 2 - 3, width + 4, size + 6);
  ctx.fillStyle = color;
  ctx.fillRect(x - width / 2, y - size / 2 - 1, width, size + 2);
  ctx.fillStyle = textColorOn(color);
  ctx.fillText(text, x, y);
}

const THEMES = {
  grass: {
    ground: '#1f5c2e', specks: ['#266b37', '#1a5027', '#2f7a3f'], shoulder: '#3f9b4f', wall: '#d8d8d8',
    road: '#2b2d33', grain: ['#383b43', '#222429'],
  },
  city: {
    ground: '#1d4e78', specks: ['#245d8e', '#174062', '#3a78a8'], shoulder: '#8d8272', wall: '#e8e0cc',
    road: '#303036', grain: ['#3d3d45', '#27272c'],
  },
  ice: {
    ground: '#e8f1f8', specks: ['#ffffff', '#d3e2ee', '#c4d6e6'], shoulder: '#f8fcff', wall: '#5b7a94',
    road: '#8fb8d4', grain: ['#a9cde6', '#7ea9c8'],
  },
};

// Benekli zemin ve pist, pist verisi gelince bir kez çizilir.
function makeGround(track) {
  const [ground, g] = offscreen(1280, 720);
  const theme = THEMES[track ? track.theme : 'grass'];
  const speckle = (colors, count) => {
    for (let i = 0; i < count; i++) {
      g.fillStyle = colors[i % colors.length];
      g.fillRect(Math.floor(Math.random() * 320) * 4, Math.floor(Math.random() * 180) * 4, 4, 4);
    }
  };
  g.fillStyle = theme.ground;
  g.fillRect(0, 0, ground.width, ground.height);
  speckle(theme.specks, 4000);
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
  stroke('#111', outer + 18);
  stroke(theme.wall, outer + 10);        // duvar
  stroke(theme.shoulder, outer);         // çim/kar şeridi
  stroke('#eee', road + 14);            // kerb
  stroke('#d33', road + 14, [18, 18]);
  stroke(theme.road, road);              // asfalt

  // Asfalt beneği yalnız yolun üstüne: yol maskesine source-in ile benek katmanı.
  const [dots, dg] = offscreen(1280, 720);
  for (let i = 0; i < 9000; i++) {
    dg.fillStyle = theme.grain[i % 2];
    dg.fillRect(Math.floor(Math.random() * 320) * 4, Math.floor(Math.random() * 180) * 4, 4, 4);
  }
  const [grain, gg] = offscreen(1280, 720);
  gg.lineWidth = road - 4;
  gg.lineJoin = 'round';
  gg.stroke(path);
  gg.globalCompositeOperation = 'source-in';
  gg.drawImage(dots, 0, 0);
  g.drawImage(grain, 0, 0);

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

const CONFETTI = ['#ff2e2e', '#2e7bff', '#ffd400', '#20e070', '#ff4fb0', '#00e5ff'];

function makeConfetti() {
  return Array.from({ length: 180 }, (_, i) => ({
    x: Math.random() * 1280,
    y: Math.random() * -720,
    speed: 90 + Math.random() * 140,
    color: CONFETTI[i % CONFETTI.length],
  }));
}

// rows: [{ name, color, result }] sıralı. sprite(color) araba görselini verir.
function drawPodium(ctx, rows, sprite, confetti, dt, now) {
  ctx.fillStyle = 'rgba(0,0,0,.82)';
  ctx.fillRect(0, 0, 1280, 720);
  drawTag(ctx, 'SONUÇLAR', '#ffd400', 640, 50, 44);

  const steps = [
    { x: 640, height: 190, color: '#ffd400' },
    { x: 420, height: 130, color: '#c8ccd4' },
    { x: 860, height: 90, color: '#cd7f32' },
  ];
  const base = 570;
  rows.slice(0, 3).forEach((row, i) => {
    const { x, height, color } = steps[i];
    const top = base - height;
    ctx.fillStyle = color;
    ctx.fillRect(x - 100, top, 200, height);
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.fillRect(x - 100, top, 200, 10);
    ctx.drawImage(sprite(row.color), x - 48, top - 148, 96, 144);
    drawTag(ctx, row.name, row.color, x, top - 176, 24);
    ctx.fillStyle = '#000';
    ctx.font = 'bold 40px "Courier New", monospace';
    ctx.fillText(String(i + 1), x, top + 36);
    ctx.font = 'bold 22px "Courier New", monospace';
    ctx.fillText(row.result, x, top + 70);
  });

  // 4. ve sonrası: 5 sütun.
  rows.slice(3, 18).forEach((row, i) => {
    drawTag(ctx, `${i + 4}. ${row.name} ${row.result}`, row.color, 200 + (i % 5) * 220, 600 + Math.floor(i / 5) * 30, 14);
  });

  for (const piece of confetti) {
    piece.y += piece.speed * dt;
    if (piece.y > 720) piece.y = -10;
    ctx.fillStyle = piece.color;
    const flip = Math.abs(Math.sin(now / 150 + piece.x));
    ctx.fillRect(piece.x + Math.sin(now / 500 + piece.speed) * 12, piece.y, 8, 3 + 7 * flip);
  }
}
