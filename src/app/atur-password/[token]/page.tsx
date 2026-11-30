import { checkToken } from "@/lib/password-setup";
import { AuthShell } from "@/components/auth/ui";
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
    <AuthShell title="Atur Kata Sandi" subtitle={state === "valid" ? "Buat kata sandi untuk akun Anda." : undefined}>
      {state === "valid" ? (
        <SetPasswordForm token={token} />
      ) : (
        <>
          <div role="alert" className="alert alert-error">{messages[state]}</div>
          <p className="auth-footer"><a className="auth-link" href="/login">Ke halaman masuk</a></p>
        </>
      )}
    </AuthShell>
  );
}
