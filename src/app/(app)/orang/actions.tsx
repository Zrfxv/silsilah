"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.ok) return null;
  return (await res.json().catch(() => null))?.error ?? "Terjadi kesalahan";
}

export function VerifyButtons({ personId }: { personId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  async function act(action: "approve" | "reject") {
    const note = action === "reject" ? window.prompt("Alasan penolakan (opsional)") ?? "" : "";
    setBusy(action);
    const err = await call(`/api/persons/${personId}/verify`, "POST", { action, note });
    setBusy(null);
    setError(err);
    if (!err) router.refresh();
  }
  return (
    <span className="button-row">
      <Button small onClick={() => act("approve")} pending={busy === "approve"} disabled={busy !== null}>Setujui</Button>
      <Button small variant="danger" onClick={() => act("reject")} pending={busy === "reject"} disabled={busy !== null}>Tolak</Button>
      {error && <span role="alert" className="field-error">{error}</span>}
    </span>
  );
}

export function DeleteButton({ personId }: { personId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function onClick() {
    if (!window.confirm("Hapus data ini?")) return;
    setBusy(true);
    const err = await call(`/api/persons/${personId}`, "DELETE");
    setBusy(false);
    setError(err);
    if (!err) router.push("/orang");
  }
  return (
    <span className="button-row">
      <Button variant="danger" onClick={onClick} pending={busy}>Hapus</Button>
      {error && <span role="alert" className="field-error">{error}</span>}
    </span>
  );
}
