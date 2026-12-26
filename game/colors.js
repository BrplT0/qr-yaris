'use strict';

const PALETTE = [
  '#ff2e2e', '#2e7bff', '#ffd400', '#20e070', '#ff7a00', '#b44dff', '#00e5ff', '#ff4fb0',
  '#ffffff', '#b6ff00', '#8b5a2b', '#008b8b', '#9aa0a6', '#800020', '#001f8f', '#ffb3a1',
];

// Kullanılmayan rastgele bir renk; palet biterse yeni HSL renk üretilir.
function pickColor(used, random = Math.random) {
  const free = PALETTE.filter((c) => !used.has(c));
  if (free.length) return free[Math.floor(random() * free.length)];
  for (let i = 0; ; i++) {
    const color = `hsl(${Math.round((i * 137.508) % 360)}, 85%, ${55 + (Math.floor(i / 360) % 3) * 10}%)`;
    if (!used.has(color)) return color;
  }
}

module.exports = { PALETTE, pickColor };
