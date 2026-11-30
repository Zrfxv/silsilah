"use client";

import { useState } from "react";
import { ErrorAlert, PasswordField, SubmitButton } from "@/components/auth/ui";

export function SetPasswordForm({ token }: { token: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirm") ?? "")) {
      setError("Konfirmasi kata sandi tidak sama.");
      return;
    }
    setPending(true);
    try {
      const res = await fetch("/api/password/set", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      if (res.ok) setDone(true);
      else setError((await res.json().catch(() => null))?.error ?? "Terjadi kesalahan. Coba lagi.");
    } catch {
      setError("Tidak dapat terhubung ke server. Periksa koneksi Anda.");
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="auth-form">
        <div role="status" className="alert alert-success">Kata sandi berhasil diatur.</div>
        <a href="/login" className="btn" style={{ textDecoration: "none" }}>Lanjut ke halaman masuk</a>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="auth-form">
      <ErrorAlert message={error} />
      <PasswordField label="Kata sandi baru" name="password" required minLength={8} autoComplete="new-password" hint="Minimal 8 karakter." invalid={!!error} autoFocus />
      <PasswordField label="Ulangi kata sandi" name="confirm" required minLength={8} autoComplete="new-password" invalid={!!error} />
      <SubmitButton pending={pending} pendingText="Menyimpan...">Simpan kata sandi</SubmitButton>
    </form>
  );
}
