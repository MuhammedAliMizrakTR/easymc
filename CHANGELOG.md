# Değişiklik günlüğü

## 2.1.0 — 2026-12-25

**Servis kapalıyken doğru davranış + yapılandırılabilir API adresi.**

- `easymc.io` servisinin kalıcı olarak kapandığı ve alan adının park edildiği
  tespit edildi; `easymc.org`'un **API'si olmadığı** (yalnızca bilgi sitesi)
  doğrulandı ve dokümanlara işlendi.
- API yerine HTML dönen yanıtlar (park edilmiş alan adı, proxy hata sayfası,
  yanlış `baseUrl`) artık **kısa, anlaşılır tek satırlık hata** üretir
  (280 karakter sınırı, ham HTML gösterilmez).
- Arayüzde **"Servis kapalı"** uyarı şeridi + **Tekrar dene**.
- Ayar olarak **API adresi** (`Hesap → Servis adresi`, `apiBaseUrl`) ve
  `EASYMC_API_URL` ortam değişkeni; geçersiz değerler varsayılana döner.
- Günlükte tekrar eden satırlar `×N` olarak tek satırda birleşir (spam yok).
- Ağ hataları Türkçeleştirildi (`ENOTFOUND`, `ETIMEDOUT`, zaman aşımı…).
- "Hakkında" bölümüne **Servis durumu** kartı ve `easymc.org` bağlantısı.
- Testler: 26 (HTML/park edilmiş yanıt, servis şeridi, API adresi doğrulaması,
  günlük birleştirme dahil).

## 2.0.1 — 2026-12-25

- Ana süreç testleri (sahte `electron`), ayar doğrulaması (`sanitizeSettings`).
- Testler ağa çıkmaz (`EASYMC_SKIP_NETWORK`).

## 2.0.0 — 2026-12-25

- İlk masaüstü sürümü: `src/` → `dist/` derleme hattı, Electron arayüzü,
  yerel auth sunucusu, NSIS kurulum + portable `.exe`, Windows CI, 22 test.
