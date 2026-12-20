import Image from "next/image";
import Link from "next/link";
import { SiteNavigation } from "@/components/site-navigation";
import { StoreHeaderActions } from "@/components/store/header-actions";

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="topline"><div className="mx-auto max-w-[1440px] px-7 py-2">OFFICIAL WEBSITE · GARKI AREA 3, ABUJA, NIGERIA</div></div>
      <div className="header-inner">
        <Link href="/" className="brand" aria-label="EFCC Football Club home">
          <Image src="/image/club/efcc-logo.webp.webp" alt="" width={118} height={131} priority className="brand-logo" />
          <span><span className="brand-name block">EFCC FOOTBALL CLUB</span><span className="brand-location block">Abuja · Nigeria</span></span>
        </Link>
        <SiteNavigation>
          <div className="header-actions"><StoreHeaderActions /></div>
        </SiteNavigation>
      </div>
    </header>
  );
}
