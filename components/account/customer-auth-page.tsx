import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { CustomerAuthPanel } from "@/components/account/customer-auth-panel";

type AuthMode = "signin" | "register";

export function CustomerAuthPage({
  mode,
  configured,
  error,
  notice,
  verified,
  returnTo,
}: {
  mode: AuthMode;
  configured: boolean;
  error?: string;
  notice?: string;
  verified?: string;
  returnTo?: string;
}) {
  return (
    <>
      <SiteHeader />
      <main className="customer-auth-backdrop">
        <div className="customer-auth-shell">
          <div className="customer-auth-heading">
            <p className="eyebrow">EFCC FOOTBALL CLUB</p>
            <h1>{mode === "signin" ? "Welcome back" : "Join the EFCC community"}</h1>
            <p>Sign in or create an account to manage your supporter profile.</p>
          </div>
          <CustomerAuthPanel
            mode={mode}
            configured={configured}
            error={error}
            notice={notice}
            verified={verified}
            returnTo={returnTo}
          />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
