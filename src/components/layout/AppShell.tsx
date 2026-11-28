import type { ReactNode } from "react";
import { Navbar, type NavLink, type NavUser } from "./Navbar";

/** Page frame for authenticated pages: skip link, responsive navbar, main container. */
export function AppShell({
  links, user, logout, children,
}: { links: NavLink[]; user: NavUser; logout: ReactNode; children: ReactNode }) {
  return (
    <div className="app-shell">
      <a href="#main" className="skip-link">Lewati ke konten</a>
      <Navbar links={links} user={user}>{logout}</Navbar>
      <main id="main" className="container">{children}</main>
    </div>
  );
}
