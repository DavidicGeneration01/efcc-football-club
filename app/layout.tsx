import type { Metadata } from "next";
import { Manrope } from "next/font/google";
import { CookieConsent } from "@/components/privacy/cookie-consent";
import { NewsletterPrompt } from "@/components/newsletter/newsletter-prompt";
import { getSiteUrl } from "@/lib/site-url";
import "./globals.css";

const manrope = Manrope({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-manrope",
  display: "swap"
});

export const metadata: Metadata = {
  title: "EFCC Football Club | Abuja, Nigeria",
  description: "The official website of EFCC Football Club, Garki Area 3, Abuja, Nigeria.",
  metadataBase: getSiteUrl()
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body className={manrope.variable}>
        {children}
        <CookieConsent />
        <NewsletterPrompt />
      </body>
    </html>
  );
}
