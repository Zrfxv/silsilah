"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/primitives";

export interface NavLink { href: string; label: string }
export interface NavUser { id: string; name: string; photo: string | null; roleLabel: string }

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function Navbar({ links, user, children }: { links: NavLink[]; user: NavUser; children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link href="/" className="navbar-brand" onClick={() => setOpen(false)}>
          <span className="navbar-logo" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="5" r="2.5" /><circle cx="5" cy="19" r="2.5" /><circle cx="19" cy="19" r="2.5" /><path d="M12 7.5V12M12 12H5v4.5M12 12h7v4.5" />
            </svg>
          </span>
          Silsilah
        </Link>
        <button
          type="button"
          className="nav-toggle"
          aria-expanded={open}
          aria-controls="nav-panel"
          onClick={() => setOpen((o) => !o)}
        >
          {open ? "Tutup" : "Menu"}
        </button>
        <div id="nav-panel" className="nav-panel" data-open={open}>
          <nav aria-label="Menu utama">
            <ul className="nav-links">
              {links.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="nav-link"
                    aria-current={isActive(pathname, l.href) ? "page" : undefined}
                    onClick={() => setOpen(false)}
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="nav-user">
            <Avatar id={user.id} name={user.name} photo={user.photo} size="sm" />
            <span className="nav-user-name">{user.name}</span>
            <Badge tone="info">{user.roleLabel}</Badge>
            {children}
          </div>
        </div>
      </div>
    </header>
  );
}
