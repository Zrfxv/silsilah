"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/primitives";

function useJsonForm(url: (f: FormData) => string, body: (f: FormData) => unknown, confirmText?: string) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (confirmText && !window.confirm(confirmText)) return;
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    try {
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
    } catch {
      setMsg({ ok: false, text: "Koneksi terputus. Coba lagi." });
    } finally {
      setBusy(false);
    }
  }
  return { submit, msg, busy };
}

function Msg({ msg }: { msg: { ok: boolean; text: string } | null }) {
  return <div aria-live="polite">{msg && <Alert tone={msg.ok ? "success" : "error"}>{msg.text}</Alert>}</div>;
}

export function FamilyForm() {
  const uid = useId();
  const { submit, msg, busy } = useJsonForm(() => "/api/admin/families", (f) => ({ name: f.get("name") }));
  return (
    <form onSubmit={submit} className="form-grid">
      <div className="field">
        <label className="field-label" htmlFor={uid}>Nama keluarga</label>
        <input id={uid} name="name" className="input" required />
      </div>
      <Msg msg={msg} />
      <div className="form-actions"><Button type="submit" pending={busy}>Buat keluarga</Button></div>
    </form>
  );
}

export function AssignAdminForm({ familyId }: { familyId: string }) {
  const uid = useId();
  const { submit, msg, busy } = useJsonForm(() => `/api/admin/families/${familyId}/admins`, (f) => ({ email: f.get("email") }));
  return (
    <form onSubmit={submit} className="form-grid">
      <div className="field">
        <label className="field-label" htmlFor={uid}>Email pengguna</label>
        <input id={uid} name="email" type="email" className="input" required />
      </div>
      <Msg msg={msg} />
      <div className="form-actions"><Button type="submit" variant="secondary" pending={busy}>Jadikan admin keluarga</Button></div>
    </form>
  );
}

export function MergeForm() {
  const uid = useId();
  const { submit, msg, busy } = useJsonForm(
    () => "/api/admin/merge",
    (f) => ({ keepId: String(f.get("keepId")).trim(), dropId: String(f.get("dropId")).trim() }),
    "Gabungkan data? Data duplikat akan dihapus dan tidak dapat dikembalikan.",
  );
  return (
    <form onSubmit={submit} className="form-grid">
      <div className="form-cols">
        <div className="field">
          <label className="field-label" htmlFor={`${uid}-keep`}>ID yang dipertahankan</label>
          <input id={`${uid}-keep`} name="keepId" className="input" required />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${uid}-drop`}>ID duplikat (dihapus)</label>
          <input id={`${uid}-drop`} name="dropId" className="input" required />
        </div>
      </div>
      <Msg msg={msg} />
      <div className="form-actions"><Button type="submit" variant="danger" pending={busy}>Gabungkan</Button></div>
    </form>
  );
}
