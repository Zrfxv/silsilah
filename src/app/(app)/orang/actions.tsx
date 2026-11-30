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

/** Sends the password setup link. Asks for an email first when the person has no account yet. */
export function SetupMailButton({ personId, hasAccount }: { personId: string; hasAccount: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const err = await call(`/api/persons/${personId}/setup-mail`, "POST", hasAccount ? {} : { email });
    setBusy(false);
    if (err) {
      setMessage({ tone: "error", text: err });
      return;
    }
    setMessage({ tone: "ok", text: "Tautan atur kata sandi sudah dikirim ke email pemilik." });
    setEmail("");
    router.refresh();
  }
  return (
    <form onSubmit={onSubmit} className="stack" style={{ gap: "0.5rem" }}>
      {!hasAccount && (
        <div className="field">
          <label className="field-label" htmlFor="setup-mail-email">Email pemilik</label>
          <input
            id="setup-mail-email"
            className="input"
            type="email"
            required
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <p className="field-hint">Orang ini belum punya akun. Email ini akan dipakai untuk masuk.</p>
        </div>
      )}
      <div className="button-row">
        <Button type="submit" variant="secondary" pending={busy}>
          {hasAccount ? "Kirim ulang tautan atur kata sandi" : "Kirim tautan atur kata sandi"}
        </Button>
      </div>
      <div aria-live="polite">
        {message?.tone === "error" && <span role="alert" className="field-error">{message.text}</span>}
        {message?.tone === "ok" && <span className="field-hint">{message.text}</span>}
      </div>
    </form>
  );
}
