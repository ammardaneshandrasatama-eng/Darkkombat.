# Cara memasang server online Dark Kombat (langkah demi langkah)

Online (Ranked, Room, Peringkat, toko) butuh SERVER milikmu. Game di itch.io / Play Store hanya "klien"; tanpa server, mode online hanya menampilkan "Server online belum diatur".

## A. Pasang server di Render.com (paling mudah)
1. Buat akun di https://render.com lalu buat repo GitHub baru dan upload isi folder `release/` ini (folder `server/`, `public/`, `render.yaml`, dll).
2. Di Render: **New +** -> **Blueprint** -> pilih repo itu (render.yaml akan dipakai) -> Apply.
3. Tunggu status **Live**. Salin URL layanan, misalnya `https://dark-kombat-server.onrender.com`.
4. Tes di browser: buka `https://dark-kombat-server.onrender.com/health`. Harus tampil `{"ok":true,...}`.
5. Alamat WebSocket game = URL yang sama dengan `wss://` di depan: `wss://dark-kombat-server.onrender.com`.
Catatan: paket gratis Render "tidur" saat sepi (koneksi pertama bisa 30-60 detik) dan data pemain hilang saat redeploy kecuali memakai Disk berbayar (set DATA_FILE ke path Disk). Untuk game sungguhan pakai VPS/Fly.io dengan volume.

## B. Bangun game dengan alamat server
```
python3 build.py wss://dark-kombat-server.onrender.com
```
Hasil: `dist/dark-kombat-itch.zip` (itch.io) dan `dist/android-www/` (Android).

## C. itch.io
1. Dashboard -> Create new project -> Kind of project: **HTML**.
2. Upload `dist/dark-kombat-itch.zip` -> centang **This file will be played in the browser**.
3. Embed options: **Viewport 960 x 540**, centang **Mobile friendly**, **Fullscreen button**, **Automatically start on page load** (opsional).
4. Di tablet: tekan tombol layar penuh itch (atau layar pertama game akan meminta layar penuh saat disentuh) supaya tombol ULTI/TENDANG/PUKUL tidak terpotong.
5. Buka game -> Pengaturan -> **TES KONEKSI**: harus menampilkan HTTP OK dan WebSocket TERHUBUNG.

## D. Pembayaran skin premium (top up)
### itch.io / web (Stripe)
1. Stripe Dashboard (mode LIVE) -> Payment Links -> buat 1 link per skin ($5). Catat URL (`https://buy.stripe.com/...`) dan ID link (`plink_...`).
2. Stripe -> Developers -> Webhooks -> Add endpoint: `https://SERVERMU/api/stripe`, event **checkout.session.completed**. Salin **Signing secret** (`whsec_...`).
3. Di Render -> Environment, isi:
   - `STRIPE_WEBHOOK_SECRET` = whsec_...
   - `SHOP_JSON` = `[{"id":"cos_ghost","name":"COSPLAY HANTU UNGU","price":"$5","url":"https://buy.stripe.com/AAA","plink":"plink_AAA","playId":"cos_ghost"}, ...]`
4. Alur: pemain tekan BELI -> halaman Stripe (game menambahkan `client_reference_id`) -> bayar -> Stripe memanggil webhook -> server memberi skin -> pemain tekan CEK PEMBELIAN.
### Google Play (WAJIB Play Billing)
Google melarang penjualan item digital di aplikasi Play Store lewat Stripe. Untuk versi Android: buat produk **in-app (non-consumable)** di Play Console dengan product id sama seperti `playId`, pasang plugin `cordova-plugin-purchase` di proyek Capacitor, dan isi di server: `PLAY_PACKAGE` (package name) dan `GOOGLE_SA_JSON` (JSON service account yang diberi akses Play Console). Server memverifikasi token pembelian ke Google sebelum memberi item (`POST /api/play/verify`).
### Sebelum rilis
Lakukan 1 pembelian nyata kecil di tiap platform (lalu refund) untuk memastikan pemain menerima skin. Kode pembayaran ini belum pernah diuji dengan akun Stripe/Google milikmu.
