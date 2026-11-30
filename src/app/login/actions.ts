"use server";

import { AuthError } from "next-auth";
import { headers } from "next/headers";
import { signIn } from "@/auth";
import { isLoginLimited } from "@/lib/login-limit";

export type LoginState = { error?: string; email?: string };

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const callback = String(formData.get("callbackUrl") ?? "");
  const redirectTo = callback.startsWith("/") && !callback.startsWith("//") ? callback : "/";

  if (!email || !password) return { error: "Email dan kata sandi wajib diisi.", email };
  if (isLoginLimited({ headers: await headers() }, email)) {
    return { error: "Terlalu banyak percobaan gagal. Tunggu sekitar 15 menit lalu coba lagi.", email };
  }
  try {
    await signIn("credentials", { email, password, redirectTo });
  } catch (e) {
    if (e instanceof AuthError) {
      if (e.type === "CredentialsSignin") return { error: "Email atau kata sandi salah.", email };
      console.error("[login] Kesalahan Auth.js:", e.type, e.message);
      return { error: "Login gagal karena kesalahan server. Coba lagi atau hubungi admin.", email };
    }
    throw e;
  }
  return { email };
}
