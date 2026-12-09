import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export function AccountFrame({
  eyebrow = "EFCC CUSTOMER ACCOUNT",
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <SiteHeader />
      <main>
        <section className="section-hero px-5 py-16 text-white sm:py-20">
          <div className="mx-auto max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-[#ffaaa1]">{eyebrow}</p>
            <h1 className="mt-4 text-4xl font-extrabold uppercase leading-none tracking-tight sm:text-5xl">{title}</h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-neutral-300">{description}</p>
          </div>
        </section>
        <section className="section">
          <div className="mx-auto max-w-3xl">{children}</div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
