"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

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
  async function act(action: "approve" | "reject") {
    const note = action === "reject" ? window.prompt("Alasan penolakan (opsional)") ?? "" : "";
    const err = await call(`/api/persons/${personId}/verify`, "POST", { action, note });
    setError(err);
    if (!err) router.refresh();
  }
  return (
    <span>
      <button onClick={() => act("approve")}>Setujui</button>{" "}
      <button onClick={() => act("reject")}>Tolak</button>
      {error && <span role="alert" style={{ color: "crimson" }}> {error}</span>}
    </span>
  );
}

export function DeleteButton({ personId }: { personId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  async function onClick() {
    if (!window.confirm("Hapus data ini?")) return;
    const err = await call(`/api/persons/${personId}`, "DELETE");
    setError(err);
    if (!err) router.push("/orang");
  }
  return (
    <span>
      <button onClick={onClick}>Hapus</button>
      {error && <span role="alert" style={{ color: "crimson" }}> {error}</span>}
    </span>
  );
}
