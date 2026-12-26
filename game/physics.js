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
  wallBounce: 0.35, // duvara dik hızın geri dönen oranı
  wallHitSpeed: 70, // bundan yavaş temas sekmez (yaslanıp gitmek)
  wallBounceMin: 50,
  wallBounceMax: 130,
  wallMemory: 0.5,  // s; temas sürdükçe yeniden sekmez
  bounce: 0.9,      // çarpışmada sekme esnekliği
  hitSpeed: 40,     // bundan sert temas kıvılcım ve yavaşlama getirir
  slowTime: 0.4,    // s
  slowFactor: 0.6,
  driftSpeed: 70,   // bu yanal hızın üstünde iz bırakılır
  boostSpeed: 1.4,  // nitroda en yüksek hız çarpanı
  boostAccel: 1.8,
  nitroFill: 0.45,  // drift saniyesi başına dolan depo
  nitroUse: 0.5,    // saniyede harcanan depo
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
  const slow = car.slow || 0;
  const limit = CAR.maxSpeed * (offRoad ? CAR.offRoad : 1) * (slow > 0 ? CAR.slowFactor : 1) * (input.boost ? CAR.boostSpeed : 1);
  const accel = CAR.accel * (track?.traction ?? 1) * (input.boost ? CAR.boostAccel : 1);
  const gas = input.gas || input.boost;
  const slowLeft = Math.max(0, slow - t);
  if (gas && forward < limit) forward = Math.min(limit, forward + accel * t);
  else if (!gas) forward *= Math.exp(-(track?.drag ?? CAR.drag) * t);
  if (forward > limit) forward = Math.max(limit, forward - CAR.offRoadBrake * t);
  side *= Math.exp(-(track ? track.grip : CAR.grip) * t);

  // Kayarken toplam hız sınırı aşmasın (buzda belirgin).
  const total = Math.hypot(forward, side);
  if (total > limit * 1.1) {
    const scale = Math.max(limit * 1.1, total - CAR.offRoadBrake * t) / total;
    forward *= scale;
    side *= scale;
  }

  vx = forward * fx - side * fy;
  vy = forward * fy + side * fx;
  x += vx * t;
  y += vy * t;

  // Duvar: içeri it, paralel hız korunur; sert ilk temasta az sekme.
  const r = CAR.radius;
  if (track) {
    const near = project(track, x, y);
    const max = track.halfWidth + track.shoulder - r;
    let touch = Math.max(0, (car.touch || 0) - t);
    let wallHit = false;
    const contact = near.dist > max;
    const nx = near.dist ? (x - near.x) / near.dist : 0;
    const ny = near.dist ? (y - near.y) / near.dist : 0;
    if (contact) {
      x = near.x + nx * max;
      y = near.y + ny * max;
      const out = vx * nx + vy * ny;
      if (out > 0) {
        wallHit = touch === 0 && out > CAR.wallHitSpeed;
        const back = wallHit ? Math.min(CAR.wallBounceMax, Math.max(CAR.wallBounceMin, out * CAR.wallBounce)) : 0;
        vx -= (out + back) * nx;
        vy -= (out + back) * ny;
      }
      touch = CAR.wallMemory;
    }
    // Sekmeden hemen sonra da burun dönmeye devam eder, yoksa aynı açıyla geri çarpar.
    if (touch > 0 && input.gas && near.dist > max - 30 && Math.cos(angle) * nx + Math.sin(angle) * ny > 0) {
      // Burnu duvarın paralel yönlerinden yakın olanına çevir.
      const along = Math.cos(angle) * near.tx + Math.sin(angle) * near.ty;
      const dir = along < -0.2 ? -1 : 1;
      const goal = Math.atan2(near.ty * dir, near.tx * dir);
      const diff = Math.atan2(Math.sin(goal - angle), Math.cos(goal - angle));
      angle += Math.sign(diff) * Math.min(Math.abs(diff), CAR.wallAlign * t);
    }
    return { x, y, angle, vx, vy, slow: slowLeft, touch, wallHit };
  }
  if (x < r) { x = r; vx = Math.max(0, vx); }
  if (x > WORLD.width - r) { x = WORLD.width - r; vx = Math.min(0, vx); }
  if (y < r) { y = r; vy = Math.max(0, vy); }
  if (y > WORLD.height - r) { y = WORLD.height - r; vy = Math.min(0, vy); }

  return { x, y, angle, vx, vy, slow: slowLeft };
}

// Eşit kütleli daireler: üst üste binmeyi ayırır, normal yöndeki hızları sektirir.
function collideCars(cars) {
  const next = cars.map((c) => ({ ...c }));
  const hits = [];
  const min = CAR.radius * 2;
  for (let i = 0; i < next.length; i++) {
    for (let j = i + 1; j < next.length; j++) {
      const a = next[i];
      const b = next[j];
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      if (dist >= min) continue;
      const nx = dist ? (b.x - a.x) / dist : 1;
      const ny = dist ? (b.y - a.y) / dist : 0;
      const push = (min - dist) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (closing <= 0) continue;
      const impulse = (closing * (1 + CAR.bounce)) / 2;
      a.vx -= impulse * nx; a.vy -= impulse * ny;
      b.vx += impulse * nx; b.vy += impulse * ny;
      if (closing > CAR.hitSpeed) {
        a.slow = b.slow = CAR.slowTime;
        hits.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, pair: [i, j] });
      }
    }
  }
  return { cars: next, hits };
}

const isDrifting = (car) => Math.abs(car.vy * Math.cos(car.angle) - car.vx * Math.sin(car.angle)) > CAR.driftSpeed;

// Bir oyuncunun bir adımlık sürüşü: otomatik gaz, nitro harcama ve driftle doldurma.
function driveCar(car, { input, nitro, autoGas }, dt, track) {
  const boost = input.nitro === true && nitro > 0;
  const next = stepCar(car, { ...input, gas: input.gas || autoGas, boost }, dt, track);
  if (boost) nitro = Math.max(0, nitro - CAR.nitroUse * dt);
  else if (isDrifting(next)) nitro = Math.min(1, nitro + CAR.nitroFill * dt);
  return { car: next, nitro, boost };
}

module.exports = { driveCar, WORLD, CAR, MAX_DT, createCar, stepCar, collideCars, isDrifting };
