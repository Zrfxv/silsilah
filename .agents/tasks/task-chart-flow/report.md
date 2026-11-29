# Laporan: bagan, alur tambah orang, dan deteksi nama kembar

## Konflik aturan dengan batas peran sebelumnya

| Aturan lama | Aturan baru | Alasan dan penyelesaian |
| --- | --- | --- |
| Anggota tidak boleh menambah pasangan dan orang tua kedua | Anggota boleh menambah pasangan dan orang tua kedua dari dirinya | Anak harus punya dua orang tua agar tergantung di bawah ibu. Hak tetap dibatasi pada kerabat langsung. |
| Anggota hanya boleh menambah orang tua dari orang tuanya | Orang tua, kakek/nenek, dan leluhur lebih jauh (Kin baru `ancestor`) boleh: ayah/ibu, anak, pasangan | Paman ditambah sebagai anak kakek. Tanpa ini contoh paman tidak bisa dilakukan. |
| Menambah saudara membuat orang tua pengganti otomatis | Orang tua pengganti dihapus. Saudara butuh ayah atau ibu yang sudah ada ("Tambahkan ayah atau ibu terlebih dahulu") | Orang tua pengganti memalsukan data dan bertentangan dengan permintaan alur yang jelas. Perilaku lama sengaja diganti. |
| `canLinkExisting`: hanya admin atau pembuat target | Admin, pembuat, atau kerabat yang sudah boleh diubah aktor (diri sendiri, orang tua, anak, saudara) | Orang terverifikasi lain tidak bisa diambil alih lewat penghubungan (Review v1). Penghubungan lewat `markEdited`, diaudit, dan lolos pemeriksaan siklus. Penghubungan pasangan tidak mengubah status orang itu. |
| `createPerson` terbuka | Hanya superadmin dan admin keluarga, sebagai pengecualian "akar pohon baru" | Semua orang lain dibuat lewat jangkar. |
| Anak hanya dari ibu atau ayah tanpa syarat | Anak dari ayah wajib punya istri. Bila ibu tidak ada di graf, anak digantung dari ayah (garis putus-putus) | Anak digambar di bawah ibu. Data lama tanpa ibu tetap tampil. |

Temuan FEAT-002 yang perlu diketahui:

- (Diganti di Review v1) `canLinkExisting` kini memakai kekerabatan target terhadap aktor, bukan kesamaan `familyId`.
- Aturan anak: jangkar laki-laki harus punya setidaknya satu istri (data pernikahan atau ibu dari anak yang sudah ada). Pilihan ibu wajib bila ada lebih dari satu. Di form, daftar ibu berasal dari data pernikahan; istri yang hanya diketahui lewat anak bersama dipilih otomatis oleh server bila hanya satu.
- Admin mengikuti aturan alur yang sama (saudara butuh orang tua, anak laki-laki butuh istri). Hanya hak peran yang lebih luas.
- Penghubungan anak, saudara, atau orang tua yang sudah ada memanggil `markEdited` pada orang yang dihubungkan (hanya kerabat yang sudah boleh diubah aktor atau buatannya sendiri), jadi data terverifikasi kembali ke status menunggu. Penghubungan pasangan tidak mengubah orang itu.

## Yang tidak dapat dijalankan di sandbox

Tidak ada Docker, PostgreSQL, atau browser. Hanya dijalankan: `npx tsc --noEmit`, `npm test`, `npm run build`.

Belum dijalankan:

- SQL rekursif di `src/lib/tree.ts` dan `src/lib/cycle.ts`.
- Semua query Prisma di `addRelation`, `findDuplicateCandidates`, `ensureMarriage`, `createPerson`, dan respons 409 `DUPLICATE_CANDIDATES`.
- Seluruh perilaku UI: geser, zoom, popup, fokus, formulir tambah, pemeriksaan nama kembar dengan jeda, unggah foto, `router.refresh()`.

Logika murni (payload, pemetaan galat, aturan anak, nama ayah tetap, blokir submit) diuji di `src/lib/__tests__/relation-form.test.ts`.

## Langkah verifikasi di server

1. `docker compose up --build`, jalankan seed, masuk sebagai superadmin.
2. Buat akar pohon (`/orang/baru`) berupa satu orang dengan email, atur kata sandi, lalu masuk sebagai akun anggota baru itu.
3. Skenario paman: di beranda, tekan kartu Anda. Tombol Saudara harus nonaktif dengan alasan "Tambahkan ayah atau ibu terlebih dahulu" dan tombol "Tambah ayah dulu". Tambah ayah, tambah ibu (ayah dan ibu otomatis menikah, garis pernikahan muncul).
4. Dari kartu ayah, tambah ayah (kakek) dan ibu (nenek). Dari kartu kakek, tambah anak laki-laki, pilih nenek sebagai ibu. Anak itu tampil sebagai saudara ayah (paman) di bawah nenek.
5. Anak dari kartu kakek tanpa istri harus ditolak dengan "Tambahkan istri terlebih dahulu".
6. Nama kembar: tambah orang dengan nama yang sudah ada. Pertanyaan nama ayah dan daftar kandidat harus muncul saat mengetik. "Ini orangnya, hubungkan" tidak membuat orang baru; "Bukan, ini orang baru" membuat orang baru. Hubungan yang membuat siklus harus ditolak dengan pesan inline.
7. Foto: matikan jaringan atau kirim berkas ditolak saat menyimpan. Pesan "Orang tersimpan, tetapi foto gagal diunggah" muncul dan tombol "Coba unggah foto lagi" tidak membuat orang kedua. Hitung orang di `/orang`.
8. Admin: pasangan lewat `/orang/<id>` (form pernikahan) tetap berfungsi. `/orang/baru` menampilkan alur nama kembar (nama ayah, daftar kandidat, centang "Bukan, ini orang baru").

## Review v1 response

1. Link-existing mengambil alih data. Diperbaiki. `canLinkExisting(actor, target, targetKin)` hanya mengizinkan admin berhak penuh, pembuat target, atau kerabat yang sudah boleh diubah aktor (diri sendiri, orang tua, anak, saudara). Klausa "terverifikasi dalam keluarga yang sama" dihapus. Menautkan pasangan tidak lagi memanggil `markEdited`. Penghubungan pasangan juga ditolak bila pasangan adalah leluhur atau keturunan. Pernyataan tentang pengecekan kekerabatan target di atas diganti sesuai ini. Dampak: untuk menautkan paman yang sudah ada, minta admin atau pembuatnya; menambah orang baru lewat alur tetap bebas.
2. Pra-saring duplikat. Diperbaiki. `sameNameIds` membaca id dan nama semua orang, membandingkan nama ternormalisasi di memori (huruf besar, diakritik, tanda baca), lalu hanya baris yang cocok dimuat penuh. Tidak ada `take: 200` dan tidak ada `contains` token pertama. Tanpa kolom atau migrasi baru. Orang yang tidak terlihat tetap tidak ikut, dengan alasan privasi yang sama. Nama ayah dari ayah jangkar yang tidak terlihat tidak lagi dipakai (tidak bocor); formulir akan menanyakan nama ayah.
3. Tidak ada tes layanan. Diperbaiki. `src/lib/__tests__/persons-service.test.ts` memakai Prisma tiruan di memori (dengan rollback transaksi) untuk otorisasi penghubungan, `otherParentId`, `existingPersonId`, respons 409 `DUPLICATE_CANDIDATES`, nama kembar di antara ratusan orang, ganti nama, `addMarriage`, `setParent`, dan perubahan bersamaan. Mengembalikan `canLinkExisting` atau pengaman `markEdited` membuat tes gagal (dicoba). Batasan: tiruan tidak menjalankan SQL asli.
4. Penambahan bersamaan. Diperbaiki. `markEdited` memakai `updateMany` dengan syarat nilai `fatherId` atau `motherId` yang dibaca sebelumnya, 409 bila berubah, dan transaksi membatalkan orang baru. Migrasi indeks unik `Marriage` dan `@@unique([husbandId, wifeId])` dibatalkan (menghapus baris lama berarti kehilangan data, mis. rujuk, dan tidak dapat diuji tanpa PostgreSQL). `ensureMarriage` dan jalur pasangan memakai `findFirst` pada husbandId+wifeId di dalam transaksi dan membuat baris hanya bila belum ada. Kiriman ganda yang bersamaan sangat jarang masih bisa membuat baris pernikahan ganda; itu tidak berbahaya karena `buildGraph` dan `buildWholeGraph` menghasilkan satu tepi pasangan per pasangan (utamakan status menikah, lalu yang terbaru), dengan tes. Tes layanan memakai `findFirst` tiruan.
5. Pasangan tersembunyi menghalangi anak. Diperbaiki. Pasangan yang sudah terdaftar boleh tidak terlihat; dimuat tanpa pemeriksaan tampil dan tidak dipakai untuk pemeriksaan nama kembar.
6. Ganti nama melewati pemeriksaan duplikat. Diperbaiki. `updatePerson` menjalankan pemeriksaan bila nama ternormalisasi berubah (mengecualikan orang itu sendiri), dengan `fatherName` dan `confirmNew` pada skema dan `PersonForm`.
7. Rute lama. Diperbaiki. `setParent` memanggil `addRelation`. `addMarriage` memakai `getViewable`, `assertAddPath`, `canLinkExisting`, cek gender, pasangan ganda, dan leluhur, serta tetap menyimpan tanggal dan status.
