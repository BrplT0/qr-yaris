'use strict';

// Performans göstergesi: yalnız /host?perf adresinde çalışır, demoda görünmez.
const perf = (() => {
  const on = new URLSearchParams(location.search).has('perf');
  const LIMIT = 1200; // son ~20 sn
  let frames = [];
  let work = [];
  let packets = [];
  let steps = []; // araba-kare başına: ekrandaki hareket / gerçek hız
  let lastFrame = 0;
  let lastPacket = 0;
  let previous = new Map();
  let text = '';
  let textAt = 0;

  const push = (list, value) => {
    list.push(value);
    if (list.length > LIMIT) list.shift();
  };
  const at = (list, q) => (list.length ? [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * q)] : 0);
  const round = (v) => Math.round(v * 10) / 10;

  function report() {
    const jumps = steps.filter((r) => r < 0.5 || r > 1.5).length;
    return {
      kareTipik: round(at(frames, 0.5)),
      kareEnKotu: round(at(frames, 1)),
      cizimEnKotu: round(at(work, 1)),
      paketTipik: round(at(packets, 0.5)),
      paketEnKotu: round(at(packets, 1)),
      sicramaYuzde: round(steps.length ? (100 * jumps) / steps.length : 0),
    };
  }

  return {
    on,
    report,
    reset() { frames = []; work = []; packets = []; steps = []; },
    packet() {
      if (!on) return;
      const now = performance.now();
      if (lastPacket) push(packets, now - lastPacket);
      lastPacket = now;
    },
    frame(now, cars, drawMs) {
      if (!on) return;
      const dt = now - lastFrame;
      if (lastFrame) {
        push(frames, dt);
        push(work, drawMs);
        for (const car of cars) {
          const old = previous.get(car.id);
          if (!old || car.speed < 150) continue;
          const moved = Math.hypot(car.x - old.x, car.y - old.y);
          if (moved < 100) push(steps, moved / ((car.speed * dt) / 1000));
        }
      }
      previous = new Map(cars.map((c) => [c.id, c]));
      lastFrame = now;
    },
    draw(ctx, now) {
      if (!on) return;
      if (now - textAt > 500) {
        textAt = now;
        const r = report();
        text = `kare ${r.kareTipik}/${r.kareEnKotu} ms  paket ${r.paketTipik}/${r.paketEnKotu} ms  sıçrama %${r.sicramaYuzde}`;
      }
      ctx.font = 'bold 14px "Courier New", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#000';
      ctx.fillRect(300, 0, ctx.measureText(text).width + 12, 20);
      ctx.fillStyle = '#0f0';
      ctx.fillText(text, 306, 10);
    },
  };
})();
