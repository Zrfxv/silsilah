"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

function useJsonForm(url: (f: FormData) => string, body: (f: FormData) => unknown, confirmText?: string) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (confirmText && !window.confirm(confirmText)) return;
    const form = e.currentTarget;
    const f = new FormData(form);
    const res = await fetch(url(f), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body(f)),
    });
    if (res.ok) {
      setMsg({ ok: true, text: "Berhasil" });
      form.reset();
      router.refresh();
    } else {
      setMsg({ ok: false, text: (await res.json().catch(() => null))?.error ?? "Terjadi kesalahan" });
    }
  }
  return { submit, msg };
}

function Msg({ msg }: { msg: { ok: boolean; text: string } | null }) {
  return msg ? <span role="alert" style={{ color: msg.ok ? "green" : "crimson" }}> {msg.text}</span> : null;
}

export function FamilyForm() {
  const { submit, msg } = useJsonForm(() => "/api/admin/families", (f) => ({ name: f.get("name") }));
  return (
    <form onSubmit={submit}>
      <input name="name" placeholder="Nama keluarga" required /> <button type="submit">Buat keluarga</button>
      <Msg msg={msg} />
    </form>
  );
}

export function AssignAdminForm({ familyId }: { familyId: string }) {
  const { submit, msg } = useJsonForm(() => `/api/admin/families/${familyId}/admins`, (f) => ({ email: f.get("email") }));
  return (
    <form onSubmit={submit}>
      <input name="email" type="email" placeholder="Email pengguna" required /> <button type="submit">Jadikan admin keluarga</button>
      <Msg msg={msg} />
    </form>
  );
}

export function MergeForm() {
  const { submit, msg } = useJsonForm(
    () => "/api/admin/merge",
    (f) => ({ keepId: String(f.get("keepId")).trim(), dropId: String(f.get("dropId")).trim() }),
    "Gabungkan data? Data duplikat akan dihapus dan tidak dapat dikembalikan.",
  );
  return (
    <form onSubmit={submit} style={{ display: "grid", gap: "0.5rem", maxWidth: 420 }}>
      <label>ID yang dipertahankan <input name="keepId" required style={{ width: "100%" }} /></label>
      <label>ID duplikat (dihapus) <input name="dropId" required style={{ width: "100%" }} /></label>
      <div><button type="submit">Gabungkan</button><Msg msg={msg} /></div>
    </form>
  );
}
