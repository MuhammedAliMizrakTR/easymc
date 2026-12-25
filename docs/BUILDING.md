# Derleme ve Windows paketleme rehberi

Bu belge, projenin kaynaktan Windows `.exe` dosyasına giden yolunu adım adım
anlatır. Eğitim amaçlıdır: her adımda "ne oluyor?" sorusunun cevabı da var.

## 0. Gereksinimler

| Araç | Sürüm | Neden |
| --- | --- | --- |
| Node.js | 18+ (önerilen 22 LTS) | TypeScript derlemesi, Electron, testler |
| npm | 9+ | `npm ci`, `workspaces` gerekmez |
| Git | — | kaynak |
| (yalnızca paketleme) | — | NSIS kurulum dosyası üretimi |

Windows'ta ek bir araç gerekmez. Linux/macOS'ta NSIS üretmek isterseniz
`electron-builder` bazı adımlarda Wine'a ihtiyaç duyabilir; bu yüzden bu depoda
CI, `windows-latest` üzerinde çalışır.

## 1. Bağımlılıklar

```bash
npm ci                 # package-lock.json'a birebir uyan kurulum
npm ci --omit=optional # masaüstü uygulaması için önerilen (daha küçük)
```

`mineflayer` ve `minecraft-protocol` **isteğe bağlıdır**: kod bunları yalnızca
`createBot()` / `createClient()` çağrıldığında `require` eder. Masaüstü
uygulaması bu iki paketi kullanmadığı için CI'da kurulmaz; bu, paket boyutunu
ve kurulum süresini ciddi biçimde düşürür.

## 2. Derleme (TypeScript → JavaScript)

```bash
npm run build
```

Bu komut üç şey yapar:

1. `scripts/clean.mjs` → `dist/` silinir (temiz derleme).
2. `tsc -p tsconfig.json` → `src/**/*.ts` dosyaları `dist/**/*.js` + `.d.ts`
   olarak derlenir (`module: commonjs`, `target: ES2020`).
3. `scripts/copy-assets.mjs` → `src/renderer/` (HTML/CSS/JS) ve uygulama ikonu
   `dist/app/` altına kopyalanır. TypeScript arayüz dosyalarını derlemez;
   bu yüzden ayrı bir kopyalama adımı gerekir.

Çıktı:

```
dist/
├─ lib/          # kütüphane (package.json "main" buraya bakar)
│  ├─ index.js
│  ├─ api.js
│  ├─ server.js
│  └─ *.d.ts
└─ app/
   ├─ main.js    # Electron ana süreç (paketlenmiş uygulamanın girişi)
   ├─ preload.js
   ├─ config.js
   ├─ icon.png
   └─ renderer/  # index.html, styles.css, renderer.js
```

## 3. Geliştirme modunda çalıştırma

```bash
npm start       # derle + electron dist/app/main.js
npm run dev     # aynısı + DevTools açık
npm run preview # arayüzü tarayıcıda göster (http://localhost:4173, demo veriler)
```

`npm run preview`, gerçek `index.html`/`styles.css`/`renderer.js` dosyalarını
`.preview/` altına kopyalar ve `window.easymc` köprüsünü sahte verilerle
doldurur. Electron açmadan arayüzü görmek / göstermek için idealdir; **gerçek
API çağrısı yapılmaz**.

## 4. Testler

```bash
npm run typecheck   # sadece tip kontrolü
npm test            # derle + tüm testler
```

Testler `node:test` kullanır (ek test çatısı yok):

- `test/smoke.test.mjs`: `node:http` ile sahte bir EasyMC API'si ayağa
  kaldırılır; istemci, hata eşlemesi, `session/status`, `session/join`, skin
  indirme ve yerel auth sunucusunun tüm uç noktaları denenir.
- `test/renderer.test.mjs`: jsdom, gerçek `index.html`'i yükler; `window.easymc`
  köprüsü sahte nesneyle değiştirilir ve gerçek `renderer.js` çalıştırılır.
  Böylece Electron açmadan arayüz davranışı doğrulanır.

## 5. Windows paketi

```bash
npm run dist:win            # NSIS + portable (x64)
npm run dist:win:portable   # sadece portable
npm run pack                # release/win-unpacked (kurulumsuz, hata ayıklama)
```

`electron-builder` yapılandırması `package.json` içindeki `build` alanındadır:

- **`appId`**: `io.easymc.desktop` — Windows'un uygulama kimliği.
- **`productName`**: `EasyMC Desktop` — kurulum, kısayol ve pencere adı.
- **`extraMetadata.main`**: `dist/app/main.js` — paketlenmiş uygulamanın giriş
  noktası. `package.json`'ın kendi `main` alanı kütüphane için
  `dist/lib/index.js` olarak kalır; böylece aynı depo hem npm paketi hem
  masaüstü uygulaması olarak kullanılabilir.
- **`win.target`**: `nsis` (kurulum sihirbazı) + `portable` (tek dosya).
- **`nsis`**: kurulum klasörü seçilebilir, masaüstü ve başlat menüsü kısayolu
  oluşturur, `perMachine: false` (yönetici izni gerektirmez).
- **`files`**: yalnızca `dist/**`, `package.json`, `LICENSE`, `CREDITS.md`
  paketlenir — kaynak `.ts` dosyaları ve harita (`.map`) dosyaları **girmez**.

Çıktı `release/` klasöründedir:

```
EasyMC-Desktop-Setup-<sürüm>-x64.exe
EasyMC-Desktop-Portable-<sürüm>-x64.exe
```

## 6. CI (GitHub Actions)

`.github/workflows/build-windows.yml` iki iş çalıştırır:

| İş | Çalıştığı yer | Ne yapar |
| --- | --- | --- |
| `test` | `ubuntu-latest` | `npm ci --omit=optional`, `typecheck`, `npm test` |
| `windows` | `windows-latest` | derleme + `electron-builder`, `.exe` dosyalarını **artifact** olarak yükler |

- Her dal/PR itişinde çalışır → artifact: **EasyMC-Desktop-Windows-x64**
- `v*` etiketi itildiğinde ek olarak GitHub sürümü oluşturur ve `.exe`
  dosyalarını sürüme ekler:

```bash
git tag v2.0.0
git push origin v2.0.0
```

## 7. Kod imzalama (isteğe bağlı)

İmzasız `.exe` dosyaları Windows SmartScreen'de "bilinmeyen yayıncı" uyarısı
gösterir. Kendi sertifikan varsa:

```powershell
$env:CSC_LINK = "C:\yol\sertifika.pfx"
$env:CSC_KEY_PASSWORD = "parola"
npm run dist:win
```

Sertifika yoksa CI'da `CSC_IDENTITY_AUTO_DISCOVERY: false` ayarlıdır; imzalama
adımı atlanır.

## 8. Sık karşılaşılan sorunlar

| Belirti | Sebep / çözüm |
| --- | --- |
| `Cannot find module 'electron'` | `npm ci` çalıştırılmamış; Electron ikili dosyası indirilmediyse `ELECTRON_SKIP_BINARY_DOWNLOAD` değişkenini kaldır. |
| `unable to verify the first certificate` | Kurumsal proxy/CA. `NODE_EXTRA_CA_CERTS=/yol/ca.crt` ayarla. |
| `electron-builder` indirme hatası | Ağ/önbellek. `ELECTRON_MIRROR` veya `--publish never` ile tekrar dene. |
| Arayüz boş açılıyor | `dist/app/renderer/` kopyalanmamış → `node scripts/copy-assets.mjs`. |
| Port kullanımda (`EADDRINUSE`) | Auth sunucusu portunu değiştir (Ayarlar/arayüz: 32123). |

## 9. Mimari özeti

```
┌──────────────────────────────┐
│ renderer (sandbox, CSP)      │  HTML/CSS/JS — Node erişimi YOK
│  window.easymc (bridge)      │
└──────────────┬───────────────┘
               │ ipcRenderer.invoke(...)
┌──────────────▼───────────────┐
│ preload.ts (contextBridge)   │  yalnızca beyaz listedeki metotlar
└──────────────┬───────────────┘
┌──────────────▼───────────────┐
│ main.ts (Node)               │  ipcMain.handle, ayarlar, pencere
└──────────────┬───────────────┘
┌──────────────▼───────────────┐
│ src/lib (easymc)             │  got → api.easymc.io
│  • EasyMC / Alt              │  express → yerel auth sunucusu
└──────────────────────────────┘
```

Arayüz hiçbir zaman doğrudan ağa çıkmaz ve `require` edemez: tüm yetkiler ana
süreçtedir, köprü yalnızca gerekli metotları açar. Token'lar yalnızca bellekte
tutulur; ayar dosyasına (`%APPDATA%/EasyMC Desktop/settings.json`) yazılmaz.
