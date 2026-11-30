import { AuthShell } from "@/components/auth/ui";
import { LoginForm } from "./form";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string }> }) {
  const { callbackUrl } = await searchParams;
  const safeCallback = callbackUrl && callbackUrl.startsWith("/") && !callbackUrl.startsWith("//") ? callbackUrl : "/";
  return (
    <AuthShell title="Masuk" subtitle="Silakan masuk untuk melihat dan mengelola silsilah keluarga.">
      <LoginForm callbackUrl={safeCallback} />
      <p className="auth-footer">Belum punya akun? Minta admin keluarga mengirim undangan ke email Anda.</p>
    </AuthShell>
  );
}
