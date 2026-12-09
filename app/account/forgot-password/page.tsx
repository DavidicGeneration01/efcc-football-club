import Link from "next/link";
import { AccountFrame } from "@/components/account/account-frame";
import { requestPasswordRecoveryAction } from "@/app/account/actions";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const params = await searchParams;
  return (
    <AccountFrame title="Reset password" description="Request a secure password recovery link by email.">
      <section className="account-form rounded-sm border border-neutral-200 bg-white p-6 shadow-[0_12px_32px_rgba(17,17,17,.07)] sm:p-9">
        <form action={requestPasswordRecoveryAction} className="space-y-5">
          {params.notice === "sent" ? (
            <p className="text-sm leading-6 text-neutral-700" role="status">
              If an account matches that email, a password recovery link will be sent.
            </p>
          ) : null}
          {params.error === "invalid" ? <p className="text-sm text-red-800" role="alert">Enter a valid email address.</p> : null}
          {params.error === "configuration" || params.error === "send" ? <p className="text-sm text-red-800" role="alert">Password recovery is temporarily unavailable. Please try again later.</p> : null}
          <label className="block text-xs font-bold uppercase tracking-wider" htmlFor="recovery-email">
            Email
            <input id="recovery-email" name="email" type="email" autoComplete="email" maxLength={254} required className="mt-2 block w-full" />
          </label>
          <button type="submit" className="primary-button mt-1">Send recovery link</button>
          <Link className="block text-sm text-[#a71916] underline" href="/account/login">Back to sign in</Link>
        </form>
      </section>
    </AccountFrame>
  );
}
