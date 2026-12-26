# QR Yarış: Retro F1 Party Racer

Büyük ekranda oynanan, telefonun kumanda olduğu, çok oyunculu retro pixel art F1 party yarışı. Uygulama indirmek veya üye olmak yok: ekrandaki QR kodunu okutan herkes kendi renginde bir arabayla yarışa katılır. 3 tur sonunda podyum ve konfeti gelir, QR'ı yeniden okutmadan tekrar oynanır.

**Made by Berat · BrplT0**

## Özellikler

- **QR ile katılım:** her oyuncuya ayrı renk, lobide takma ad (en çok 10 karakter). Bağlantı koparsa 5 saniye içinde aynı araba ve ilerlemeyle devam edilir.
- **3 pist:** Kolay (Retro Oval), Orta (Monaco Virajları, seyircili ve bayraklı), Zor (Buzlu Pist, kaygan zemin).
- **Nitro:** drift yaptıkça dolar, basınca hız yaklaşık %40 artar.
- **Çarpışma:** Kaos Modu'nda arabalar sekip kıvılcım çıkarır, kapatılınca iç içe geçer. Duvarlarda hafif sekme vardır.
- **Sesler:** geri sayım, motor, nitro, çarpışma, tur ve bitiş sesleri büyük ekrandan çalar. Ses dosyası yoktur, hepsi Web Audio ile üretilir.
- **Ayrıca:** canlı sıralama, ters yön uyarısı, son checkpoint'e dönüş, otomatik gaz ve Android'de titreşim.

## Teknoloji

Node.js, Express, Socket.io, Canvas ve Web Audio. Vanilla JavaScript, build adımı ve veritabanı yok, resim dosyası yok. QR kodu `qrcode` paketiyle üretilir. Sunucu otoriterdir: fizik sunucuda 60 Hz hesaplanır, ekrana saniyede 30 kez gönderilir.

## Kurulum ve çalıştırma

Node.js 18 veya üstü gerekir (geliştirme Node 26 ile yapıldı).

```powershell
npm install
npm start
```

Büyük ekran: <http://localhost:3000/host>

Telefonlar bilgisayarla aynı Wi-Fi'daysa QR doğrudan yerel ağ adresini gösterir.

### Cloudflare tüneli

Farklı ağdaki telefonlar için veya Wi-Fi cihazların birbirini görmesine izin vermiyorsa:

```powershell
winget install --id Cloudflare.cloudflared
```

Kurulumdan sonra yeni bir terminal aç. `npm start` çalışırken ikinci terminalde:

```powershell
cloudflared tunnel --url http://127.0.0.1:3000
```

Çıkan `https://….trycloudflare.com` adresinin sonuna `/host` ekleyip bilgisayarda aç. QR otomatik olarak tünel adresini kullanır. Adres, tünel her açıldığında değişir.

Ortam değişkenleri (isteğe bağlı): `PORT` (varsayılan 3000), `PUBLIC_URL` (QR'da kullanılacak sabit adres).

## Nasıl oynanır

1. Büyük ekranda `/host` sayfasını aç ve `🔊 Sesi Aç`'a bas.
2. Telefonla QR'ı okut ve telefonu **yan çevir**.
3. Moderatör yarışı başlatır. 3 turu ilk bitiren kazanır. İlk araç bitirdikten 20 saniye sonra yarış kapanır.

### Kumanda

| Düğme | İş |
|---|---|
| GAZ | Hızlan |
| SOL / SAĞ | Dön |
| NITRO | Depo doluysa hızlanma |
| ↺ | Son checkpoint'e dön |
| ⇄ Düzen | Sağ ve sol tarafın yerini değiştir |

Yarış sırasında katılan oyuncu sonraki yarışı bekler.

### Moderatör

İlk giren oyuncu moderatördür (👑). Ayrılırsa taç sıradakine geçer. Lobide pisti, `Kaos Modu`'nu ve `Otomatik Gaz`'ı seçer, yarışı başlatır; bitişte `TEKRAR OYNA` veya `LOBİYE DÖN` der. Büyük ekrandaki düğmeler de yarışı başlatıp lobiye döndürebilir.

## Testler

```powershell
npm test        # birim ve bağlantı testleri
npm run load    # 1, 5 ve 8 sahte oyunculu yük testi (Node 22+)
```

## Bilinen sorun

Ara sıra minik takılmalar olabilir. Büyük ekran adresinin sonuna `?perf` eklenince kare süresi ve paket aralığı göstergesi açılır.

## Nasıl geliştirildi

Bu oyun bir game build gününde [Claude Code](https://claude.com/claude-code) ile geliştirildi.
