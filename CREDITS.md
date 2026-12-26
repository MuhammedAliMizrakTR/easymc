# Emeği geçenler / Credits

Bu proje, başkasının emeği üzerine kurulmuştur ve bunu açıkça belirtir.
Sıralama katkının niteliğine göredir; orijinal yazar her zaman ilk sıradadır.

## 1. Orijinal yazar — Corman (Cormanz)

- **Katkı:** `easymc` kütüphanesinin tamamı — EasyMC API istemcisi
  (`api.js`), tip tanımları (`interfaces`), auth proxy sunucusu (`server.js`)
  ve `index` giriş noktası.
- **Depo:** <https://github.com/Cormanz/easymc>
- **npm:** <https://www.npmjs.com/package/easymc>
- **Lisans:** MIT — Copyright (c) 2021 CormanYT

Bu çatal, aşağıdaki dosyaların yeniden düzenlenmiş sürümlerini içerir:

| Bu depo | Orijinal |
| --- | --- |
| `src/lib/api.ts` | `api.ts` |
| `src/lib/interfaces.ts` | `interfaces.ts` |
| `src/lib/server.ts` | `server.ts` |
| `src/lib/index.ts` | `index.ts` |

Orijinal telif hakkı bildirimi `LICENSE` dosyasında **aynen** korunmuştur.

## 2. Prebuild (derlenmiş) uygulama — Mualiy

- **Katkı:** Projenin derlenmiş bir masaüstü uygulaması olarak dağıtılması
  fikri ve ön derleme (prebuild) çalışmaları.
- Bu depodaki masaüstü istemcisi, Mualiy'in prebuild çalışmasının devamı
  niteliğindedir.

## 3. Windows paketleme, arayüz ve bakım — MuhammedAliMizrakTR

- **Katkı:** TypeScript derleme hattı (`tsconfig`, `scripts/`), Electron ana
  süreç + güvenli preload köprüsü, arayüz (`src/renderer/`), yerel auth
  sunucusunun genişletilmesi (`hasJoined`, `profile`, hata yönetimi), NSIS +
  portable paketleme, GitHub Actions iş akışı ve testler.
- **Depo:** <https://github.com/MuhammedAliMizrakTR/easymc>

## Teşekkürler

- **Minecraft ekosistemi:** `minecraft-protocol`, `mineflayer`,
  `minecraft-data` ve `express`/`got` gibi açık kaynak projelerin
  geliştiricilerine.
- **easymc.io:** API ve istemci hizmetini sağlayan ekibe.

## Neler değişti? (özet)

Orijinalden farklı olarak, teknik olarak:

1. **Derleme:** Kaynaklar `src/` altında, çıktı `dist/` altında; `npm run build`
   ile üretilir (git'e girmez). Eski depoda derlenmiş `.js` dosyaları elle
   kökte tutuluyordu.
2. **Masaüstü uygulaması:** Electron ana süreç, `contextBridge` tabanlı
   daraltılmış IPC köprüsü, CSP'li arayüz.
3. **Paketleme:** `electron-builder` ile NSIS kurulum paketi ve portable `.exe`.
4. **Auth sunucusu:** IP başlığı olmadığında çöken `setserver` hatası giderildi;
   `hasJoined` ve `profile` uç noktaları eklendi; oturum/join durumu bellekte
   tutuluyor.
5. **İsteğe bağlı bağımlılıklar:** `mineflayer` ve `minecraft-protocol` artık
   yalnızca gerektiğinde yükleniyor (`require` çağrısı anında), böylece
   masaüstü uygulaması bunlar olmadan da çalışıyor.
6. **Güvenlik/ağ:** Zaman aşımı, tekrar deneme politikası (token harcayan
   isteklerde **tekrar yok**), okunabilir `EasyMCError` mesajları.
7. **Testler:** Sahte API'ye karşı kütüphane testleri ve jsdom ile arayüz
   testleri.

Davranış olarak **kaldırılan** hiçbir şey yok; captcha aşma veya toplu hesap
üretme gibi işlevler ise bilinçli olarak **eklenmedi**.
