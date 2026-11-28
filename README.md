# Silsilah

Aplikasi silsilah keluarga berbahasa Indonesia. Dibangun dengan Next.js (App Router), TypeScript, Prisma, PostgreSQL, dan Auth.js.

## Fitur

- Data orang dengan nasab otomatis ("bin" untuk laki-laki, "binti" untuk perempuan, diikuti nama ayah).
- Relasi: ayah, ibu, saudara, anak, dan pasangan (pernikahan).
- Alur verifikasi: data baru berstatus menunggu, lalu disetujui atau ditolak. Mengubah data terverifikasi mengembalikannya ke antrean.
- Bagan keluarga di `/bagan/[id]`: orang itu, pasangan, ayah dan ibu, kakek dan nenek, anak, cucu, serta pasangan para keturunan. Kedalaman generasi dan filter "hanya terverifikasi" dapat diatur.
- Peran: superadmin, admin keluarga, dan anggota.
- Superadmin: membuat keluarga, menetapkan admin keluarga, menggabungkan data duplikat, dan melihat log audit (`/admin`, `/admin/audit`).
- Admin keluarga: menginput kerabat dan memverifikasi data dalam keluarganya (`/keluarga`).
- Foto untuk setiap orang (JPEG, PNG, atau WebP, maks 5 MB). Lihat bagian Foto di bawah.
- Tidak ada registrasi publik. Akun dibuat saat orang ditambahkan dengan email, lalu pemilik akun menerima email untuk mengatur password.

## Variabel lingkungan

Salin `.env.example` menjadi `.env`.

| Variabel | Keterangan |
| --- | --- |
| `DATABASE_URL` | URL koneksi PostgreSQL |
| `AUTH_SECRET` | Rahasia Auth.js, isi dengan string acak panjang |
| `AUTH_TRUST_HOST` | `true` bila berjalan di belakang proxy atau container |
| `TRUST_PROXY` | `true` hanya bila ada reverse proxy tepercaya yang menimpa `X-Forwarded-For`; dipakai untuk pembatasan laju per alamat IP. Bila tidak diatur, semua klien dianggap satu alamat |
| `APP_URL` | URL dasar aplikasi, dipakai pada tautan email |
| `SEED_SUPERADMIN_EMAIL`, `SEED_SUPERADMIN_PASSWORD`, `SEED_SUPERADMIN_NAME` | Akun superadmin awal untuk seed |
| `MAIL_PROVIDER` | `smtp` (bawaan) atau `resend` |
| `MAIL_FROM` | Alamat pengirim |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Pengaturan SMTP (Mailpit saat dev) |
| `RESEND_API_KEY` | Kunci API bila memakai Resend |
| `UPLOAD_DIR` | Direktori foto orang. Bawaan `./uploads` saat dev dan `/app/uploads` di Docker (volume `uploads-data`) |

## Foto

- Unggah lewat `POST /api/persons/<id>/photo` (multipart, field `photo`), hapus lewat `DELETE`, tampilkan lewat `GET`. Semuanya memerlukan login. Foto tidak disajikan sebagai berkas statis publik.
- Hak mengubah foto sama dengan hak mengubah data orang itu. Orang yang tidak boleh melihat datanya juga tidak bisa melihat fotonya.
- Isi berkas dicek lewat magic bytes: hanya JPEG, PNG, dan WebP. SVG, GIF, dan berkas yang jenisnya tidak cocok ditolak. Batas 5 MB.
- Nama berkas acak, disimpan di `UPLOAD_DIR`. Foto lama dihapus saat diganti, dihapus, atau orangnya dihapus atau digabung.
- Mengubah foto orang yang sudah terverifikasi mengembalikannya ke antrean verifikasi, dan dicatat di log audit (`person.photo.add`, `person.photo.replace`, `person.photo.remove`).
- Foto disimpan apa adanya setelah validasi (tidak diubah ukuran dan metadata EXIF tidak dibuang). Minta pengguna memakai foto tanpa data lokasi bila perlu.
- Di Docker, folder ini adalah volume `uploads-data`. Sertakan dalam backup (lihat `docs/DEPLOY.md`).

## Menjalankan untuk pengembangan

```
npm install
cp .env.example .env
docker compose up -d db mailpit   # atau: podman compose up -d db mailpit
npx prisma migrate deploy
npx prisma db seed
npm run dev
```

Aplikasi berjalan di http://localhost:3000. Email keluar dapat dilihat di Mailpit pada http://localhost:8025.

## Docker Compose dan Podman Compose

`compose.yaml` berisi tiga layanan: `app`, `db` (PostgreSQL 16), dan `mailpit`. File yang sama dapat dipakai oleh Docker maupun Podman.

```
docker compose up -d --build      # atau: podman compose up -d --build
```

Layanan `app` memakai `DATABASE_URL` yang mengarah ke host `db` dan SMTP ke host `mailpit`. Jalankan migrasi dan seed dari host (dengan `DATABASE_URL` ke `localhost:5432`) atau di dalam container `app`.

## Deploy ke server

Panduan lengkap deploy dengan Docker di server lewat IP publik (tanpa domain) ada di [docs/DEPLOY.md](docs/DEPLOY.md). File yang dipakai: `compose.prod.yaml`.

## Migrasi

Migrasi ada di `prisma/migrations`.

```
npx prisma migrate deploy         # terapkan migrasi yang ada
npx prisma migrate dev --name x   # buat migrasi baru saat pengembangan
npx prisma generate               # buat ulang Prisma Client
```

Tanpa database, SQL migrasi dapat dibuat dengan:

```
npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script
```

## Seed

```
npx prisma db seed
```

Membuat akun superadmin dari `SEED_SUPERADMIN_*`. Aman dijalankan ulang.

## Pengujian

```
npm test            # vitest, tidak membutuhkan database
npx tsc --noEmit
npm run build
```

Tes mencakup logika murni: nasab, kebijakan hak akses, pengecekan siklus, token, dan pembangun graf bagan keluarga.

## Catatan desain

- Logika murni (`src/lib/nasab.ts`, `policy.ts`, `cycle.ts`, `graph.ts`) dipisahkan dari akses Prisma agar mudah diuji.
- Graf keluarga: `src/lib/tree.ts` memakai `WITH RECURSIVE` lewat `prisma.$queryRaw` (parameter terikat, kedalaman dibatasi maksimum 5) untuk mengambil leluhur dan keturunan. `graph.ts` menyusun node dan edge (tipe `parent` dan `spouse`) serta tata letaknya. Endpoint: `GET /api/persons/[id]/graph?up=&down=&verifiedOnly=`.
- Bagan digambar dengan HTML dan SVG tanpa pustaka tambahan. Klik sebuah kartu untuk memusatkan bagan pada orang tersebut.
- Pengecekan siklus keturunan dilakukan sebelum menyimpan relasi orang tua.
- Penggabungan duplikat (superadmin) memindahkan relasi orang tua, pernikahan, riwayat verifikasi, dan akun login ke data yang dipertahankan, lalu menghapus duplikat. Penggabungan ditolak untuk orang dalam satu garis keturunan atau berbeda jenis kelamin.
- Semua perubahan penting dicatat di tabel `AuditLog`.
- Visibilitas: data yang belum terverifikasi hanya terlihat oleh orang yang boleh mengubah atau memverifikasinya. Relasi (ayah, ibu, anak, pasangan) pada API dan halaman detail hanya berisi id, nama, dan jenis kelamin, serta disaring dengan aturan yang sama. Pada bagan, orang yang belum terverifikasi dan tidak boleh dilihat pemanggil tetap muncul sebagai kartu anonim "(menunggu verifikasi)" agar struktur pohon utuh. Filter `verifiedOnly` hanya menyembunyikan kartu pada tampilan.
- Verifikasi: pembuat, penyunting terakhir, dan siapa pun yang pernah mengajukan perubahan (riwayat `Verification` aksi `submit`) tidak dapat menyetujui data tersebut. Superadmin dikecualikan.
- Pembatasan laju login dihitung hanya untuk percobaan gagal, per pasangan IP dan email (10 per 15 menit) ditambah batas longgar per email (100). Penghitung disimpan di memori proses; untuk beberapa instance gunakan penyimpanan bersama.
- Mailpit di compose hanya terikat ke `127.0.0.1` karena kotak masuknya berisi tautan pengaturan kata sandi.
- Anggota biasa tidak dapat mencatat pasangan atau menautkan orang tua kedua yang dibuat orang lain. Hal ini dilakukan admin keluarga atau superadmin (batasan yang disengaja, lihat catatan tinjauan).
- Query SQL rekursif di `tree.ts` dan `cycle.ts` serta migrasi `20250102000000_person_updated_by` belum dijalankan di PostgreSQL 16 dalam lingkungan pengembangan ini. Jalankan `npx prisma migrate deploy` dan buka satu bagan sebelum rilis.
