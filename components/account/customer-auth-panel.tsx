"use client";

import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import {
  customerSignInAction,
  customerSignUpAction,
} from "@/app/account/actions";

type AuthMode = "signin" | "register";

const signInErrors: Record<string, string> = {
  configuration: "Customer sign-in is not configured yet.",
  credentials: "Email or password is incorrect.",
  recovery: "The recovery link is invalid or expired. Request a new one.",
  verification: "The verification link is invalid or expired. Request another email.",
};

const registerErrors: Record<string, string> = {
  configuration: "Customer registration is not configured yet.",
  invalid: "Check your name, email, and password. Passwords must match and be at least 12 characters.",
  unavailable: "We could not create the account. Check the details or try again later.",
};

function PasswordField({
  id,
  name,
  label,
  autoComplete,
  minLength,
  describedBy,
}: {
  id: string;
  name: string;
  label: string;
  autoComplete: string;
  minLength?: number;
  describedBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="customer-auth-label" htmlFor={id}>
      {label}
      <span className="customer-auth-password">
        <input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          minLength={minLength}
          maxLength={128}
          required
          aria-describedby={describedBy}
        />
        <button
          type="button"
          className="password-visibility"
          onClick={() => setVisible(value => !value)}
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
        >
          {visible ? <EyeOff size={19} aria-hidden /> : <Eye size={19} aria-hidden />}
        </button>
      </span>
    </label>
  );
}

export function CustomerAuthPanel({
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
  const storeReturn = returnTo === "/shop" ? "/shop" : undefined;
  const loginHref = storeReturn ? `/account/login?next=${encodeURIComponent(storeReturn)}` : "/account/login";
  const registerHref = storeReturn ? `/account/sign-up?next=${encodeURIComponent(storeReturn)}` : "/account/sign-up";
  const message = error
    ? (mode === "signin" ? signInErrors[error] : registerErrors[error])
    : undefined;

  return (
    <section className="customer-auth-card" aria-label="EFCC customer account access">
      <nav className="customer-auth-tabs" aria-label="Account sign-in and registration">
        <Link
          href={loginHref}
          className={`customer-auth-tab${mode === "signin" ? " is-active" : ""}`}
          aria-current={mode === "signin" ? "page" : undefined}
        >
          Sign in
        </Link>
        <Link
          href={registerHref}
          className={`customer-auth-tab${mode === "register" ? " is-active" : ""}`}
          aria-current={mode === "register" ? "page" : undefined}
        >
          Register
        </Link>
      </nav>

      <div className="customer-auth-content">
        {storeReturn ? (
          <p className="customer-auth-notice customer-auth-store-notice" role="status">
            Sign in or register to continue to the EFCC Official Store.
          </p>
        ) : null}
        {!configured ? (
          <p className="customer-auth-notice is-error" role="status">
            Customer accounts are temporarily unavailable because Supabase is not configured.
          </p>
        ) : mode === "signin" ? (
          <form action={customerSignInAction} className="customer-auth-form">
            {storeReturn ? <input type="hidden" name="next" value={storeReturn} /> : null}
            {message ? <p className="customer-auth-notice is-error" role="alert">{message}</p> : null}
            {verified === "1" ? <p className="customer-auth-notice" role="status">Your email is verified. Sign in to continue.</p> : null}
            {notice === "check-email" ? <p className="customer-auth-notice" role="status">Check your inbox for the account verification link.</p> : null}
            {notice === "signed-out" ? <p className="customer-auth-notice" role="status">You have signed out.</p> : null}
            <label className="customer-auth-label" htmlFor="customer-email">
              Email address
              <input id="customer-email" name="email" type="email" autoComplete="email" maxLength={254} required />
            </label>
            <PasswordField
              id="customer-password"
              name="password"
              label="Password"
              autoComplete="current-password"
            />
            <Link className="customer-auth-forgot" href="/account/forgot-password">Forgot your password?</Link>
            <button type="submit" className="customer-auth-submit">Sign in</button>
            <p className="customer-auth-switch">
              New to EFCC? <Link href={registerHref}>Register now</Link>
            </p>
          </form>
        ) : (
          <form action={customerSignUpAction} className="customer-auth-form">
            {storeReturn ? <input type="hidden" name="next" value={storeReturn} /> : null}
            {message ? <p className="customer-auth-notice is-error" role="alert">{message}</p> : null}
            <label className="customer-auth-label" htmlFor="display-name">
              Full name
              <input id="display-name" name="displayName" type="text" autoComplete="name" minLength={1} maxLength={80} required />
            </label>
            <label className="customer-auth-label" htmlFor="signup-email">
              Email address
              <input id="signup-email" name="email" type="email" autoComplete="email" maxLength={254} required />
            </label>
            <PasswordField
              id="signup-password"
              name="password"
              label="Password"
              autoComplete="new-password"
              minLength={12}
              describedBy="password-guidance"
            />
            <PasswordField
              id="confirm-password"
              name="confirmPassword"
              label="Confirm password"
              autoComplete="new-password"
              minLength={12}
            />
            <p id="password-guidance" className="customer-auth-guidance">
              Use at least 12 characters. Email verification may be required before signing in.
            </p>
            <button type="submit" className="customer-auth-submit">Create account</button>
            <p className="customer-auth-switch">
              Already registered? <Link href={loginHref}>Sign in</Link>
            </p>
          </form>
        )}
      </div>
    </section>
  );
}
