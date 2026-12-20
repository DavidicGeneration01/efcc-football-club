"use client";

import Link from "next/link";
import { ChevronDown, Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

const navigationItems = [
  { label: "HOME", href: "/" },
  {
    label: "ABOUT",
    items: [
      { label: "The Club", href: "/club" },
      { label: "Club Leadership", href: "/club/leadership" }
    ]
  },
  {
    label: "PLAYERS",
    items: [
      { label: "First Team", href: "/team" },
      { label: "Former Players", href: "/team/former" },
      { label: "Football Staff", href: "/team?section=staff" }
    ]
  },
  {
    label: "FOOTBALL",
    items: [
      { label: "Match Centre", href: "/matches" },
      { label: "Transfers", href: "/transfers" }
    ]
  },
  {
    label: "RESOURCES",
    items: [
      { label: "Blog", href: "/blog" },
      { label: "Videos", href: "/media" },
      { label: "Gallery", href: "/gallery" },
      { label: "Honours", href: "/honours" }
    ]
  },
  { label: "CONTACT", href: "/contact" }
] as const;

function Navigation({
  mobile = false,
  closeMenus
}: {
  mobile?: boolean;
  closeMenus: () => void;
}) {
  return (
    <nav className={mobile ? "mobile-menu-panel" : "main-nav"} aria-label={mobile ? "Mobile navigation" : "Main navigation"}>
      {navigationItems.map(item => (
        "items" in item ? (
          <details key={item.label} className="nav-dropdown">
            <summary className="nav-trigger">
              {item.label}
              <ChevronDown size={14} aria-hidden />
            </summary>
            <div className={mobile ? "mobile-nav-dropdown-panel" : "nav-dropdown-panel"}>
              {item.items.map(child => (
                <Link key={child.href} href={child.href} onClick={closeMenus}>
                  {child.label}
                </Link>
              ))}
            </div>
          </details>
        ) : (
          <Link key={item.href} href={item.href} onClick={closeMenus} className="nav-link">{item.label}</Link>
        )
      ))}
    </nav>
  );
}

export function SiteNavigation({ children }: { children: ReactNode }) {
  const mobileMenuRef = useRef<HTMLDetailsElement>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  function closeMenus() {
    document.querySelectorAll<HTMLDetailsElement>(".site-header .nav-dropdown[open]").forEach(menu => {
      menu.open = false;
    });
    if (mobileMenuRef.current) mobileMenuRef.current.open = false;
    setMobileOpen(false);
  }

  useEffect(() => {
    function closeOutsideMenus(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      document.querySelectorAll<HTMLDetailsElement>(".site-header .nav-dropdown[open]").forEach(menu => {
        if (!menu.contains(target)) menu.open = false;
      });
      if (mobileMenuRef.current?.open && !mobileMenuRef.current.contains(target)) {
        mobileMenuRef.current.open = false;
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") closeMenus();
    }

    document.addEventListener("pointerdown", closeOutsideMenus);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutsideMenus);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  return (
    <>
      <Navigation closeMenus={closeMenus} />
      {children}
      {mobileOpen ? (
        <button
          type="button"
          className="mobile-menu-backdrop"
          aria-label="Close site navigation"
          onClick={closeMenus}
        />
      ) : null}
      <details
        ref={mobileMenuRef}
        className="mobile-menu"
        onToggle={event => setMobileOpen(event.currentTarget.open)}
      >
        <summary aria-label="Toggle site navigation">
          <Menu className="mobile-menu-open" size={18} aria-hidden />
          <X className="mobile-menu-close" size={18} aria-hidden />
          <span>MENU</span>
        </summary>
        <Navigation mobile closeMenus={closeMenus} />
      </details>
    </>
  );
}
