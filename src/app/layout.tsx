import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Silsilah", description: "Silsilah keluarga" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0 }}>{children}</body>
    </html>
  );
}
