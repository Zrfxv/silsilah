"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="container container-narrow">
      <div className="error-page" role="alert">
        <h1 className="page-title">Terjadi kesalahan</h1>
        <p className="muted">Halaman tidak dapat dimuat. Coba lagi, atau kembali ke beranda.</p>
        <div className="button-row">
          <button type="button" className="button" onClick={reset}>Coba lagi</button>
          <a href="/" className="button button-secondary">Ke beranda</a>
        </div>
      </div>
    </div>
  );
}
