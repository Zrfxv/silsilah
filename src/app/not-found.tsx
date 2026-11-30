import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container container-narrow">
      <div className="error-page">
        <p className="error-code" aria-hidden="true">404</p>
        <h1 className="page-title">Halaman tidak ditemukan</h1>
        <p className="muted">Data yang Anda cari tidak ada, atau Anda tidak berhak melihatnya.</p>
        <Link href="/" className="button">Ke beranda</Link>
      </div>
    </div>
  );
}
