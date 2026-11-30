# Laporan Audit Aplikasi Silsilah

Audit mencakup cara kerja, prosedur, fungsional, keamanan, dan UI/UX. Setiap temuan mencantumkan tingkat (tinggi, sedang, rendah), status (diperbaiki atau ditunda), dan alasannya.

## Ringkasan

- Fondasinya sudah baik: tidak ada registrasi publik, hak akses dibaca dari database pada setiap permintaan, token atur kata sandi sekali pakai dan di-hash, foto divalidasi dan hanya dilayani ke orang yang berhak.
- Tujuh temuan diperbaiki di cabang ini, logikanya diuji otomatis (F1 sampai F7). Total tes naik dari 282 menjadi 312. Bagian yang belum punya tes otomatis: tombol `SetupMailButton`, gerbang `isFullAdmin` pada halaman orang, dan penanganan multipart pada rute foto di server nyata (rute foto hanya diuji dengan layanan tiruan). Lihat bagian "Cakupan tes".
- Sisanya ditunda dengan alasan tertulis (bagian "Temuan yang ditunda"). Sebagian besar membutuhkan infrastruktur (reverse proxy, pustaka gambar) atau PostgreSQL untuk diukur.
- Semua perbaikan belum dicoba di server nyata. Lihat "Metode dan batasan" dan "Langkah verifikasi di server".

## Metode dan batasan

Audit dilakukan dengan membaca kode: kebijakan hak akses (`policy.ts`, `paths.ts`), layanan (`services/*`), autentikasi (`auth.ts`, `proxy.ts`), pembatas laju, token, rute API, komponen bagan, halaman, Dockerfile, `compose.prod.yaml`, dan laporan tugas sebelumnya.

Batasan lingkungan pengerjaan:

- Tidak ada Docker, PostgreSQL, maupun browser. SQL rekursif (`src/lib/tree.ts`, `src/lib/cycle.ts`) dan perilaku tampilan tidak dijalankan.
- Tes memakai Prisma tiruan di memori untuk layanan, dan `react-dom/server` untuk memeriksa HTML form. Keduanya tidak menggantikan uji di server.
- Header keamanan diuji dengan membaca hasil `headers()` dari `next.config.ts`, bukan dari respons HTTP sungguhan.
- Tidak ada tampilan yang dilihat langsung. Penilaian UI/UX berdasarkan pembacaan kode.

## Referensi

Dibaca langsung saat audit:

- [GEDCOM 7](https://gedcom.io/specifications/FamilySearchGEDCOMv7.html): model rekaman orang dan keluarga serta penanganan tanggal. Model kita (orang, pernikahan, ayah dan ibu) sejalan dengan pemisahan rekaman individu dan keluarga.
- [Gramps Web](https://www.gramps-project.org/wiki/index.php/Gramps_Web): peran Owner, Editor, Contributor, Member, Guest; akun dibuat oleh pemilik atau lewat pendaftaran dengan persetujuan; HTTPS diperlukan.
- [OWASP Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html): pesan seragam, token sekali pakai dengan masa berlaku, pembatasan per akun, batalkan tautan lain yang masih berlaku.
- [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html): batas ukuran, validasi tipe isi bukan header, nama acak, hapus metadata lewat encode ulang, otorisasi.

Pembanding yang disebut dari pengetahuan umum dan tidak dibuka ulang dalam audit ini (halamannya tidak dapat diambil): webtrees, FamilySearch Family Tree, Ancestry, MyHeritage, Geni, family-chart. Hanya klaim umum berikut yang dipakai: webtrees dan Gramps memakai penyuntingan berbasis peran dengan moderasi; FamilySearch menyembunyikan detail orang yang masih hidup; Geni dan MyHeritage memakai keanggotaan berbasis undangan.

## Temuan menurut kategori

### Keamanan

| Kode | Tingkat | Temuan | Status |
| --- | --- | --- | --- |
| F1 | sedang | Tidak ada header keamanan. | Diperbaiki |
| F2 | sedang | Batas ukuran unggahan foto dicek setelah seluruh isi dibaca ke memori. Content-Length bisa dihilangkan dengan pengiriman chunked. | Diperbaiki |
| F3 | sedang | `/api/password/set` memakai satu kunci per IP. Tanpa `TRUST_PROXY` semua klien berbagi kunci "direct", sehingga 20 percobaan siapa pun memblokir semua orang yang sedang mengatur kata sandi. | Diperbaiki sebagian (sisa risiko di bawah) |
| F4 | rendah | Setelah kata sandi diatur, tautan lain milik akun yang sama (hasil kirim ulang) masih berlaku. | Diperbaiki |

**F1.** `next.config.ts` kini mengirim `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin` (token atur kata sandi ada di URL, jadi tidak dikirim ke situs lain; `no-referrer` tidak dipakai karena menurut spesifikasi Fetch, POST non-CORS seperti form Server Action sebelum hidrasi akan mengirim `Origin: null`, yang dapat ditolak Next.js dan merusak login), `Permissions-Policy` yang mematikan kamera, mikrofon, dan lokasi, serta `Content-Security-Policy` hanya dengan `frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`. `script-src` sengaja tidak diisi agar skrip Next tidak rusak. HSTS tidak dikirim karena aplikasi berjalan lewat HTTP. Halaman `/atur-password/*` memakai `Cache-Control: no-store`.

**F2.** Fungsi `readBodyLimited` (`src/lib/body-limit.ts`) membaca isi permintaan lewat reader dan berhenti serta menolak dengan 413 begitu melewati batas, dengan atau tanpa Content-Length. `POST /api/persons/[id]/photo` memakainya, lalu membangun `formData` dari byte yang sudah dibatasi.

**F3.** Kunci per token (`pwset:token:<hash 16 karakter>`, maks 10 per 15 menit) ditambah kunci IP longgar (maks 300 per 15 menit). Token yang dipakai menebak tidak lagi memblokir orang lain.

Sisa risiko F3: tanpa `TRUST_PROXY`, semua klien berbagi kunci IP "direct". Penyerang yang mengirim 300 permintaan sampah dapat menghabiskan kunci itu sehingga semua orang menerima 429 selama 15 menit. Penanganannya adalah memasang reverse proxy dan mengatur `TRUST_PROXY=true` (lihat DEPLOY.md) agar kunci IP sesuai alamat klien sebenarnya.

**Cakupan tes.** Belum ada tes otomatis untuk: `SetupMailButton` (isi permintaan `{}` atau `{ email }`), gerbang `isFullAdmin` pada `orang/[id]/page.tsx`, dan penerusan `canSetEmail` lewat `FamilyChart`. Rute foto hanya diuji dengan `getActor` dan `savePersonPhoto` tiruan (413 tanpa Content-Length, 400 tanpa berkas); unggahan multipart nyata dari browser harus dicoba di server.

**Ditunda: penghapusan orang tidak atomik.** Penghitungan anak dan `delete` di `deletePerson` berjalan sebagai pernyataan terpisah. Anak yang ditambahkan di antaranya menjadi tanpa orang tua (FK `SetNull`, tidak ada data hilang). Risikonya rendah untuk aplikasi keluarga kecil dan tidak bisa diuji tanpa PostgreSQL, sehingga ditunda.

**F4.** `consumeToken` menandai semua token akun yang belum terpakai sebagai terpakai dalam transaksi yang sama.

### Fungsional

| Kode | Tingkat | Temuan | Status |
| --- | --- | --- | --- |
| F5 | tinggi | `deletePerson` membiarkan orang yang punya anak terhapus. Anak kehilangan ayah atau ibu (yatim dalam graf), padahal aturan rencana: tidak ada orang tanpa asal-usul. | Diperbaiki |
| F6 | tinggi | Tidak ada tempat mengisi email di alur bagan dan tidak ada tombol di UI untuk mengirim tautan atur kata sandi, padahal rencana: tiap identitas boleh punya email lalu dikirimi email atur kata sandi. | Diperbaiki |

**F5.** Penghapusan ditolak dengan 409 bila orang itu punya anak ("Orang ini masih punya anak. Gabungkan atau pindahkan anaknya dulu"), berlaku untuk semua peran termasuk superadmin. Ditolak 409 bila orang itu adalah diri sendiri. Ditolak 403 bila orang itu punya akun login dan pelaku bukan superadmin.

**F6.**
- Form tambah relasi di bagan menampilkan kolom email (opsional) bila `canSetEmail` benar. Email ikut di payload sebagai `person.email`.
- `canSetEmail` hanya benar untuk superadmin dan admin keluarga. Ini keputusan sengaja: anggota biasa yang bisa mengisi email orang lain dapat membuat akun boneka dan memverifikasi data buatannya sendiri, yang menembus aturan "pembuat tidak boleh memverifikasi sendiri". Aturan ini juga dipaksa di server (`insertPerson` menjawab 403 bila anggota biasa mengirim email), bukan hanya disembunyikan di UI.
- Halaman `/orang/[id]` menampilkan kartu "Akun login" untuk superadmin dan admin keluarga orang itu. Bila belum ada akun, admin mengisi email lalu menekan "Kirim tautan atur kata sandi". Bila sudah ada akun, tombolnya menjadi "Kirim ulang tautan atur kata sandi". Email tidak pernah ditampilkan, hanya status `hasAccount`.

### UI/UX

| Kode | Tingkat | Temuan | Status |
| --- | --- | --- | --- |
| F7 | sedang | Orang berstatus "ditolak" tidak melihat alasan penolakan. Catatan verifikasi tersimpan tetapi tidak ditampilkan. | Diperbaiki |

**F7.** `getPersonDetail` mengembalikan `rejection` (catatan dan waktu penolakan terbaru) hanya bila status ditolak dan pemanggil boleh mengubah data itu. Halaman detail menampilkan peringatan "Data ini ditolak. Alasan: ...".

### Cara kerja dan prosedur

Tidak ada temuan yang diperbaiki di kategori ini selain F5 dan F6 di atas, yang merupakan penyimpangan dari prosedur yang direncanakan. Temuan yang ditunda ada di bawah.

## Temuan yang ditunda

| Tingkat | Temuan | Alasan ditunda dan mitigasi |
| --- | --- | --- |
| sedang | Penguncian akun oleh orang lain: tanpa `TRUST_PROXY` semua klien berbagi kunci "direct", sehingga 10 login gagal untuk satu email mengunci email itu selama 15 menit bagi semua orang. | Butuh infrastruktur. Mitigasi: pasang reverse proxy (Caddy) dan `TRUST_PROXY=true`, sekaligus HTTPS (lihat `docs/DEPLOY.md` bagian 11). |
| sedang | Tidak ada fitur lupa kata sandi mandiri. | Di luar rencana. Sementara admin mengirim ulang tautan (F6). Lihat rekomendasi. |
| rendah | Pembatas laju disimpan di memori per proses. | Aman selama satu instance. Bila lebih dari satu, pakai penyimpanan bersama. |
| rendah | Metadata EXIF pada foto tidak dibuang. | Membuang EXIF JPEG tanpa dekode menghilangkan orientasi (foto ponsel jadi berputar). Perlu pustaka gambar (mis. sharp) dan akses jaringan untuk memasangnya. |
| rendah | Pembuatan pernikahan ganda bersamaan masih mungkin. | Indeks unik sudah dibatalkan karena migrasi destruktif. Kunci advisory PostgreSQL tidak bisa diuji tanpa PostgreSQL. Dampaknya baris ganda yang tidak tampil ganda di bagan (`buildGraph` menghapus duplikat). |
| rendah | Pemindaian seluruh tabel: `loadLinks()` dipanggil beberapa kali per halaman (beranda memanggilnya di `listVisiblePersons`, `verificationQueue`, `getWholeFamilyGraph`) dan pemeriksaan nama kembar memuat semua nama. | Cukup untuk ratusan sampai beberapa ribu orang. Tidak bisa diukur tanpa PostgreSQL. Lihat rekomendasi. |
| rendah | Relasi masih bisa ditambah dari orang berstatus "ditolak". | Konsisten dengan data lama. Lihat rekomendasi. |
| rendah | Admin keluarga yang mengedit data terverifikasi mengembalikannya ke antrean dan tidak bisa menyetujui sendiri perubahannya. | Perilaku aman, hanya memperlambat. Tidak diubah. |
| rendah | `canDeleteMarriage` mengizinkan pembuat jangkar tetap menghapus pernikahan setelah data terverifikasi. | Risiko rendah, ada jejak audit. Tidak diubah. |
| rendah | Pencarian `/orang` tidak mengabaikan diakritik. | Dampak kecil. |
| rendah | Akun boneka oleh admin keluarga yang berkolusi. | Risiko sisa setelah F6. Hanya bisa diatasi dengan kebijakan keluarga. |
| rendah | Kepemilikan berkas migrasi dan seed untuk container non-root belum diuji. | Butuh Docker. Langkah uji ada di bagian verifikasi server. |

## Yang sudah sesuai

- Tidak ada registrasi publik. Peran dibaca dari database pada setiap permintaan.
- Token atur kata sandi sekali pakai, di-hash SHA-256, kedaluwarsa 48 jam.
- bcrypt cost 12 dengan hash tiruan agar waktu respons login seragam. `callbackUrl` divalidasi.
- Foto: magic bytes, nama acak, berkas di luar webroot, `nosniff`, hanya untuk pengguna yang boleh melihat orangnya.
- Telepon dan catatan hanya untuk yang berhak. Pembuat dan penyunting tidak bisa memverifikasi data sendiri.
- Pemeriksaan siklus keturunan. Nama kembar menanyakan nama ayah.
- Popup bagan memiliki dialog, jebakan fokus, dan Escape. Pencarian bagan berupa combobox. `prefers-reduced-motion` dihormati.
- `compose.prod.yaml` tidak membuka port database. Backup terdokumentasi.

## Rekomendasi di luar rencana

Bagian ini tidak dikerjakan. Semuanya usulan, bukan bagian perubahan di cabang ini.

1. Lupa kata sandi mandiri mengikuti OWASP: pesan seragam apa pun hasilnya, token sekali pakai, pembatasan per akun.
2. Pasang reverse proxy dengan HTTPS, atur `TRUST_PROXY=true`, lalu tambahkan HSTS.
3. Encode ulang foto (mis. dengan sharp) untuk membuang EXIF sambil menjaga orientasi.
4. Cache per permintaan untuk `loadLinks()` (React `cache`) dan kolom nama ternormalisasi dengan indeks bila data tumbuh.
5. Peringatan di popup bagan bila jangkar berstatus "ditolak".
6. Kebijakan keluarga untuk verifikasi independen: verifikator sebaiknya bukan kerabat yang rekamannya dibuat pembuat yang sama.
7. Pencarian yang mengabaikan diakritik.

## Langkah verifikasi di server

Belum ada yang berikut ini yang dijalankan. Lakukan sebelum rilis:

1. `docker compose -f compose.prod.yaml up -d --build`, lalu login sebagai superadmin.
2. Header: `curl -I http://IP_PUBLIK:3000/login` harus memuat `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, dan `Content-Security-Policy`. `curl -I http://IP_PUBLIK:3000/atur-password/x` harus memuat `Cache-Control: no-store`.
3. Batas unggahan: `curl -H 'Transfer-Encoding: chunked' -H 'Cookie: <sesi>' -F photo=@besar.jpg http://IP_PUBLIK:3000/api/persons/ID/photo` dengan berkas lebih dari 5 MB, harapannya 413. Pastikan juga foto kecil tetap bisa diunggah dari form.
4. Hapus orang yang punya anak dari halaman orang atau `DELETE /api/persons/ID`, harapannya 409. Coba hapus data diri sendiri (409) dan orang berakun sebagai admin keluarga (403).
5. Buka bagan, tambah relasi sebagai admin: kolom email tampil, isi email, pastikan email atur kata sandi tiba. Login sebagai anggota biasa: kolom email tidak tampil.
6. Buka `/orang/ID` sebagai admin: kartu "Akun login" tampil. Kirim ulang tautan, atur kata sandi dari tautan pertama, lalu pastikan tautan kedua ditolak ("Tautan sudah pernah dipakai").
7. Tolak satu orang dengan alasan, lalu buka halamannya: alasan tampil.
8. Kepemilikan berkas: `docker compose -f compose.prod.yaml exec app ls -ln /app/uploads` dan jalankan `prisma migrate deploy` sebagai pengguna `node` (container non-root).
9. Buka satu halaman `/bagan/ID` karena SQL rekursif belum pernah dijalankan di PostgreSQL nyata dalam lingkungan pengembangan.
