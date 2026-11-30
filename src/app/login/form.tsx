"use client";

import { useActionState } from "react";
import { ErrorAlert, PasswordField, SubmitButton, TextField } from "@/components/auth/ui";
import { loginAction, type LoginState } from "./actions";

export function LoginForm({ callbackUrl }: { callbackUrl: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});
  return (
    <form action={action} className="auth-form" noValidate={false}>
      <input type="hidden" name="callbackUrl" value={callbackUrl} />
      <ErrorAlert message={state.error} />
      <TextField
        label="Email"
        name="email"
        type="email"
        required
        autoComplete="username"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="nama@contoh.com"
        defaultValue={state.email}
        invalid={!!state.error}
        autoFocus
      />
      <PasswordField label="Kata sandi" name="password" required autoComplete="current-password" placeholder="Masukkan kata sandi" invalid={!!state.error} />
      <SubmitButton pending={pending} pendingText="Memproses...">Masuk</SubmitButton>
    </form>
  );
}
