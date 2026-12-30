import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TVT-CRM",
  description:
    "Super Admin, Hotel Admin and Niyojan dashboards for TVT-CRM.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
