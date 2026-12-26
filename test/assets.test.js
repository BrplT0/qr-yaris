'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createCar, isDrifting } = require('../game/physics');

const root = path.join(__dirname, '..');
const publicDir = path.join(root, 'public');

test('tarayıcı betikleri sözdizimi hatasız', () => {
  for (const file of fs.readdirSync(publicDir).filter((f) => f.endsWith('.js'))) {
    assert.doesNotThrow(() => new vm.Script(fs.readFileSync(path.join(publicDir, file), 'utf8'), { filename: file }), file);
  }
});

test('telefon istemcisi 150 KB altında', () => {
  const files = ['public/controller.html', 'public/controller.js', 'public/vibe.js', 'node_modules/socket.io/client-dist/socket.io.min.js'];
  const total = files.reduce((sum, f) => sum + fs.statSync(path.join(root, f)).size, 0);
  assert.ok(total < 150 * 1024, `${total} bayt`);
});

test('resim ve ses dosyası yok', () => {
  assert.deepStrictEqual(fs.readdirSync(publicDir).filter((f) => /\.(png|jpe?g|gif|mp3|wav|ogg)$/i.test(f)), []);
});

test('drift yalnız yanal kayarken algılanır', () => {
  const car = createCar(0, 0, 0);
  assert.strictEqual(isDrifting({ ...car, vx: 300 }), false);
  assert.strictEqual(isDrifting({ ...car, vx: 300, vy: 120 }), true);
});
