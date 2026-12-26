'use strict';

// Pist = kapalı merkez çizgisi + genişlik. Çizim, duvar, pist dışı ve ilerleme aynı veriden.
function makeTrack({ id, name, points, halfWidth, shoulder, grip }) {
  const segments = [];
  let length = 0;
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[(i + 1) % points.length];
    const len = Math.hypot(bx - ax, by - ay);
    segments.push({ ax, ay, dx: (bx - ax) / len, dy: (by - ay) / len, len, start: length });
    length += len;
  }
  return { id, name, points, segments, length, halfWidth, shoulder, grip };
}

// (x, y) noktasının merkez çizgisindeki en yakın yeri.
function project(track, x, y) {
  let best = null;
  for (const seg of track.segments) {
    const along = Math.max(0, Math.min(seg.len, (x - seg.ax) * seg.dx + (y - seg.ay) * seg.dy));
    const px = seg.ax + seg.dx * along;
    const py = seg.ay + seg.dy * along;
    const dist = Math.hypot(x - px, y - py);
    if (!best || dist < best.dist) best = { dist, x: px, y: py, tx: seg.dx, ty: seg.dy, s: seg.start + along };
  }
  return best;
}

// Start çizgisinden s piksel ilerideki (eksi ise gerideki) nokta ve yön.
function pointAt(track, s) {
  const d = ((s % track.length) + track.length) % track.length;
  const seg = track.segments.findLast((g) => g.start <= d);
  const along = d - seg.start;
  return { x: seg.ax + seg.dx * along, y: seg.ay + seg.dy * along, angle: Math.atan2(seg.dy, seg.dx) };
}

// Start alt düzlüğün ortasında, sürüş yönü sağa.
function ovalPoints() {
  const points = [];
  const top = 145, bottom = 575, left = 360, right = 920;
  const cy = (top + bottom) / 2;
  const r = (bottom - top) / 2;
  const arc = (cx, from) => {
    for (let i = 0; i <= 48; i++) {
      const a = from - (Math.PI * i) / 48;
      points.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  points.push([640, bottom]);
  arc(right, Math.PI / 2);
  arc(left, -Math.PI / 2);
  return points;
}

const OVAL = makeTrack({
  id: 'oval',
  name: 'Kolay — Retro Oval',
  points: ovalPoints(),
  halfWidth: 85,
  shoulder: 40,
  grip: 9,
});

module.exports = { OVAL, makeTrack, project, pointAt };
