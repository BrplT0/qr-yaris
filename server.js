'use strict';

const path = require('node:path');
const http = require('node:http');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { createCar, driveCar, collideCars, isDrifting } = require('./game/physics');
const { TRACKS } = require('./game/tracks');
const { LAPS, isWrongWay, resetRacer, gridSlot, createLobby, createRace, updateRacer, tickRace, standings } = require('./game/race');
const { pickColor } = require('./game/colors');
const { joinUrl, lanIp } = require('./game/join-url');
const { createFeedback, feedback } = require('./game/feedback');

const TICK_MS = 1000 / 60;
// Windows zamanlayıcısı ~15,6 ms'lik dilimlerle çalışır: 16,7 ms istenirse ~31 ms'de uyanır.
const WAKE_MS = 10;
const NAME_MAX = 10;
const RESET_GHOST_MS = 1500;
const TRACK_LIST = Object.values(TRACKS).map(({ id, name }) => ({ id, name }));
const NO_INPUT = Object.freeze({ gas: false, left: false, right: false, nitro: false });

function cleanInput(raw) {
  const r = raw || {};
  return { gas: r.gas === true, left: r.left === true, right: r.right === true, nitro: r.nitro === true };
}

function cleanName(raw) {
  if (typeof raw !== 'string') return '';
  return [...raw.replace(/[\u0000-\u001f\u007f]/g, '').trim()].slice(0, NAME_MAX).join('').trim();
}

function createGameServer({
  graceMs = 5000, inputTimeoutMs = 500, countdownMs = 3000, laps = LAPS, publicUrl = process.env.PUBLIC_URL,
  onTick, // yalnız yük testi ölçümü için
} = {}) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, { pingInterval: 2000, pingTimeout: 3000 });
  const publicDir = path.join(__dirname, 'public');

  app.get(['/', '/host'], (req, res) => res.sendFile(path.join(publicDir, 'host.html')));
  app.get('/controller', (req, res) => res.sendFile(path.join(publicDir, 'controller.html')));
  app.use(express.static(publicDir));

  // playerId -> oyuncu; Map sırası katılım sırasıdır (moderatör devri buna göre).
  const players = new Map();
  const settings = { chaos: true, autoGas: false, track: 'oval' };
  let track = TRACKS.oval;
  let moderatorId = null;
  let race = createLobby();
  let sparks = [];
  let events = { wall: 0, nitro: 0 }; // ekrandaki sesler için
  let nextNumber = 1;
  let sentRoom = '';
  let steps = 0; // simüle edilen 60 Hz adım sayısı

  const connected = (p) => io.sockets.sockets.has(p.socketId);
  const roomInfo = () => ({ phase: race.phase, ...settings, tracks: TRACK_LIST });
  const trackInfo = () => {
    const { name, theme, panelY, listRows, points, halfWidth, shoulder, scenery } = track;
    return { name, theme, panelY, listRows, points, halfWidth, shoulder, scenery };
  };

  function resetCarState(p) {
    p.nitro = 0;
    p.ghost = 0;
    p.boost = false;
  }

  // Değişen bilgiyi telefonlara bir kez gönderir.
  function announce() {
    const room = JSON.stringify(roomInfo());
    if (room !== sentRoom) {
      sentRoom = room;
      io.emit('room', roomInfo());
    }
    for (const p of players.values()) {
      const you = {
        role: p.car ? 'driver' : 'waiting',
        name: p.name,
        color: p.color,
        moderator: p.playerId === moderatorId,
      };
      const key = p.socketId + JSON.stringify(you);
      if (key === p.sent) continue;
      p.sent = key;
      io.to(p.socketId).emit('you', you);
    }
  }

  function placeOnGrid() {
    [...players.values()].forEach((p, i) => {
      const slot = gridSlot(track, i);
      p.car = createCar(slot.x, slot.y, slot.angle);
      resetCarState(p);
    });
  }

  function startRace() {
    if (!players.size || (race.phase !== 'lobby' && race.phase !== 'finished')) return;
    placeOnGrid();
    race = createRace(track, [...players.values()].map((p) => [p.playerId, p.car]), { countdownMs, laps });
    // Sonuç listesi oyuncu ayrılsa da ad ve rengi bilsin.
    for (const [id, racer] of race.racers) {
      const p = players.get(id);
      Object.assign(racer, { name: p.name, color: p.color });
    }
    announce();
  }

  function backToLobby() {
    race = createLobby();
    placeOnGrid();
    announce();
  }

  function removePlayer(playerId) {
    players.delete(playerId);
    if (moderatorId === playerId) {
      const next = [...players.values()].find(connected) || players.values().next().value;
      moderatorId = next ? next.playerId : null;
    }
    const racer = race.racers.get(playerId);
    if (racer && racer.finishTime === null) race.racers.delete(playerId);
    if (race.phase !== 'lobby' && (!players.size || !race.racers.size)) backToLobby();
    else announce();
  }

  function addPlayer(socket, playerId, name) {
    let number = 1;
    const taken = new Set([...players.values()].map((p) => p.number));
    while (taken.has(number)) number++;
    const player = {
      playerId,
      socketId: socket.id,
      id: nextNumber++, // ekrana giden kimlik; playerId gizli kalır
      number,
      name: name || `P${number}`,
      color: pickColor(new Set([...players.values()].map((p) => p.color))),
      car: null,
      input: NO_INPUT,
      inputAt: 0,
      removeTimer: null,
      sent: '',
      hud: '',
      nitro: 0,
      ghost: 0,
      boost: false,
      feedback: createFeedback(),
    };
    players.set(playerId, player);
    if (!moderatorId) moderatorId = playerId;
    // Yarış sürerken katılan sonraki yarışı bekler.
    if (race.phase === 'lobby') {
      let i = 0;
      let slot;
      do slot = gridSlot(track, i++);
      while (i < 64 && [...players.values()].some((p) => p.car && Math.hypot(p.car.x - slot.x, p.car.y - slot.y) < 45));
      player.car = createCar(slot.x, slot.y, slot.angle);
    }
  }

  io.on('connection', (socket) => {
    const me = () => {
      const p = players.get(socket.data.playerId);
      return p && p.socketId === socket.id ? p : null;
    };
    // Yarış komutları ve ayarlar yalnız büyük ekrandan ya da moderatörden.
    const allowed = () => socket.rooms.has('host') || (me() !== null && me().playerId === moderatorId);

    socket.on('host:join', async (data) => {
      socket.join('host');
      socket.emit('track', trackInfo());
      const url = joinUrl({ publicUrl, origin: data && data.origin, ip: lanIp(), port: server.address().port });
      try {
        const qr = url ? await QRCode.toDataURL(url, { margin: 2, width: 360 }) : null;
        socket.emit('host:info', { url, qr });
      } catch (err) {
        console.error('QR üretilemedi:', err.message);
        socket.emit('host:info', { url, qr: null });
      }
    });

    socket.on('player:join', (data) => {
      const playerId = data && data.playerId;
      if (typeof playerId !== 'string' || !playerId || playerId.length > 64) return;
      if (socket.data.playerId && socket.data.playerId !== playerId) return;
      socket.data.playerId = playerId;

      const player = players.get(playerId);
      if (player) {
        // Aynı telefon geri döndü: aynı renk ve ilerlemeyle devam eder.
        if (player.socketId !== socket.id) io.to(player.socketId).emit('you', { role: 'replaced' });
        clearTimeout(player.removeTimer);
        player.socketId = socket.id;
        player.input = NO_INPUT;
        player.sent = '';
        player.hud = '';
      } else {
        addPlayer(socket, playerId, cleanName(data.name));
      }
      socket.emit('room', roomInfo());
      announce();
    });

    socket.on('name', (value) => {
      const player = me();
      const name = cleanName(value);
      if (!player || race.phase !== 'lobby' || !name) return;
      player.name = name;
      announce();
    });

    socket.on('settings', (data) => {
      if (!allowed() || race.phase !== 'lobby' || !data) return;
      for (const key of ['chaos', 'autoGas']) {
        if (typeof data[key] === 'boolean') settings[key] = data[key];
      }
      if (typeof data.track === 'string' && Object.hasOwn(TRACKS, data.track) && data.track !== settings.track) {
        settings.track = data.track;
        track = TRACKS[data.track];
        placeOnGrid();
        io.to('host').emit('track', trackInfo());
      }
      announce();
    });

    socket.on('race:start', () => { if (allowed()) startRace(); });
    socket.on('race:lobby', () => { if (allowed()) backToLobby(); });

    // ↺: son checkpoint'e koy, kısa süre hayalet.
    socket.on('reset', () => {
      const p = me();
      if (!p || !p.car || p.ghost > 0 || (race.phase !== 'lobby' && race.phase !== 'racing') || isDone(p)) return;
      const point = race.phase === 'lobby'
        ? gridSlot(track, [...players.values()].indexOf(p))
        : resetRacer(track, race, p.playerId);
      if (!point) return;
      p.car = createCar(point.x, point.y, point.angle);
      p.ghost = RESET_GHOST_MS;
    });

    socket.on('input', (data) => {
      const player = me();
      if (!player) return;
      player.input = cleanInput(data);
      player.inputAt = Date.now();
    });

    socket.on('disconnect', () => {
      const player = me();
      if (!player) return;
      player.input = NO_INPUT;
      player.removeTimer = setTimeout(removePlayer, graceMs, player.playerId);
    });
  });

  const isDone = (p) => {
    const racer = race.racers.get(p.playerId);
    return race.phase === 'finished' || (racer !== undefined && racer.finishTime !== null);
  };

  function simulate(ms) {
    tickRace(race, ms);
    if (race.phase === 'countdown') return;
    const driving = [...players.values()].filter((p) => p.car);
    for (const p of driving) {
      const done = isDone(p);
      const autoGas = !done && settings.autoGas && race.phase === 'racing' && connected(p);
      const driven = driveCar(p.car, { input: done ? NO_INPUT : p.input, nitro: p.nitro, autoGas }, ms / 1000, track);
      p.car = driven.car;
      p.nitro = driven.nitro;
      p.boost = driven.boost;
      p.ghost = Math.max(0, p.ghost - ms);
    }
    const bumped = new Set();
    if (settings.chaos && race.phase === 'racing') {
      // Kopan (hayalet) ve bitiren arabalar çarpışmaz.
      const solid = driving.filter((p) => connected(p) && !isDone(p) && p.ghost <= 0);
      const { cars, hits } = collideCars(solid.map((p) => p.car));
      solid.forEach((p, i) => { p.car = cars[i]; });
      for (const { x, y, pair } of hits) {
        sparks.push({ x, y });
        pair.forEach((i) => bumped.add(solid[i]));
      }
    }
    // Yalnız ilgili oyuncunun telefonu titrer.
    for (const p of driving) {
      const state = {
        wallHit: p.car.wallHit, carHit: bumped.has(p), nitroPressed: !isDone(p) && p.input.nitro, boost: p.boost,
      };
      for (const event of feedback(p.feedback, state, ms)) {
        if (event !== 'car') events[event]++;
        io.to(p.socketId).emit('vibe', event === 'nitro' ? 'nitro' : 'hit');
      }
    }
    for (const p of driving) updateRacer(track, race, p.playerId, p.car, ms);
  }

  const wrongWay = (p) => {
    const racer = race.racers.get(p.playerId);
    return race.phase === 'racing' && racer !== undefined && racer.finishTime === null && isWrongWay(racer);
  };

  // Telefona nitro deposu ve ters yön uyarısı (değişince).
  function sendHud() {
    for (const p of players.values()) {
      const hud = { nitro: Math.ceil(p.nitro * 20) / 20, boost: p.boost, wrong: wrongWay(p) };
      const key = JSON.stringify(hud);
      if (key === p.hud) continue;
      p.hud = key;
      io.to(p.socketId).emit('hud', hud);
    }
  }

  function snapshot() {
    const list = [...players.values()];
    return {
      t: steps * TICK_MS, // ekran hareketi bu zamana göre oynatır
      cars: list.filter((p) => p.car).map((p) => ({
        id: p.id, x: p.car.x, y: p.car.y, angle: p.car.angle, ghost: !connected(p) || p.ghost > 0, boost: p.boost, wrong: wrongWay(p), name: p.name, color: p.color,
        speed: Math.hypot(p.car.vx, p.car.vy), drift: isDrifting(p.car),
      })),
      players: list.map((p) => ({
        name: p.name, color: p.color, moderator: p.playerId === moderatorId, connected: connected(p),
      })),
      settings,
      sparks,
      events,
      race: {
        phase: race.phase,
        count: Math.ceil(race.countdown / 1000),
        time: race.time,
        laps,
        standings: standings(track, race).map(({ id, lap, finishTime }) => {
          const { name, color } = race.racers.get(id);
          return { name, color, lap, finishTime };
        }),
      },
    };
  }

  // Tek oyun döngüsü: fizik sabit 60 Hz adımlarla, ekrana iki adımda bir (30 Hz).
  let last = performance.now();
  let pending = 0; // henüz simüle edilmemiş süre
  const loop = setInterval(() => {
    const now = performance.now();
    pending += Math.min(now - last, 100);
    last = now;

    for (const p of players.values()) {
      if (Date.now() - p.inputAt > inputTimeoutMs) p.input = NO_INPUT;
    }
    let send = false;
    while (pending >= TICK_MS) {
      simulate(TICK_MS);
      pending -= TICK_MS;
      steps++;
      if (steps % 6 === 0) sendHud();
      if (steps % 2 === 0) send = true;
    }
    announce();

    if (send) {
      io.to('host').volatile.emit('state', snapshot());
      sparks = [];
      events = { wall: 0, nitro: 0 };
    }
    onTick?.(now, performance.now() - now);
  }, WAKE_MS);

  function close() {
    clearInterval(loop);
    for (const p of players.values()) clearTimeout(p.removeTimer);
    players.clear();
    moderatorId = null;
    race = createLobby();
    return new Promise((resolve) => io.close(() => resolve()));
  }

  return { server, close };
}

if (require.main === module) {
  const port = process.env.PORT || 3000;
  const { server } = createGameServer();
  server.listen(port, '0.0.0.0', () => {
    console.log(`Büyük ekran:  http://localhost:${port}`);
    const url = joinUrl({ publicUrl: process.env.PUBLIC_URL, ip: lanIp(), port });
    if (url) console.log(`Telefon:      ${url}`);
  });
}

module.exports = { createGameServer, cleanInput, cleanName };
