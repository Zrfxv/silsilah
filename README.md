# Silsilah

Aplikasi silsilah keluarga (Next.js, Prisma, PostgreSQL, Auth.js).

## Menjalankan (dev)

```
npm install
cp .env.example .env
docker compose up -d db mailpit   # atau: podman compose up -d db mailpit
npx prisma migrate deploy
npx prisma db seed
npm run dev
```

Mailpit UI: http://localhost:8025. Tidak ada registrasi publik; superadmin dibuat dari variabel `SEED_SUPERADMIN_*`.

## Uji

```
npm test
npx tsc --noEmit
npm run build
```
