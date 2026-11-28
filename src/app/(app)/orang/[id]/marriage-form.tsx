"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/primitives";

export function MarriageForm({ personId }: { personId: string }) {
  const router = useRouter();
  const uid = useId();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    try {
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
        form.reset();
        router.refresh();
      } else {
        setError((await res.json().catch(() => null))?.error ?? "Terjadi kesalahan");
      }
    } catch {
      setError("Koneksi terputus. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="form-grid">
      <div className="field">
        <label className="field-label" htmlFor={`${uid}-spouse`}>ID pasangan</label>
        <input id={`${uid}-spouse`} name="spouseId" className="input" required />
        <span className="field-hint">Salin dari alamat halaman pasangan: /orang/ID</span>
      </div>
      <div className="form-cols">
        <div className="field">
          <label className="field-label" htmlFor={`${uid}-start`}>Tanggal menikah</label>
          <input id={`${uid}-start`} name="startDate" type="date" className="input" />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${uid}-status`}>Status</label>
          <select id={`${uid}-status`} name="status" className="input" defaultValue="married">
            <option value="married">Menikah</option>
            <option value="divorced">Cerai</option>
            <option value="widowed">Janda/duda</option>
          </select>
        </div>
      </div>
      <div aria-live="polite">{error && <Alert tone="error">{error}</Alert>}</div>
      <div className="form-actions"><Button type="submit" pending={busy}>Tambah pasangan</Button></div>
    </form>
  );
}
