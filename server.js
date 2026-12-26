'use strict';

const path = require('node:path');
const http = require('node:http');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { createCar, stepCar } = require('./game/physics');
const { joinUrl, lanIp } = require('./game/join-url');

const TICK_MS = 1000 / 60;
const NO_INPUT = Object.freeze({ gas: false, left: false, right: false, nitro: false });

function cleanInput(raw) {
  const r = raw || {};
  return { gas: r.gas === true, left: r.left === true, right: r.right === true, nitro: r.nitro === true };
}

function createGameServer({ graceMs = 5000, inputTimeoutMs = 500, publicUrl = process.env.PUBLIC_URL } = {}) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, { pingInterval: 2000, pingTimeout: 3000 });
  const publicDir = path.join(__dirname, 'public');

  app.get(['/', '/host'], (req, res) => res.sendFile(path.join(publicDir, 'host.html')));
  app.get('/controller', (req, res) => res.sendFile(path.join(publicDir, 'controller.html')));
  app.use(express.static(publicDir));

  // Faz 1: tek sürücü yuvası, diğer telefonlar sırada bekler.
  let driver = null; // { playerId, socketId, car, input, inputAt, removeTimer }
  const waiting = new Map(); // socketId -> playerId

  function assignDriver(socket, playerId) {
    driver = { playerId, socketId: socket.id, car: createCar(), input: NO_INPUT, inputAt: 0, removeTimer: null };
    waiting.delete(socket.id);
    socket.emit('role', { role: 'driver' });
  }

  function releaseDriver() {
    driver = null;
    for (const [socketId, playerId] of waiting) {
      const socket = io.sockets.sockets.get(socketId);
      if (socket) return assignDriver(socket, playerId);
    }
  }

  io.on('connection', (socket) => {
    socket.on('host:join', async (data) => {
      socket.join('host');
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

      if (driver && driver.playerId === playerId) {
        // Aynı telefon geri döndü: araba kaldığı yerden devam eder.
        if (driver.socketId !== socket.id) {
          io.to(driver.socketId).emit('role', { role: 'replaced' });
        }
        clearTimeout(driver.removeTimer);
        driver.socketId = socket.id;
        driver.input = NO_INPUT;
        waiting.delete(socket.id);
        socket.emit('role', { role: 'driver' });
      } else if (!driver) {
        assignDriver(socket, playerId);
      } else {
        waiting.set(socket.id, playerId);
        socket.emit('role', { role: 'waiting' });
      }
    });

    socket.on('input', (data) => {
      if (!driver || driver.socketId !== socket.id) return;
      driver.input = cleanInput(data);
      driver.inputAt = Date.now();
    });

    socket.on('disconnect', () => {
      waiting.delete(socket.id);
      if (!driver || driver.socketId !== socket.id) return;
      driver.input = NO_INPUT;
      driver.removeTimer = setTimeout(releaseDriver, graceMs);
    });
  });

  let last = performance.now();
  let tick = 0;
  const loop = setInterval(() => {
    const now = performance.now();
    let elapsed = Math.min(now - last, 100);
    last = now;

    if (driver) {
      if (Date.now() - driver.inputAt > inputTimeoutMs) driver.input = NO_INPUT;
      // Windows zamanlayıcısı düzensiz: geçen süreyi 60 Hz'lik adımlara böl.
      while (elapsed > 0) {
        const step = Math.min(elapsed, TICK_MS);
        driver.car = stepCar(driver.car, driver.input, step / 1000);
        elapsed -= step;
      }
    }

    if (++tick % 2 === 0) {
      let car = null;
      if (driver) {
        const { x, y, angle } = driver.car;
        const connected = io.sockets.sockets.has(driver.socketId);
        car = { x, y, angle, ghost: !connected };
      }
      io.to('host').volatile.emit('state', { car });
    }
  }, TICK_MS);

  function close() {
    clearInterval(loop);
    if (driver) clearTimeout(driver.removeTimer);
    driver = null;
    waiting.clear();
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

module.exports = { createGameServer, cleanInput };
