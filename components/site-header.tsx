import Link from "next/link";
import Image from "next/image";
import { StoreHeaderActions } from "@/components/store/header-actions";

const links = [
  ["ABOUT", "/club"],
  ["FIRST TEAM", "/team"],
  ["MATCH CENTRE", "/matches"],
  ["BLOG", "/news"],
  ["MEDIA", "/media"],
  ["HONOURS", "/honours"],
  ["CONTACT", "/contact"]
];

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="topline"><div className="mx-auto max-w-[1440px] px-7 py-2">OFFICIAL WEBSITE · GARKI AREA 3, ABUJA, NIGERIA</div></div>
      <div className="header-inner">
        <Link href="/" className="brand" aria-label="EFCC Football Club home">
          <Image src="/image/club/efcc-logo.webp.webp" alt="" width={118} height={131} priority className="brand-logo" />
          <span><span className="brand-name block">EFCC FOOTBALL CLUB</span><span className="brand-location block">Abuja · Nigeria</span></span>
        </Link>
        <nav className="main-nav" aria-label="Main navigation">
          {links.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}
        </nav>
        <div className="header-actions">
          <StoreHeaderActions />
        </div>
        <details className="mobile-menu">
          <summary aria-label="Open navigation menu">MENU +</summary>
          <nav className="mobile-menu-panel" aria-label="Mobile navigation">
            {links.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}
          </nav>
        </details>
      </div>
    </header>
  );
}
