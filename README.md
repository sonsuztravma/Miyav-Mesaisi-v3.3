# 🐾 Miyav Mesaisi

Sıcak evinde minik patili dostlarına bakabileceğin, Phaser 4 + TypeScript ile geliştirilmiş sevimli bir kedi bakım oyunu.

## Özellikler
- **3 Oda & 2 Ev:** Ana Oda, Mama & Su Odası, Kum Odası ve 20 kediden sonra otomatik açılan bahçeli **2. Ev** (toplam 40 kedi kapasitesi).
- **8 Kedi Türü & 5 Kişilik:** Her kedinin kendine özgü davranışı, favori oyuncağı ve mutluluk geçmişi (**Kedi Günlüğü**).
- **Etkileşimli Oyuncak Çubuğu:** Açılan oyuncaklara tıklayarak sabit oyuncak seçebilir veya otomatik favori modunda oynatabilirsin.
- **Hızlı Bakım & Canlı Alt Odalar:** Mama/Kum odalarında `[R]` veya **⚡ Hepsini Bak** butonuyla eksik kapları sırayla doldur/temizle; acıkan veya tuvalet bekleyen kedileri alt odalarda gör.
- **Koltukta Dinlen, Fotoğraf Albümü & Çoklu Kayıt:** Koltuğa uzanıp kedilerle kucaklaş, polaroid fotoğraf çekip indir, 12 slota kadar notlu kayıt tut.
- **Tamamen Çevrimdışı / CDN'siz:** Phaser 4.2.1 yerel olarak `vendor/phaser.min.js` içinde sunulur.

## Yerel Geliştirme

> **Önemli:** `index.html` dosyasını doğrudan `file://` ile açmayın; tarayıcı CORS kısıtlamaları nedeniyle animasyon paketleri ve ses dosyaları yüklenmez. Aşağıdaki yerel sunucuyu kullanın.

```bash
npm install
npm run typecheck
npm run build
npm run dev
```

Tarayıcıda şu adresi açın: `http://127.0.0.1:4173/`

## GitHub Pages ile Yayınlama

1. GitHub'da yeni bir depo (repository) oluşturun.
2. Bu klasörde git başlatıp dosyaları `main` dalına gönderin:
   ```bash
   git init -b main
   git add .
   git commit -m "Miyav Mesaisi v3.2"
   git remote add origin https://github.com/<KULLANICI>/<REPO>.git
   git push -u origin main
   ```
3. GitHub deposunda **Settings → Pages → Build and deployment → Source** bölümünden **GitHub Actions** seçin (otomatik `.github/workflows/pages.yml` çalışır ve `typecheck + build` sonrası yayınlar).
   - Alternatif olarak **Deploy from a branch** → `main` / `/ (root)` seçseniz de `dist/bundle.js` ve `vendor/phaser.min.js` repoda olduğu için oyun doğrudan çalışır.

## Lisanslar
Üçüncü taraf paket lisansları için [LICENSES.txt](LICENSES.txt) dosyasına bakabilirsiniz.
