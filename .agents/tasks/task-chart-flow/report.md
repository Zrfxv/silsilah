# Laporan: bagan, alur tambah orang, dan deteksi nama kembar

## Konflik aturan dengan batas peran sebelumnya

| Aturan lama | Aturan baru | Alasan dan penyelesaian |
| --- | --- | --- |
| Anggota tidak boleh menambah pasangan dan orang tua kedua | Anggota boleh menambah pasangan dan orang tua kedua dari dirinya | Anak harus punya dua orang tua agar tergantung di bawah ibu. Hak tetap dibatasi pada kerabat langsung. |
| Anggota hanya boleh menambah orang tua dari orang tuanya | Orang tua, kakek/nenek, dan leluhur lebih jauh (Kin baru `ancestor`) boleh: ayah/ibu, anak, pasangan | Paman ditambah sebagai anak kakek. Tanpa ini contoh paman tidak bisa dilakukan. |
| Menambah saudara membuat orang tua pengganti otomatis | Orang tua pengganti dihapus. Saudara butuh ayah atau ibu yang sudah ada ("Tambahkan ayah atau ibu terlebih dahulu") | Orang tua pengganti memalsukan data dan bertentangan dengan permintaan alur yang jelas. Perilaku lama sengaja diganti. |
| `canLinkExisting`: hanya admin atau pembuat target | Admin, pembuat, atau target terverifikasi dengan `familyId` yang sama dengan jangkar | Tanpa ini deteksi nama kembar tidak berguna bagi anggota. Setiap penghubungan lewat `markEdited` (data terverifikasi kembali menunggu), diaudit, dan lolos pemeriksaan siklus. Risiko sisa: setelah terhubung, hubungan kerabat memberi hak ubah dan verifikasi seperti biasa. |
| `createPerson` terbuka | Hanya superadmin dan admin keluarga, sebagai pengecualian "akar pohon baru" | Semua orang lain dibuat lewat jangkar. |
| Anak hanya dari ibu atau ayah tanpa syarat | Anak dari ayah wajib punya istri. Bila ibu tidak ada di graf, anak digantung dari ayah (garis putus-putus) | Anak digambar di bawah ibu. Data lama tanpa ibu tetap tampil. |

Temuan FEAT-002 yang perlu diketahui:

- `canLinkExisting` mensyaratkan `familyId` tidak null. Desain menulis kesamaan, tetapi `null === null` akan mengizinkan orang tanpa keluarga saling menghubungkan. Akibatnya orang dengan `familyId` null tidak bisa dihubungkan kecuali oleh pembuatnya atau admin.
- Aturan anak: jangkar laki-laki harus punya setidaknya satu istri (data pernikahan atau ibu dari anak yang sudah ada). Pilihan ibu wajib bila ada lebih dari satu. Di form, daftar ibu berasal dari data pernikahan; istri yang hanya diketahui lewat anak bersama dipilih otomatis oleh server bila hanya satu.
- Admin mengikuti aturan alur yang sama (saudara butuh orang tua, anak laki-laki butuh istri). Hanya hak peran yang lebih luas.
- Penghubungan pasangan, anak, atau saudara yang sudah ada memanggil `markEdited` pada orang yang dihubungkan, jadi data terverifikasi kembali ke status menunggu.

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
