"use client";

import { useState } from "react";

export function SetPasswordForm({ token }: { token: string }) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirm") ?? "")) {
      setError("Konfirmasi kata sandi tidak sama");
      return;
    }
    const res = await fetch("/api/password/set", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
    });
    if (res.ok) setDone(true);
    else setError((await res.json().catch(() => null))?.error ?? "Terjadi kesalahan");
  }

  if (done) return <p>Kata sandi berhasil diatur. <a href="/login">Masuk</a></p>;

  return (
    <form onSubmit={onSubmit} style={{ display: "grid", gap: "0.75rem" }}>
      <label>
        Kata sandi baru
        <input name="password" type="password" required minLength={8} autoComplete="new-password" style={{ display: "block", width: "100%" }} />
      </label>
      <label>
        Ulangi kata sandi
        <input name="confirm" type="password" required minLength={8} autoComplete="new-password" style={{ display: "block", width: "100%" }} />
      </label>
      {error && <p role="alert" style={{ color: "crimson" }}>{error}</p>}
      <button type="submit">Simpan</button>
    </form>
  );
}
