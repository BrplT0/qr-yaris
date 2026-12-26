'use strict';

const WORLD = { width: 1280, height: 720 };

const CAR = {
  radius: 20,
  accel: 520,       // px/s^2
  maxSpeed: 380,    // px/s
  drag: 1.4,        // gaz yokken yavaşlama (1/s)
  grip: 9,          // yanal hızın sönümü (1/s)
  turnRate: 3.4,    // rad/s
  turnSpeed: 120,   // tam dönüş için gereken hız
};

const MAX_DT = 0.05;

function createCar(x = WORLD.width / 2, y = WORLD.height / 2, angle = -Math.PI / 2) {
  return { x, y, angle, vx: 0, vy: 0 };
}

// Yeni bir araba durumu döndürür, girdiyi değiştirmez.
function stepCar(car, input, dt) {
  const t = Math.min(Math.max(dt, 0), MAX_DT);
  let { x, y, angle, vx, vy } = car;

  const speed = Math.hypot(vx, vy);
  const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  angle += steer * CAR.turnRate * Math.min(1, speed / CAR.turnSpeed) * t;

  const fx = Math.cos(angle);
  const fy = Math.sin(angle);
  let forward = vx * fx + vy * fy;
  let side = -vx * fy + vy * fx;

  if (input.gas) forward = Math.min(CAR.maxSpeed, forward + CAR.accel * t);
  else forward *= Math.exp(-CAR.drag * t);
  side *= Math.exp(-CAR.grip * t);

  vx = forward * fx - side * fy;
  vy = forward * fy + side * fx;
  x += vx * t;
  y += vy * t;

  // Duvar: içeri it, duvara paralel hız bileşeni korunur.
  const r = CAR.radius;
  if (x < r) { x = r; vx = Math.max(0, vx); }
  if (x > WORLD.width - r) { x = WORLD.width - r; vx = Math.min(0, vx); }
  if (y < r) { y = r; vy = Math.max(0, vy); }
  if (y > WORLD.height - r) { y = WORLD.height - r; vy = Math.min(0, vy); }

  return { x, y, angle, vx, vy };
}

module.exports = { WORLD, CAR, MAX_DT, createCar, stepCar };
