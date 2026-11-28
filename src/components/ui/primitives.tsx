import Link from "next/link";
import type { ReactNode } from "react";
import { statusLabel, statusTone } from "@/lib/ui";

type Variant = "primary" | "secondary" | "danger" | "ghost";

/** Class names for a button or a link that looks like one. */
export function buttonClass(variant: Variant = "primary", small = false): string {
  return ["button", variant !== "primary" && `button-${variant}`, small && "button-sm"].filter(Boolean).join(" ");
}

export function LinkButton({
  href, children, variant = "primary", small = false,
}: { href: string; children: ReactNode; variant?: Variant; small?: boolean }) {
  return <Link href={href} className={buttonClass(variant, small)}>{children}</Link>;
}

export function Badge({ tone = "neutral", children }: { tone?: "neutral" | "warning" | "success" | "danger" | "info"; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge badge-${statusTone(status)}`}>{statusLabel(status)}</span>;
}

export function Card({ title, children, className = "" }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`.trim()}>
      {title && <h2 className="card-title">{title}</h2>}
      {children}
    </section>
  );
}

export function PageHeader({
  title, subtitle, actions,
}: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Breadcrumb({ links }: { links: { href: string; label: string }[] }) {
  return (
    <nav className="breadcrumb no-print" aria-label="Navigasi halaman">
      {links.map((l, i) => (
        <span key={l.href}>
          {i > 0 && <span aria-hidden="true" className="muted"> / </span>}
          <Link href={l.href}>{l.label}</Link>
        </span>
      ))}
    </nav>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><path d="M17 5.5a3 3 0 0 1 0 5.5M18.5 14.5c1.9.6 3 2.3 3 5.5" />
        </svg>
      </span>
      <h2 className="empty-title">{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Alert({
  tone = "error", children,
}: { tone?: "error" | "success" | "warning" | "info"; children: ReactNode }) {
  return (
    <div className={`alert alert-${tone}`} role={tone === "error" ? "alert" : "status"}>
      {children}
    </div>
  );
}

export function Spinner() {
  return <span className="spinner spinner-dark" role="status" aria-label="Memuat" />;
}
