import Link from "next/link";
import { CookieSettingsLink } from "@/components/privacy/cookie-settings-link";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div>
          <div className="brand-mark">EFCC</div>
          <h2 className="footer-title mt-4 text-lg">EFCC FOOTBALL CLUB</h2>
          <p className="footer-note mt-3">The official digital home of EFCC Football Club, Garki Area 3, Abuja, Nigeria. Club stories, matches, players and official merchandise.</p>
        </div>
        <div className="footer-links">
          <Link href="/club">About</Link><Link href="/team">First Team</Link><Link href="/matches">Matches</Link><Link href="/blog">Blog</Link><Link href="/media">Videos</Link><Link href="/shop">Store</Link><Link href="/contact">Contact</Link><Link href="/privacy">Privacy Policy</Link><Link href="/terms">Terms</Link>
          <CookieSettingsLink />
        </div>
      </div>
      <div className="footer-bottom">© {new Date().getFullYear()} EFCC Football Club · All rights reserved</div>
    </footer>
  );
}
