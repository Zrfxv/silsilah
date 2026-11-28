import { checkToken } from "@/lib/password-setup";
import { SetPasswordForm } from "./form";

const messages = {
  expired: "Tautan sudah kedaluwarsa. Minta admin mengirim ulang undangan.",
  used: "Tautan sudah pernah dipakai.",
  invalid: "Tautan tidak valid.",
} as const;

export const dynamic = "force-dynamic";

export default async function AturPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const state = await checkToken(token);
  return (
    <main style={{ maxWidth: 360, margin: "4rem auto", padding: "0 1rem" }}>
      <h1>Atur Kata Sandi</h1>
      {state === "valid" ? <SetPasswordForm token={token} /> : <p role="alert">{messages[state]}</p>}
    </main>
  );
}
