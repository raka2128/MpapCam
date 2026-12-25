# Panduan Build APK MpapCam via GitHub Actions

Panduan ringkas untuk menghasilkan file **`app-debug.apk`** mandiri (tanpa perlu URL server luar & tanpa Android Studio di komputer).

## 1. Kirim Proyek ke GitHub
1. Buka panel **GitHub** di AI Studio (atau push folder proyek secara manual).
2. Buat repositori baru (boleh *Private* atau *Public*), misalnya `mpapcam-android`.
3. Pastikan file `capacitor.config.json` dan `.github/workflows/build-android-apk.yml` ikut masuk ke branch `main`.

## 2. Pantau / Jalankan Build Otomatis
1. Buka repositori Anda di **github.com**.
2. Masuk ke tab **Actions**.
3. Workflow **Build MpapCam Debug APK** berjalan otomatis setiap ada *push* ke `main`.
   - Untuk menjalankan manual: klik **Build MpapCam Debug APK** → **Run workflow** → pilih `main` → **Run workflow**.
4. Tunggu sekitar **3–6 menit** hingga muncul tanda **centang hijau**.

## 3. Unduh File APK
1. Klik baris build yang berstatus centang hijau.
2. Gulir ke bagian **Artifacts**.
3. Klik **`MpapCam-debug`** untuk mengunduh file `.zip`.
4. Ekstrak file `.zip`, lalu ambil **`app-debug.apk`**.

## 4. Instal di HP Android
1. Kirim `app-debug.apk` ke HP (WhatsApp, Telegram, Google Drive, atau USB).
2. Buka file APK → jika diminta, aktifkan **Izinkan dari sumber ini**.
3. Jika muncul peringatan **Google Play Protect**, pilih **Detail selengkapnya → Tetap instal**.
4. Buka **MpapCam** lalu berikan izin **Kamera** dan **Lokasi (Akurat/Tepat)**.

---
*Kredit Pengembang: Iman (mpap) V.1.0 – Sumedang 2026*
