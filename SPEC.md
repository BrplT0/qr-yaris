# Retro F1 Pixel Art Party Racer (QR Çok Oyunculu)

## 1. Teknoloji
- Backend: Node.js + Express + Socket.io. Veritabanı yok, durum RAM'de.
- Frontend: Vanilla JS + HTML5 Canvas + CSS. React, Unity, Three.js yok.
- PNG/JPG/MP3 yok. Görseller Canvas pixel art, sesler Web Audio API.
- İzinli paketler: `express`, `socket.io`, `qrcode`; test için `socket.io-client`.
- Telefon istemcisi 150 KB altında. `process.env.PORT || 3000`, `npm start` ile çalışır.

## 2. Yapı
```
server.js          Express + Socket.io, oda/lobi yönetimi
game/physics.js    Hareket, duvar, çarpışma (saf fonksiyonlar)
game/tracks.js     Pist verisi: merkez çizgisi noktaları + genişlik + tutuş
game/race.js       Checkpoint, tur, sıralama, yarış durumu
public/host.html, host.js
public/controller.html, controller.js
test/              Node'un yerleşik test çalıştırıcısı (node:test)
```

## 3. Ağ ve bağlantı
- Sunucu otoriter, fizik 60 Hz. Host'a durum 30 Hz gönderilir, host ara değerleme yapar.
- Telefon yalnızca `{ gas, left, right, nitro }` gönderir: değişince + saniyede 10 kez.
- `0.0.0.0` adresini dinle.
- QR adresi sırasıyla: `PUBLIC_URL` ortam değişkeni; host sayfası localhost dışından
  açıldıysa `location.origin`; yoksa yerel ağ IP'si. QR'da asla `localhost` olmasın.
- QR'ın altında adres yazıyla da görünsün.
- Telefon `playerId` değerini `localStorage`'da tutar. Kopan araba hemen hayalet olur,
  5 sn içinde dönmezse silinir. Dönerse aynı renk ve ilerlemeyle devam eder.
- Sunucu yeniden başlarsa telefon ve host kendiliğinden yeniden katılır.

## 4. Pist ve fizik
- Mantıksal çözünürlük 1280x720, ekrana oranı korunarak ölçeklenir. Kamera sabit,
  kaydırma ve split-screen yok. Pist alanın yaklaşık %92'sini kaplar.
- Pist = kapalı merkez çizgisi + genişlik (yaklaşık 170 px). Çizim, duvar, pist dışı
  ve ilerleme hesabı AYNI veriden yapılır.
- Araba yaklaşık 32x48 px. Yan yana 4 araba sığmalı.
- Asfalt dışında az bir çim/kar şeridi var: maksimum hız %50. Şeridin dışı yumuşak duvar:
  arabayı içeri it, hızın duvara paralel bileşenini koru. Araba saplanmamalı.
- 4 sıralı görünmez checkpoint. Sırayla geçilmeden start/finish tur saymaz.
- Yarış 3 tur. İlk araç bitirdikten 20 sn sonra yarış biter.
- Başlangıç: 2'şerli kademeli grid, arabalar üst üste binmez.
- Kaos Modu: elastik sekme + kıvılcım + kısa yavaşlama. Temiz Yarış: iç içe geçilir.
- 1.5 sn ters giden araçta kırmızı `↩ TERS YÖN`.
- `↺` butonu: son checkpoint'e koy, 1.5 sn hayalet.

## 5. Pistler
1. `Kolay — Retro Oval`: geniş, hızlı.
2. `Orta — Monaco Virajları`: S virajları ve şikanlar (genişlik korunmalı, kesişme yok).
3. `Zor — Buzlu Pist`: düşük tutuş, drift.

## 6. Görseller
- Araba: 16x24 offscreen sprite; parlak ön kanat, 4 siyah lastik, yan podlar, kask,
  arka kanat, nitro alevi. `imageSmoothingEnabled = false`, `image-rendering: pixelated`.
- Altında kendi renginde parlak halka, üstünde `P1` veya takma ad.
- Benekli zemin, kırmızı-beyaz kerb, koyu asfalt, damalı start, drift izi, kıvılcım.
- 16 zıt renk, rastgele ve benzersiz; çıkan oyuncunun rengi havuza döner.
  16 üstünde yeni HSL renk üret.

## 7. Ekranlar
### `/` ve `/host` (büyük ekran)
- Lobi: QR, renkli pilot kartları, pist adı/önizlemesi, moderatör tacı.
- Yarış: canlı sıralama, `LAP 1/3`, `3-2-1-GO!`.
- Bitiş: podyum, konfeti, QR okutmadan `TEKRAR OYNA`.
- Köşede her zaman `Başlat / Lobiye Dön` ve `🔊 Sesi Aç`.

### `/controller` (telefon, pist gösterilmez)
- QR okutunca doğrudan katılır. Üst şerit araba renginde, büyük renk/ad. Ad lobide değişir.
- İlk giren moderatördür, çıkarsa sıradakine geçer. Lobide: pist seçimi,
  `[x] Kaos Modu`, `[ ] Otomatik Gaz`, `YARIŞI BAŞLAT` (3-2-1 geri sayım).
- Varsayılan: solda GAZ + driftle dolan NITRO, sağda SOL/SAĞ. Otomatik gazda yalnız NITRO.
- `⇄ Düzeni Değiştir` tarafları değiştirir, `localStorage`'da saklanır.

## 8. Bilinen tuzaklar (baştan önle)
- Basılı kalan tuş: Pointer Events kullan; `pointerup`, `pointercancel`,
  `lostpointercapture`, `visibilitychange`, `blur` durumlarında girdiyi sıfırla.
  Sunucu 500 ms girdi alamazsa tuşları bırakılmış say.
- `touch-action: none`, `user-select: none`, `preventDefault()`, multi-touch.
- iPhone Safari `navigator.vibrate` desteklemez: varlığını kontrol et.
- `localStorage` erişimini try/catch içine al.
- Ses yalnız host'ta ve butona tıkladıktan sonra başlar.
- Oyuncu adı: en çok 10 karakter, HTML olarak basma (`textContent`).
- Sunucu girdileri doğrular; moderatör komutlarını yalnız moderatörden/host'tan kabul eder.
- Yarışta katılan oyuncu sonraki yarışı bekler.
- Tek bir `setInterval` oyun döngüsü olsun; yeni yarışta ikinci döngü açılmasın.
- Büyük `dt` sıçramasını sınırla.

## 9. Fazlar ve kabul kriterleri
1. **Bağlantı:** QR, katılım, düz zeminde telefondan araba sürme.
   Kabul: gerçek telefonla çalışıyor, tuş takılmıyor, gaz+yön aynı anda.
2. **Yarış:** yalnız Oval, duvar, checkpoint, tur, geri sayım, bitiş.
   Kabul: kestirme tur saymıyor, duvara saplanma yok.
3. **Çok oyuncu:** renkler, grid, çarpışma, moderatör, yeniden bağlanma, tekrar oyna.
   Kabul: 8 sahte istemciyle test geçiyor.
4. **Görsel + ses.** Kabul: 60 FPS, arabalar uzaktan seçiliyor.
5. **Ekstralar (vakit kalırsa):** Monaco, Buzlu Pist, drift-nitro, ters yön,
   `↺`, düzen değiştirme.

1-4 arasında 5. fazdaki özellikleri yapma. Her fazda ilgili testleri ekle.
