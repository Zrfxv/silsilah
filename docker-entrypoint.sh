#!/bin/sh
set -e

npx prisma migrate deploy

# Buat superadmin awal bila SEED_SUPERADMIN_EMAIL diisi. Idempoten: akun yang sudah ada
# tidak diubah. Kegagalan seed tidak menghentikan aplikasi, tetapi tercatat di log.
if [ -n "$SEED_SUPERADMIN_EMAIL" ]; then
  npx prisma db seed || echo "[seed] Seed gagal, aplikasi tetap dijalankan. Lihat pesan di atas."
else
  echo "[seed] SEED_SUPERADMIN_EMAIL kosong, seed dilewati."
fi

exec node server.js
