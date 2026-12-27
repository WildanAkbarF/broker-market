# BROKER MARKET — Desktop UI + Login Discord OAuth2

## Cara Menjalankan (Tanpa `npm install`)
```powershell
node server.js
```
Lalu buka **http://localhost:3000** di browser.

## Cara Aktifkan Login Akun Discord Asli (2 Menit)
1. Buka **https://discord.com/developers/applications** → klik **New Application** → buat aplikasi (misal: `BROKER MARKET`).
2. Masuk ke menu **OAuth2**:
   - Salin **Client ID** dan **Client Secret**.
   - Di bagian **Redirects**, tambahkan:
     `http://localhost:3000/auth/discord/callback`
   - Klik **Save Changes**.
3. Buka file `.env` di folder ini dan tempelkan:
   ```env
   PORT=3000
   DISCORD_CLIENT_ID=isi_client_id_disini
   DISCORD_CLIENT_SECRET=isi_client_secret_disini
   DISCORD_REDIRECT_URI=http://localhost:3000/auth/discord/callback
   ```
4. Jalankan ulang `node server.js` dan klik **Login Discord** di header!
