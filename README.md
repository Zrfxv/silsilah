# Silsilah

Aplikasi silsilah keluarga berbahasa Indonesia. Dibangun dengan Next.js (App Router), TypeScript, Prisma, PostgreSQL, dan Auth.js.

## Fitur

- Data orang dengan nasab otomatis ("bin" untuk laki-laki, "binti" untuk perempuan, diikuti nama ayah).
- Relasi: ayah, ibu, saudara, anak, dan pasangan (pernikahan).
- Alur verifikasi: data baru berstatus menunggu, lalu disetujui atau ditolak. Mengubah data terverifikasi mengembalikannya ke antrean.
- Bagan keluarga di `/bagan/[id]`: suami dan istri digambar berdampingan dan terhubung dengan garis pernikahan. Anak tergantung di bawah ibunya; ayah hanya tersambung ke istrinya (bila ibu tidak diketahui, anak digantung dari ayah dengan garis putus-putus). Saudara orang itu dan saudara para leluhur (paman dan bibi, beserta pasangannya) ikut tampil. Kedalaman generasi dan filter "hanya terverifikasi" dapat diatur.
- Bagan interaktif: geser, zoom (roda, tombol, cubit), "Pas layar", "Ke saya", dan pencarian nama atau nasab. Menekan kartu membuka popup berisi foto, nasab, tanggal, status, keluarga, ayah, ibu, pasangan, dan anak.
- Beranda menampilkan bagan besar seluruh kerabat darah (dan pasangan) yang bisa dicari. `/bagan` membukanya satu layar penuh. Superadmin dapat memilih cakupan semua orang (`?cakupan=semua`, maksimal 3000 orang).
- Menambah orang dari bagan (lihat "Alur menambah orang"). Tidak ada orang yang dibuat tanpa asal-usul.
- Deteksi nama kembar: bila nama yang diketik sudah ada, aplikasi menanyakan nama ayahnya, menampilkan kandidat, lalu pengguna memilih menghubungkan dengan orang yang sudah ada atau menandainya sebagai orang baru.
- Peran: superadmin, admin keluarga, dan anggota.
- Superadmin: membuat keluarga, menetapkan admin keluarga, menggabungkan data duplikat, dan melihat log audit (`/admin`, `/admin/audit`).
- Admin keluarga: menginput kerabat dan memverifikasi data dalam keluarganya (`/keluarga`).
- Foto untuk setiap orang (JPEG, PNG, atau WebP, maks 5 MB). Lihat bagian Foto di bawah.
- Tidak ada registrasi publik. Superadmin dan admin keluarga dapat mengisi email saat menambah orang dari bagan, lalu pemilik akun menerima email untuk mengatur password. Anggota biasa tidak melihat kolom email (dan server menolaknya). Di halaman orang, admin dapat mengirim atau mengirim ulang tautan atur kata sandi lewat kartu "Akun login".
- Header keamanan dikirim pada semua halaman (lihat `next.config.ts`). Hasil audit ada di [docs/AUDIT.md](docs/AUDIT.md).

## Alur menambah orang

Orang baru selalu ditambahkan dari orang yang sudah ada (jangkar), lewat popup di bagan: tekan kartu, lalu pilih "Tambah ayah", "Ibu", "Pasangan", "Anak", atau "Saudara". Tombol yang belum boleh dipakai menampilkan alasannya dan, bila ada, tombol langkah yang harus dilakukan lebih dulu (misalnya "Tambah ayah dulu").

Aturan alur:

- Ayah atau ibu hanya bisa ditambah bila belum ada.
- Saudara hanya bisa ditambah bila jangkar punya ayah atau ibu. Orang tua tidak dibuat otomatis. Saudara baru memakai ayah dan ibu jangkar.
- Anak selalu punya dua orang tua. Dari ibu, ayah dipilih dari pasangannya (opsional, otomatis bila hanya satu). Dari ayah, ibu wajib dipilih dari istrinya; bila belum punya istri, tambahkan istri dulu.
- Pernikahan yang sudah berakhir (cerai atau wafat) tidak menghalangi pernikahan baru pasangan yang sama. Saudara kandung tidak bisa dijadikan pasangan. Anggota hanya dapat menghapus pernikahan dirinya atau orang tuanya; selebihnya admin atau pembuat data. Tombol "Ini orangnya, hubungkan" hanya muncul untuk orang yang boleh ditautkan.
- Pasangan berjenis kelamin berlawanan dan langsung membuat data pernikahan. Bila seseorang memiliki ayah dan ibu tanpa data pernikahan, pernikahan dibuat otomatis.
- Menghubungkan ke orang yang sudah ada hanya untuk orang buatan sendiri, kerabat langsung (diri sendiri, orang tua, anak, saudara), atau oleh admin. Penghubungan melewati pemeriksaan siklus, dan data terverifikasi yang diubah kembali ke status menunggu. Pasangan tidak boleh leluhur atau keturunan.
- Menghapus orang ditolak bila orang itu masih punya anak (semua peran, termasuk superadmin), bila itu data diri sendiri, atau bila punya akun login dan pelaku bukan superadmin.
- Mengganti nama menjalankan pemeriksaan nama kembar yang sama.
- Admin mengikuti alur yang sama. Satu-satunya pengecualian adalah halaman "Akar pohon baru (admin)" (`/orang/baru`) untuk superadmin dan admin keluarga, yang membuat orang tanpa asal-usul.

Hak anggota biasa menurut hubungan dengan jangkar:

| Jangkar | Boleh menambah |
| --- | --- |
| Diri sendiri | ayah/ibu, saudara, anak, pasangan |
| Orang tua, kakek/nenek, dan leluhur lebih jauh | ayah/ibu, anak, pasangan |
| Saudara, anak, pasangan, kerabat lain | tidak ada (hanya admin) |

Contoh paman: saat hanya ada Anda, tambah ayah dan ibu dari kartu Anda. Dari kartu ayah, tambah ayah (kakek) dan ibu (nenek). Dari kartu kakek, tambah anak (pilih nenek sebagai ibunya). Anak laki-laki itu adalah abang ayah Anda, yaitu paman, dan akan tampil sebagai saudara ayah.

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
- Pengaturan kata sandi dibatasi 10 percobaan per token dan 300 per IP dalam 15 menit. Tanpa `TRUST_PROXY` semua klien berbagi satu kunci IP, sehingga permintaan sampah dapat menghabiskannya; pasang reverse proxy dan set `TRUST_PROXY=true`. Header `Referrer-Policy` bernilai `same-origin`. Memakai satu token menghabiskan token lain milik akun yang sama.
- Mailpit di compose hanya terikat ke `127.0.0.1` karena kotak masuknya berisi tautan pengaturan kata sandi.
- Anggota biasa tidak dapat mencatat pasangan atau menautkan orang tua kedua yang dibuat orang lain. Hal ini dilakukan admin keluarga atau superadmin (batasan yang disengaja, lihat catatan tinjauan).
- Query SQL rekursif di `tree.ts` dan `cycle.ts` serta migrasi `20250102000000_person_updated_by` belum dijalankan di PostgreSQL 16 dalam lingkungan pengembangan ini. Jalankan `npx prisma migrate deploy` dan buka satu bagan sebelum rilis.
- `Marriage` tidak memiliki indeks unik pada (suami, istri) karena pasangan yang sama bisa punya beberapa baris sah (mis. rujuk). Penambahan memakai pemeriksaan keberadaan dalam transaksi; kiriman ganda yang bersamaan sangat jarang bisa membuat baris ganda, dan itu aman karena bagan hanya menggambar satu tautan per pasangan (utamakan status menikah, lalu yang terbaru).
