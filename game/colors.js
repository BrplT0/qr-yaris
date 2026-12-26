'use strict';

// İlk 8 oyuncu: kırmızı, mavi, sarı, yeşil, mor, turuncu, beyaz, pembe.
const PRIMARY = ['#ff1f1f', '#1f5bff', '#ffe000', '#14b83c', '#a51fd6', '#ff8c00', '#ffffff', '#ff74c8'];

function hslToHex(h, s, l) {
  const channel = (n) => {
    const k = (n + h / 30) % 12;
    const value = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

// OKLab: sayısal uzaklığı göze görünen farka yakındır.
function oklab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const distance = (a, b) => Math.hypot(...oklab(a).map((v, i) => v - oklab(b)[i]));

const CANDIDATES = ['#8a8f98'];
for (let h = 0; h < 360; h += 10) {
  for (const l of [0.4, 0.55, 0.7, 0.85]) CANDIDATES.push(hslToHex(h, 0.9, l));
}

// İlk 8 renkten boş olan rastgele; hepsi doluysa kullanılanlara en uzak renk.
function pickColor(used, random = Math.random) {
  const free = PRIMARY.filter((c) => !used.has(c));
  if (free.length) return free[Math.floor(random() * free.length)];
  let best = null;
  let bestGap = 0;
  for (const candidate of CANDIDATES) {
    let gap = Infinity;
    for (const color of used) gap = Math.min(gap, distance(candidate, color));
    if (gap > bestGap) {
      best = candidate;
      bestGap = gap;
    }
  }
  while (!best || used.has(best)) best = hslToHex(random() * 360, 0.9, 0.3 + random() * 0.5);
  return best;
}

module.exports = { PRIMARY, pickColor, distance };
