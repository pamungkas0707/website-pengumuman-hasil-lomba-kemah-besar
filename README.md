# Rekap Nilai Kemah Besar 2026 (GitHub Pages + Google Apps Script API)

1. Buka `apps-script/Code.gs` di Google Apps Script, tempelkan isinya, lalu **Deploy > New deployment > Web app** dengan akses **Anyone** (agar `POST` dari GitHub Pages bisa diterima).
2. Salin URL `/exec` hasil deploy, lalu buka `index.html` dan ganti:
   ```js
   const API_URL = 'GANTI_DENGAN_URL_EXEC_APPS_SCRIPT_ANDA';
   ```
3. Push repository ini ke GitHub, lalu aktifkan **Settings > Pages** (`main` / root).
4. Akses:
   - Pengumuman: `https://USERNAME.github.io/NAMA_REPO/`
   - Admin: `https://USERNAME.github.io/NAMA_REPO/?page=admin`
