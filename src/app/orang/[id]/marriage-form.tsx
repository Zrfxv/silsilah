"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function MarriageForm({ personId }: { personId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const res = await fetch(`/api/persons/${personId}/marriages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        spouseId: String(f.get("spouseId") ?? "").trim(),
        startDate: String(f.get("startDate") ?? "") || null,
        status: String(f.get("status") ?? "married"),
      }),
    });
    if (res.ok) {
      setError(null);
      router.refresh();
    } else {
      setError((await res.json().catch(() => null))?.error ?? "Terjadi kesalahan");
    }
  }

  return (
    <form onSubmit={submit} style={{ display: "grid", gap: "0.5rem", maxWidth: 420 }}>
      <label>ID pasangan (salin dari alamat halaman /orang/ID)
        <input name="spouseId" required style={{ width: "100%" }} />
      </label>
      <label>Tanggal menikah <input name="startDate" type="date" /></label>
      <label>Status
        <select name="status" defaultValue="married">
          <option value="married">Menikah</option>
          <option value="divorced">Cerai</option>
          <option value="widowed">Janda/duda</option>
        </select>
      </label>
      {error && <p role="alert" style={{ color: "crimson" }}>{error}</p>}
      <button type="submit">Tambah pasangan</button>
    </form>
  );
}
