"use client";

import type { ButtonHTMLAttributes } from "react";
import { useFormStatus } from "react-dom";
import { buttonClass } from "./primitives";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  small?: boolean;
  /** Shows a spinner and disables the button. */
  pending?: boolean;
};

export function Button({ variant = "primary", small, pending, disabled, children, className, ...rest }: Props) {
  return (
    <button
      type="button"
      {...rest}
      className={`${buttonClass(variant, small)} ${className ?? ""}`.trim()}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
    >
      {pending && <span className="spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}

/** Submit button for forms using server actions: pending state comes from useFormStatus. */
export function SubmitButton({ children, ...rest }: Omit<Props, "pending" | "type">) {
  const { pending } = useFormStatus();
  return <Button {...rest} type="submit" pending={pending}>{children}</Button>;
}
