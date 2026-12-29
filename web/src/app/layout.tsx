import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Hotel and Niyojan ERP CRM",
  description:
    "Super Admin, Hotel Admin and Niyojan dashboards for the Hotel and Niyojan ERP CRM.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
