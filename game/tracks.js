'use strict';

// Pist = kapalı merkez çizgisi + genişlik. Çizim, duvar, pist dışı ve ilerleme aynı veriden.
function makeTrack({ points, ...info }) {
  const segments = [];
  let length = 0;
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[(i + 1) % points.length];
    const len = Math.hypot(bx - ax, by - ay);
    segments.push({ ax, ay, dx: (bx - ax) / len, dy: (by - ay) / len, len, start: length });
    length += len;
  }
  return { ...info, points, segments, length };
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

// Köşeleri yarıçaplı çokgen: viraj yarıçapı garanti, düzlükler düz kalır.
// İlk köşeden son köşeye giden kenar alt düzlüktür; start onun üstünde, sürüş yönü sağa.
function roundedPolygon(corners, radius, start) {
  const points = [start];
  corners.forEach(([x, y], i) => {
    const [px, py] = corners[(i + corners.length - 1) % corners.length];
    const [nx, ny] = corners[(i + 1) % corners.length];
    const inAngle = Math.atan2(y - py, x - px);
    const turn = Math.atan2(Math.sin(Math.atan2(ny - y, nx - x) - inAngle), Math.cos(Math.atan2(ny - y, nx - x) - inAngle));
    const tangent = radius * Math.tan(Math.abs(turn) / 2);
    const side = Math.sign(turn);
    const sx = x - Math.cos(inAngle) * tangent;
    const sy = y - Math.sin(inAngle) * tangent;
    const cx = sx - Math.sin(inAngle) * radius * side;
    const cy = sy + Math.cos(inAngle) * radius * side;
    const from = Math.atan2(sy - cy, sx - cx);
    const steps = Math.ceil(Math.abs(turn) / 0.12);
    for (let s = 0; s <= steps; s++) {
      const angle = from + (turn * s) / steps;
      points.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]);
    }
  });
  return points;
}

const OVAL = makeTrack({
  id: 'oval',
  name: 'Kolay — Retro Oval',
  theme: 'grass',
  panelY: 0.5,
  listRows: 6,
  points: ovalPoints(),
  halfWidth: 85,
  shoulder: 40,
  grip: 9,
});

// Virajlı pist: yan yana sığması için biraz daha dar (150 px).
const MONACO = makeTrack({
  id: 'monaco',
  name: 'Orta — Monaco Virajları',
  theme: 'city',
  panelY: 0.6,
  listRows: 3, // dar iç alan: sıralama yana doğru dizilir
  // Süslemeler yolun dışında durur (testle doğrulanır). stands/banner: [x, y, en, boy]; flags: direk dibi.
  scenery: {
    stands: [[520, 14, 210, 96], [962, 240, 92, 190], [300, 420, 96, 70]],
    flags: [[482, 66], [750, 66], [1014, 300]],
    banner: [560, 488, 160, 22],
  },
  points: roundedPolygon(
    [[1170, 620], [1170, 105], [920, 105], [760, 270], [520, 270], [360, 105], [110, 105],
      [110, 250], [210, 360], [110, 470], [110, 620]],
    100, [640, 620],
  ),
  halfWidth: 75,
  shoulder: 25,
  grip: 9,
});

const ICE = makeTrack({
  id: 'ice',
  name: 'Zor — Buzlu Pist',
  theme: 'ice',
  panelY: 0.59,
  listRows: 3,
  points: roundedPolygon(
    [[1135, 575], [1135, 145], [860, 145], [640, 235], [420, 145], [145, 145], [145, 575]],
    150, [640, 575],
  ),
  halfWidth: 85,
  shoulder: 40,
  grip: 1,         // yanal tutuş (asfalt 9)
  drag: 0.45,      // gazsız yavaşlama (asfalt 1.4)
  traction: 0.65,  // motorun buza aktardığı güç
});

const TRACKS = { oval: OVAL, monaco: MONACO, ice: ICE };

module.exports = { OVAL, MONACO, ICE, TRACKS, makeTrack, project, pointAt };
