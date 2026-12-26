'use strict';

const { project, pointAt } = require('./tracks');

const LAPS = 3;
const COUNTDOWN_MS = 3000;
const FINISH_WINDOW_MS = 20000;
const GATES = [0.2, 0.4, 0.6, 0.8]; // görünmez checkpoint'ler (pist uzunluğunun oranı)
const MAX_JUMP = 100; // bir adımda bundan uzun ilerleme kestirmedir

// 2'şerli kademeli grid: index 0 en öndedir.
function gridSlot(track, index) {
  const p = pointAt(track, -50 - Math.floor(index / 2) * 55 - (index % 2) * 25);
  const side = index % 2 ? 35 : -35;
  return { x: p.x - Math.sin(p.angle) * side, y: p.y + Math.cos(p.angle) * side, angle: p.angle };
}

function createLobby() {
  return { phase: 'lobby', countdown: 0, time: 0, firstFinish: null, racers: new Map() };
}

function createRace(track, cars, { countdownMs = COUNTDOWN_MS, laps = LAPS } = {}) {
  const race = { ...createLobby(), phase: 'countdown', countdown: countdownMs, laps };
  for (const [id, car] of cars) {
    race.racers.set(id, { s: project(track, car.x, car.y).s, gate: 0, laps: 0, finishTime: null });
  }
  return race;
}

// Arabanın yeni konumuna göre checkpoint ve tur sayar.
function updateRacer(track, race, id, car) {
  const racer = race.racers.get(id);
  if (!racer || race.phase !== 'racing' || racer.finishTime !== null) return;

  const L = track.length;
  const s = project(track, car.x, car.y).s;
  let delta = s - racer.s;
  if (delta > L / 2) delta -= L;
  if (delta < -L / 2) delta += L;
  const from = racer.s;
  racer.s = s;
  if (delta <= 0 || delta > MAX_JUMP) return;

  // Sıradaki kapı: 0-3 checkpoint, 4 start/finish.
  const target = racer.gate < GATES.length ? GATES[racer.gate] * L : 0;
  const toGate = (target - from + L) % L;
  if (toGate === 0 || toGate > delta) return;

  if (racer.gate < GATES.length) {
    racer.gate++;
    return;
  }
  racer.gate = 0;
  racer.laps++;
  if (racer.laps >= race.laps) {
    racer.finishTime = race.time;
    if (race.firstFinish === null) race.firstFinish = race.time;
  }
}

// Geri sayımı ve yarış saatini ilerletir.
function tickRace(race, dtMs) {
  if (race.phase === 'countdown') {
    race.countdown -= dtMs;
    if (race.countdown <= 0) race.phase = 'racing';
  } else if (race.phase === 'racing') {
    race.time += dtMs;
    const allDone = [...race.racers.values()].every((r) => r.finishTime !== null);
    const timeUp = race.firstFinish !== null && race.time - race.firstFinish >= FINISH_WINDOW_MS;
    if (allDone || timeUp) race.phase = 'finished';
  }
}

// Bitirenler süreye göre, diğerleri kat ettikleri yola göre sıralanır.
function standings(track, race) {
  const progress = (r) => {
    // Start çizgisinin gerisindeki araba eksi ilerlemededir.
    const behind = r.gate === 0 && r.s > track.length / 2 ? track.length : 0;
    return r.laps * track.length + r.s - behind;
  };
  return [...race.racers]
    .map(([id, r]) => ({ id, lap: Math.min(r.laps + 1, race.laps), finishTime: r.finishTime, progress: progress(r) }))
    .sort((a, b) => {
      if (a.finishTime !== null || b.finishTime !== null) return (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity);
      return b.progress - a.progress;
    });
}

module.exports = { LAPS, FINISH_WINDOW_MS, gridSlot, createLobby, createRace, updateRacer, tickRace, standings };
