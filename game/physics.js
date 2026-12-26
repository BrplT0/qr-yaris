'use strict';

const { project } = require('./tracks');

const WORLD = { width: 1280, height: 720 };

const CAR = {
  radius: 20,
  accel: 520,       // px/s^2
  maxSpeed: 380,    // px/s
  drag: 1.4,        // gaz yokken yavaşlama (1/s)
  grip: 9,          // yanal hızın sönümü (1/s)
  turnRate: 3.4,    // rad/s
  turnSpeed: 120,   // tam dönüş için gereken hız
  gasTurn: 0.35,    // gaz basılıyken en az dönüş oranı (duvara saplanmamak için)
  offRoad: 0.5,     // asfalt dışında en yüksek hız oranı
  offRoadBrake: 900,
  wallAlign: 2.5,   // duvara yaslanan burnu pist yönüne çeviren hız (rad/s)
};

const MAX_DT = 0.05;

function createCar(x = WORLD.width / 2, y = WORLD.height / 2, angle = -Math.PI / 2) {
  return { x, y, angle, vx: 0, vy: 0 };
}

// Yeni bir araba durumu döndürür, girdiyi değiştirmez.
function stepCar(car, input, dt, track = null) {
  const t = Math.min(Math.max(dt, 0), MAX_DT);
  let { x, y, angle, vx, vy } = car;

  const speed = Math.hypot(vx, vy);
  const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const turn = Math.max(input.gas ? CAR.gasTurn : 0, Math.min(1, speed / CAR.turnSpeed));
  angle += steer * CAR.turnRate * turn * t;

  const fx = Math.cos(angle);
  const fy = Math.sin(angle);
  let forward = vx * fx + vy * fy;
  let side = -vx * fy + vy * fx;

  const offRoad = track !== null && project(track, x, y).dist > track.halfWidth;
  const limit = CAR.maxSpeed * (offRoad ? CAR.offRoad : 1);
  if (input.gas && forward < limit) forward = Math.min(limit, forward + CAR.accel * t);
  else if (!input.gas) forward *= Math.exp(-CAR.drag * t);
  if (forward > limit) forward = Math.max(limit, forward - CAR.offRoadBrake * t);
  side *= Math.exp(-(track ? track.grip : CAR.grip) * t);

  vx = forward * fx - side * fy;
  vy = forward * fy + side * fx;
  x += vx * t;
  y += vy * t;

  // Duvar: içeri it, duvara paralel hız bileşeni korunur.
  const r = CAR.radius;
  if (track) {
    const near = project(track, x, y);
    const max = track.halfWidth + track.shoulder - r;
    if (near.dist > max) {
      const nx = (x - near.x) / near.dist;
      const ny = (y - near.y) / near.dist;
      x = near.x + nx * max;
      y = near.y + ny * max;
      const out = vx * nx + vy * ny;
      if (out > 0) { vx -= out * nx; vy -= out * ny; }
      if (input.gas && Math.cos(angle) * nx + Math.sin(angle) * ny > 0) {
        // Burnu duvarın paralel yönlerinden yakın olanına çevir.
        const along = Math.cos(angle) * near.tx + Math.sin(angle) * near.ty;
        const dir = along < -0.2 ? -1 : 1;
        const goal = Math.atan2(near.ty * dir, near.tx * dir);
        const diff = Math.atan2(Math.sin(goal - angle), Math.cos(goal - angle));
        angle += Math.sign(diff) * Math.min(Math.abs(diff), CAR.wallAlign * t);
      }
    }
    return { x, y, angle, vx, vy };
  }
  if (x < r) { x = r; vx = Math.max(0, vx); }
  if (x > WORLD.width - r) { x = WORLD.width - r; vx = Math.min(0, vx); }
  if (y < r) { y = r; vy = Math.max(0, vy); }
  if (y > WORLD.height - r) { y = WORLD.height - r; vy = Math.min(0, vy); }

  return { x, y, angle, vx, vy };
}

module.exports = { WORLD, CAR, MAX_DT, createCar, stepCar };
