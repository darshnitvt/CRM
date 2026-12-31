import type { Metadata } from "next";
import { Bricolage_Grotesque, Plus_Jakarta_Sans, Instrument_Serif } from "next/font/google";
import "./globals.css";

/*
  The three fonts the design asks for, loaded the way this project already
  loads them - through next/font/google, so they are self-hosted and no
  request leaves for Google at run time.

  Instrument Serif is italic only here on purpose: the design uses it for the
  red words in a landing-page heading and for "Welcome back", "Hours in" and
  "Amounts out" on login, and never inside the app.
*/
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["600"],
  variable: "--font-bricolage",
  display: "swap",
  fallback: ["sans-serif"],
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "600"],
  variable: "--font-jakarta",
  display: "swap",
  fallback: ["sans-serif"],
});

const instrument = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  style: ["italic"],
  variable: "--font-instrument",
  display: "swap",
  fallback: ["Georgia", "serif"],
});

/*
  Without metadataBase, Next resolves every social image against
  http://localhost:3000 in the production build, so a shared link would point
  at the sharer's own machine. NEXT_PUBLIC_SITE_URL has to be the literal
  process.env.NEXT_PUBLIC_* expression for Next to inline it at build time.
*/
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl && siteUrl.startsWith("http") ? siteUrl : "http://localhost:3000"),
  title: "TVT-CRM",
  description:
    "Hotels, employees, devices, hours, amounts and reports for TVT-CRM.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${jakarta.variable} ${instrument.variable}`}
    >
      <body className="antialiased">{children}</body>
    </html>
  );
}
