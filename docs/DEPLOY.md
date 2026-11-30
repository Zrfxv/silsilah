# Panduan Deploy ke Server (Docker, akses IP publik)

Panduan ini untuk server Linux (contoh Ubuntu 22.04/24.04) yang diakses lewat `http://IP_PUBLIK:3000`, tanpa domain dan tanpa HTTPS. Ganti `IP_PUBLIK` dengan IP server Anda.

Arsitektur: container `app` (Next.js) terbuka di port 3000, container `db` (PostgreSQL 16) hanya terhubung ke jaringan internal compose. Mailpit tidak dipakai di produksi. File yang dipakai: `compose.prod.yaml`.

> Peringatan: lewat HTTP biasa, kata sandi dan cookie login dikirim tanpa enkripsi. Cukup untuk uji coba atau jaringan tepercaya. Pasang domain dan HTTPS (bagian 11) sebelum dipakai luas.

## 1. Persiapan server

```
sudo apt update && sudo apt -y upgrade
sudo apt -y install git ca-certificates curl ufw
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER      # keluar lalu masuk SSH lagi
docker --version && docker compose version
```

## 2. Firewall

Buka hanya SSH dan port aplikasi. Jangan buka 5432.

```
sudo ufw allow OpenSSH
sudo ufw allow 3000/tcp
sudo ufw enable
sudo ufw status
```

Jika penyedia VPS punya firewall/security group sendiri, buka juga TCP 3000 di sana.

Catatan: port yang dipublikasikan Docker melewati aturan UFW. Karena `db` tidak mempublikasikan port apa pun, database tetap tidak terjangkau dari luar.

## 3. Ambil kode

```
git clone https://github.com/Zrfxv/silsilah.git
cd silsilah
git checkout main      # atau cabang yang ingin dideploy
```

## 4. Atur environment

```
cp .env.example .env
nano .env
```

Isi nilai berikut (hapus tanda `#` pada baris produksi):

| Variabel | Nilai |
| --- | --- |
| `POSTGRES_PASSWORD` | hasil `openssl rand -hex 24` |
| `AUTH_SECRET` | hasil `openssl rand -base64 32` |
| `APP_URL` | `http://IP_PUBLIK:3000` |
| `AUTH_URL` | sama dengan `APP_URL` |
| `AUTH_TRUST_HOST` | `true` |
| `TRUST_PROXY` | `false` (belum ada reverse proxy) |
| `SEED_SUPERADMIN_EMAIL` | email superadmin Anda |
| `SEED_SUPERADMIN_PASSWORD` | kata sandi kuat (ganti setelah login pertama jika perlu) |
| `MAIL_PROVIDER` dan kredensialnya | lihat bagian 5 |

Baris `DATABASE_URL` di `.env` diabaikan oleh `compose.prod.yaml`, yang menyusunnya dari `POSTGRES_PASSWORD`. Jangan commit `.env` (sudah di `.gitignore`).

Soal cookie: Auth.js menentukan flag `Secure` dari protokol `AUTH_URL`. Dengan `http://` cookie dikirim tanpa `Secure`, sehingga login berfungsi lewat HTTP. Jika `AUTH_URL` salah atau berbeda dengan alamat di browser, login akan gagal atau berulang kembali ke halaman login.

## 5. Email

Tautan atur kata sandi dikirim lewat email dan memakai `APP_URL`, jadi tautannya berisi `http://IP_PUBLIK:3000/...`. Pilih salah satu:

Resend (paling mudah):
```
MAIL_PROVIDER=resend
RESEND_API_KEY=re_xxx
MAIL_FROM=Silsilah <no-reply@domain-anda>
```
Resend mewajibkan domain pengirim yang terverifikasi untuk mengirim ke alamat sembarang. Tanpa domain, hanya pengirim uji `onboarding@resend.dev` ke email pemilik akun Resend yang berfungsi.

SMTP (Gmail, penyedia SMTP, dll.):
```
MAIL_PROVIDER=smtp
SMTP_HOST=smtp.contoh.com
SMTP_PORT=587
SMTP_USER=...
SMTP_PASS=...
MAIL_FROM=Silsilah <alamat@contoh.com>
```
Gunakan port 587 (STARTTLS). Port 465 (TLS langsung) tidak didukung oleh konfigurasi saat ini. Banyak penyedia VPS memblokir port 25 keluar.

Jika email belum siap, admin dapat membuat akun lalu mengirim ulang tautan lewat endpoint `POST /api/persons/[id]/setup-mail` setelah SMTP/Resend benar.

## 6. Build dan jalankan

```
docker compose -f compose.prod.yaml up -d --build
docker compose -f compose.prod.yaml ps
docker compose -f compose.prod.yaml logs -f app
```

Saat start, container `app` menjalankan `prisma migrate deploy` otomatis sebelum server berjalan, jadi skema database selalu mengikuti versi kode. Build pertama memerlukan beberapa menit.

## 7. Superadmin awal (otomatis)

Saat container `app` start, skrip `docker-entrypoint.sh` menjalankan migrasi, lalu seed jika `SEED_SUPERADMIN_EMAIL` terisi. Seed bersifat idempoten: jika email sudah ada, akun dan kata sandinya tidak diubah. Hasilnya tercatat di log:

```
docker compose -f compose.prod.yaml logs app | grep '\[seed\]'
```

Pesan yang mungkin muncul: `Superadmin ... dibuat`, `... sudah ada ... dilewati`, atau `Gagal: ...` (aplikasi tetap berjalan).

Jika `.env` diubah setelah superadmin pernah dibuat (misalnya kata sandi diganti), kata sandi lama tetap berlaku. Untuk menimpa kata sandi satu kali, tambahkan `SEED_SUPERADMIN_RESET_PASSWORD=true` di `.env`, jalankan ulang:

```
docker compose -f compose.prod.yaml up -d --force-recreate app
```

lalu hapus baris tersebut. Seed juga bisa dijalankan manual: `docker compose -f compose.prod.yaml exec app npx prisma db seed`.

### Login gagal padahal `.env` sudah diisi

1. Cek log seed (perintah di atas). Jika tidak ada baris `[seed]`, image lama masih dipakai: jalankan `docker compose -f compose.prod.yaml up -d --build`.
2. Cek nilai yang dibaca container: `docker compose -f compose.prod.yaml exec app sh -c 'echo "[$SEED_SUPERADMIN_EMAIL]"'`. Email dibandingkan tanpa membedakan huruf besar/kecil dan spasi di tepi dihapus.
3. Karakter `$` di nilai `.env` ditafsirkan Docker Compose sebagai variabel. Tulis `$$` untuk satu `$` (atau hindari `$`), lalu recreate container. Hindari juga tanda kutip di sekitar nilai kecuali diperlukan.
4. Pesan "Terlalu banyak percobaan gagal" berarti pembatas login aktif (10 gagal per 15 menit per email). Tunggu 15 menit atau restart: `docker compose -f compose.prod.yaml restart app`.
5. Pesan "Email atau kata sandi salah" berarti akun tidak ada atau kata sandi berbeda dari yang tersimpan (lihat `SEED_SUPERADMIN_RESET_PASSWORD` di atas).

## 8. Verifikasi

```
docker compose -f compose.prod.yaml ps                 # app dan db: healthy/running
curl -I http://localhost:3000/login                    # HTTP 200, memuat header keamanan (X-Frame-Options, Content-Security-Policy, dst.)
ss -tlnp | grep -E '3000|5432'                         # 3000 terbuka, 5432 tidak ada
```

Dari komputer Anda: buka `http://IP_PUBLIK:3000`, login dengan superadmin, tambah satu orang dengan email, lalu pastikan email atur kata sandi tiba dan tautannya memakai IP publik. Buka juga satu halaman bagan (`/bagan/<id>`) karena query rekursifnya baru teruji di PostgreSQL nyata saat ini.

Cek foto: unggah satu foto pada sebuah orang, lalu jalankan:
```
docker compose -f compose.prod.yaml exec app ls -l /app/uploads   # berkas milik node, nama acak
docker compose -f compose.prod.yaml exec app id                   # uid=1000(node)
docker volume ls | grep uploads-data
curl -I http://localhost:3000/api/persons/ID/photo                # 401 tanpa login
```

Dari luar server, `nc -zv IP_PUBLIK 5432` harus gagal.

## 9. Update versi

```
cd silsilah
git pull
docker compose -f compose.prod.yaml up -d --build
docker image prune -f
```

Migrasi baru dijalankan otomatis saat container start. Lakukan backup (bagian 10) sebelum update yang berisi migrasi.

## 10. Backup dan restore

Data tersimpan di dua volume Docker: `db-data` (database) dan `uploads-data` (foto orang di `/app/uploads`). Keduanya persisten dan tidak hilang saat container dibuat ulang. Backup keduanya bersamaan agar foto sesuai dengan database. Nama lengkap volume diawali nama folder proyek (misal `silsilah_uploads-data`, cek dengan `docker volume ls`). Hindari `docker compose down -v` karena menghapus volume.

Backup:
```
mkdir -p ~/backup
docker compose -f compose.prod.yaml exec -T db pg_dump -U silsilah -d silsilah -Fc > ~/backup/silsilah-$(date +%F).dump
```

Backup harian lewat cron (`crontab -e`, sesuaikan path):
```
0 2 * * * cd /home/USER/silsilah && docker compose -f compose.prod.yaml exec -T db pg_dump -U silsilah -d silsilah -Fc > /home/USER/backup/silsilah-$(date +\%F).dump && find /home/USER/backup -name 'silsilah-*.dump' -mtime +14 -delete
```

Backup foto:
```
docker run --rm -v silsilah_uploads-data:/data:ro -v "$PWD":/backup alpine tar czf /backup/uploads-$(date +%F).tgz -C /data .
```

Restore foto (menimpa isi volume; hentikan app dulu):
```
docker compose -f compose.prod.yaml stop app
docker run --rm -v silsilah_uploads-data:/data -v "$PWD":/backup alpine sh -c "rm -rf /data/* && tar xzf /backup/uploads-2025-01-01.tgz -C /data && chown -R 1000:1000 /data"
docker compose -f compose.prod.yaml start app
```

App berjalan sebagai user `node` (uid 1000). Volume bernama baru mewarisi kepemilikan dari image sehingga langsung bisa ditulis. Bila memakai bind mount (`./uploads:/app/uploads`), jalankan `sudo chown -R 1000:1000 ./uploads` sekali. Volume lama dari versi sebelumnya yang dimiliki root perlu perintah `chown` yang sama.

Simpan salinan di luar server (misal `scp` atau `rclone`). Backup di server yang sama tidak melindungi dari kerusakan disk.

Restore (menimpa data saat ini):
```
docker compose -f compose.prod.yaml stop app
docker compose -f compose.prod.yaml exec -T db pg_restore -U silsilah -d silsilah --clean --if-exists < ~/backup/silsilah-2025-01-01.dump
docker compose -f compose.prod.yaml start app
```

## 11. Pindah ke domain dan HTTPS nanti

1. Arahkan DNS A record domain ke IP publik server.
2. Pasang reverse proxy, contoh Caddy (sertifikat Let's Encrypt otomatis). Buat `/etc/caddy/Caddyfile`:
   ```
   silsilah.contoh.com {
       reverse_proxy 127.0.0.1:3000
   }
   ```
3. Di `compose.prod.yaml`, ubah `"${APP_PORT:-3000}:3000"` menjadi `"127.0.0.1:3000:3000"` agar app hanya lewat proxy. Buka port 80 dan 443 di firewall, tutup 3000:
   ```
   sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw delete allow 3000/tcp
   ```
4. Ubah `.env`: `APP_URL=https://silsilah.contoh.com`, `AUTH_URL=https://silsilah.contoh.com`, dan `TRUST_PROXY=true` (Caddy menimpa `X-Forwarded-For`, sehingga pembatas login memakai IP klien asli). Tanpa langkah ini semua klien berbagi satu kunci pembatas, sehingga 10 login gagal pada satu email mengunci email itu bagi semua orang selama 15 menit. Setelah HTTPS aktif, pertimbangkan menambah header `Strict-Transport-Security` di Caddy.
5. `docker compose -f compose.prod.yaml up -d`. Cookie otomatis memakai flag `Secure` karena URL berubah ke HTTPS. Pengguna perlu login ulang.
6. Dengan domain, verifikasi domain pengirim di Resend agar email bisa dikirim ke semua alamat.

## Pemecahan masalah

- Login kembali ke halaman login: periksa `AUTH_URL` sama persis dengan alamat di browser (skema, IP, port) dan `AUTH_SECRET` terisi.
- `app` restart terus: lihat `docker compose -f compose.prod.yaml logs app`. Penyebab umum: `POSTGRES_PASSWORD` kosong atau diubah setelah volume dibuat (password lama tetap tersimpan di volume).
- Tautan email memakai `localhost`: `APP_URL` belum diatur, ubah lalu `up -d` ulang.
