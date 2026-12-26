# EasyMC Desktop

[![Windows build](https://github.com/MuhammedAliMizrakTR/easymc/actions/workflows/build-windows.yml/badge.svg)](https://github.com/MuhammedAliMizrakTR/easymc/actions/workflows/build-windows.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

`easymc.io` API'si için **Windows masaüstü uygulaması** — ve altında çalışan
**TypeScript kütüphanesi**. Token'ını yapıştır, hesabını al, oturumunu gör,
istersen kendi yerel oturum (auth) sunucunu çalıştır.

> Bu proje, [Cormanz/easymc](https://github.com/Cormanz/easymc) kütüphanesinin
> çatalıdır. Orijinal yazarın emeği ve lisansı korunur — ayrıntılar:
> [CREDITS.md](./CREDITS.md).

---

## ⚠️ Servis durumu (önemli)

| Alan adı | Durum |
| --- | --- |
| `easymc.io` / `api.easymc.io/v1` | **Kalıcı olarak kapalı (2024).** Alan adı park edilmiş: API yerine "This domain may be for sale" HTML sayfası dönüyor. |
| `easymc.org` | **Bilgi sitesi, API'si yok.** Kütüphaneyi ve geçmişini anlatır, GitHub ZIP'ine yönlendirir. `api.easymc.org` diye bir servis yoktur. |

Yani servis başka bir alan adına **taşınmadı**. Bu depo, servis kapalıyken de
çalışan bir istemci sunar:

- Ham HTML/403 yanıtları artık kullanıcıya **anlaşılır tek satırlık mesaj** olarak gösterilir
  (günlük `<!DOCTYPE html>` çöplüğüne dönmez, aynı hata `×N` olarak tek satırda birleşir).
- Arayüzde **"Servis kapalı"** uyarı şeridi ve **Tekrar dene** düğmesi vardır.
- API adresi **değiştirilebilir**: `Hesap → Servis adresi` alanı ya da
  `EASYMC_API_URL` ortam değişkeni. Uyumlu bir sunucu (kendi kurduğun bir
  EasyMC API'si) varsa uygulama ona yönlenir.
- Yerel auth sunucusu, günlük, oturum araçları ve arayüz servis olmadan da çalışır.

## Neden "derlenmiş yapı" yoktu?

Orijinal depo bir **kütüphane**ydi: `npm`'e yayınlanmak üzere tasarlanmıştı, bu
yüzden `.ts` dosyalarının derlenmiş hâli (`.js`) doğrudan kök klasörde
duruyordu ve hiçbir çalıştırılabilir uygulama üretmiyordu. Bu depoda o eksik
kapatıldı:

| Eskiden | Şimdi |
| --- | --- |
| `.ts` ve derlenmiş `.js` dosyaları kökte karışık | Kaynaklar `src/`, çıktı `dist/` (git'e girmez) |
| Derleme betiği yok | `npm run build` → `tsc` + varlık kopyalama |
| Çalıştırılabilir dosya yok | `npm run dist:win` → **NSIS kurulum `.exe`** + **portable `.exe`** |
| Windows paketleme yok | `electron-builder` yapılandırması + GitHub Actions |
| Test yok | `npm test` → API istemcisi, auth sunucusu ve arayüz testleri |

---

## Hızlı başlangıç (kullanıcı)

1. [Releases](https://github.com/MuhammedAliMizrakTR/easymc/releases) sayfasından
   `EasyMC-Desktop-Setup-<sürüm>-x64.exe` dosyasını indir.
2. Kur ve aç. (Kurulum istemiyorsan `EasyMC-Desktop-Portable-<sürüm>-x64.exe`
   tek dosya olarak çalışır.)
3. **Hesap** sekmesine `easymc.io` üzerinden aldığın token'ı yapıştır →
   **Hesabı al**.
4. Kullanıcı adı, UUID ve oturum jetonu anında görünür; kopyalayabilirsin.
5. **Auth sunucusu** sekmesinden yerel oturum sunucusunu başlatıp istemcinin
   `authserver` adresini ona yönlendirebilirsin.

## Hızlı başlangıç (geliştirici)

```bash
git clone https://github.com/MuhammedAliMizrakTR/easymc.git
cd easymc
npm ci                  # bağımlılıklar
npm run build           # TypeScript -> dist/ (ve arayüz dosyaları)
npm start               # uygulamayı geliştirme modunda çalıştır
npm run preview         # arayüzü tarayıcıda demo verilerle göster (:4173)
npm test                # API + auth sunucusu + arayüz testleri
npm run dist:win        # Windows kurulum paketi -> release/
```

Windows'ta üretilen dosyalar:

```
release/
├─ EasyMC-Desktop-Setup-2.1.0-x64.exe      # NSIS kurulum sihirbazı
├─ EasyMC-Desktop-Portable-2.1.0-x64.exe   # kurulumsuz tek dosya
└─ win-unpacked/                           # paketlenmiş uygulama (hata ayıklama)
```

> Not: paketleme komutları Windows'ta sorunsuz çalışır. Linux/macOS üzerinden
> çapraz derleme de mümkündür ama NSIS için Wine gerekebilir; bu yüzden
> depodaki CI iş akışı `windows-latest` üzerinde çalışır.

---

## Uygulama özellikleri

- **Hesap alma** — token → Minecraft kullanıcı adı, UUID ve oturum jetonu
- **Kopyalama** — kullanıcı adı / UUID / oturum tek tıkla panoya
- **Oturum sorgulama** — oturumun süresi dolmuş mu?
- **Sunucuya katılma** — `session/minecraft/join` isteğini doğrudan gönder
- **Yerel auth sunucusu** — `authenticate`, `validate`, `refresh`,
  `session/minecraft/join`, `hasJoined`, `profile` uç noktaları
- **Servis durumu** — kapalı/park edilmiş API için anlaşılır uyarı, tekrar dene
- **Değiştirilebilir API adresi** — uyumlu bir sunucuya yönlendirme (ayar veya `EASYMC_API_URL`)
- **Günlük** — yapılan her isteğin şeffaf kaydı (canlı, tekrar eden hatalar `×N`)
- **Güvenlik** — `contextIsolation`, `sandbox`, CSP, daraltılmış IPC köprüsü;
  token'lar diske **yazılmaz**
- **Atıf** — uygulama içinde "Hakkında" bölümünde tüm emeği geçenler

## Proje yapısı

```
src/
├─ lib/                    # Kütüphane (npm paketi olarak da kullanılabilir)
│  ├─ api.ts               # EasyMC HTTP istemcisi (EasyMC, Alt, EasyMCError)
│  ├─ interfaces.ts        # Tipler
│  ├─ server.ts            # Yerel auth sunucusu (Express) + startAuthServer()
│  └─ index.ts             # Dışa aktarımlar (CommonJS uyumlu)
├─ app/                    # Electron ana süreç
│  ├─ main.ts              # Pencere, IPC, ayarlar, auth sunucusu yönetimi
│  ├─ preload.ts           # contextBridge ile daraltılmış köprü
│  └─ config.ts            # Ürün bilgisi, atıflar, ayar modeli
└─ renderer/               # Arayüz (HTML + CSS + JS, çerçevesiz)
build/                     # Uygulama ikonu (icon.ico, icon.png)
scripts/                   # Derleme yardımcıları (temizleme, varlık kopyalama)
test/                      # node:test + jsdom testleri
.github/workflows/         # Windows CI (derleme, test, sürüm yayınlama)
```

## Kütüphane olarak kullanım

```ts
import easymc from 'easymc';

// 1) Hesabı al
const account = await easymc.redeem('TOKEN');
console.log(account.mcName, account.uuid, account.session);

// 2) Oturum geçerli mi?
const status = await easymc.sessionStatus([account.session]);

// 3) Sunucuya katılma isteği
await easymc.join({ session: account.session, serverId: 'server-hash' });

// 4) Kendi auth sunucunu çalıştır
const server = await easymc.startAuthServer({ port: 32123 });
console.log(server.url); // http://127.0.0.1:32123
```

`require('easymc')` eski (1.x) davranışı korur: doğrudan istemci nesnesini
döndürür.

### Bot / paket düzeyinde istemci (isteğe bağlı)

`mineflayer` ve `minecraft-protocol` **isteğe bağlı** bağımlılıklardır; yalnızca
kullanacaksan kur:

```bash
npm install mineflayer minecraft-protocol
```

```ts
const bot = await easymc.createBot('TOKEN', { host: 'play.example.net' });
bot.on('chat', (player, message) => console.log(`${player}: ${message}`));
```

## Testler

```bash
npm test
```

- `test/smoke.test.mjs` — sahte bir EasyMC API'sine karşı istemci, hata
  eşlemesi, oturum/join çağrıları ve auth sunucusunun tüm uç noktaları
- `test/renderer.test.mjs` — gerçek `index.html` + `renderer.js`, jsdom
  içinde sahte köprüyle: token alma, gezinme, hata gösterimi, proxy başlatma
- `test/main.test.mjs` — sahte `electron` modülüyle gerçek ana süreç: IPC
  sözleşmesi, ayar kalıcılığı (token yazılmaz), API adresi doğrulaması, auth
  sunucusunun başlatılıp durdurulması

Toplam **26 test**; hiçbiri gerçek ağa çıkmaz.

Park edilmiş alan adı (HTML yanıtı) davranışı da ayrıca test edilir.

## Sürüm yayınlama

```bash
git tag v2.1.0
git push origin v2.1.0
```

Etiket itildiğinde GitHub Actions paketi üretir ve `.exe` dosyalarını sürüme
ekler. Ayrıntılar: [docs/BUILDING.md](./docs/BUILDING.md).

---

## Emeği geçenler

Bu uygulama tek kişilik bir iş değil; sıralama katkı sırasına göredir:

1. **Corman (Cormanz)** — orijinal `easymc` kütüphanesi, API istemcisi ve auth
   proxy tasarımı. MIT, © 2021 CormanYT.
2. **Mualiy** — prebuild (derlenmiş) uygulama fikri ve ön derleme çalışmaları.
3. **MuhammedAliMizrakTR** — TypeScript derleme hattı, Electron arayüzü, NSIS
   kurulum paketi, CI ve bakım.

Ayrıntılı atıf ve lisans bilgisi: [CREDITS.md](./CREDITS.md).

## Lisans

[MIT](./LICENSE) — orijinal telif hakkı bildirimi korunmuştur.

## Yasal uyarı

Bu yazılım **eğitim** ve **kişisel kullanım** içindir. Yalnızca **kendi**
hesaplarınla kullan. Minecraft / Microsoft kullanım koşullarına ve `easymc.io`
şartlarına uymak kullanıcının sorumluluğundadır. Proje; captcha aşma, toplu
hesap üretme veya hesap satışı gibi işlevler **içermez**. Yazılım "olduğu gibi"
sunulur, hiçbir garanti verilmez.

---

## English summary

**EasyMC Desktop** is a Windows desktop app (Electron + TypeScript) built on top
of the original [`easymc`](https://github.com/Cormanz/easymc) library by
**Corman (Cormanz)**, with prebuilt-app work by **Mualiy** and Windows packaging
by **MuhammedAliMizrakTR**.

The original repository was an npm *library* — that is why it had no compiled,
runnable build. This fork adds a real build pipeline (`src/` → `dist/`), an
Electron UI, an NSIS installer + portable `.exe` via `electron-builder`, a local
auth proxy server, and a CI workflow that produces the Windows artifacts.

```bash
npm ci && npm run build && npm test   # verify
npm run dist:win                      # build the Windows installers
```

Licensed under MIT; all original copyright notices are preserved. For
educational and personal use only — respect the Minecraft/Microsoft and
easymc.io terms of service.
