'use strict';

// Ekranın oynatma saati: hareket paketin vardığı ana göre değil, sunucu zamanına göre akar.
// Tampon düzgün ağda 50 ms'de kalır, paketler düzensiz geliyorsa gerektiği kadar büyür.
function createPlayout({ delay = 50, maxExtra = 100, window = 90 } = {}) {
  let lags = []; // varış zamanı - sunucu zamanı
  let offset = null;

  return {
    add(serverTime, arrival) {
      const lag = arrival - serverTime;
      // Sunucu yeniden başladı ya da uzun duraklama: baştan ölç.
      if (offset !== null && Math.abs(lag - offset) > 500) {
        lags = [];
        offset = null;
      }
      lags.push(lag);
      if (lags.length > window) lags.shift();
      const fastest = Math.min(...lags);
      const target = fastest + delay + Math.min(maxExtra, Math.max(...lags) - fastest);
      // Gecikme artışı hızlı, azalışı yavaş uygulanır; saat sıçramaz.
      offset = offset === null ? target : offset + Math.max(-0.5, Math.min(4, target - offset));
    },
    // Şu an ekranda gösterilmesi gereken sunucu zamanı.
    time: (now) => now - (offset ?? 0),
    delay: () => (lags.length ? offset - Math.min(...lags) : delay),
    reset() {
      lags = [];
      offset = null;
    },
  };
}
