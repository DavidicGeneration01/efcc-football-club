import type { Metadata } from "next";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

// Club and legal review is required before these terms are published.
export const metadata: Metadata = {
  title: "Terms and Conditions | EFCC Football Club",
  description: "Terms for using the EFCC Football Club website."
};

const sections = [
  {
    title: "Using this website",
    text: "Use this website lawfully and do not interfere with its operation, attempt unauthorised access, or misuse its content or services. Administration features are for authorised staff only."
  },
  {
    title: "Editorial information and corrections",
    text: "Website content is provided for general information. Content may be updated or corrected as information changes. If you identify a possible error, use the club’s verified contact channels when they are published; no public corrections contact is currently listed."
  },
  {
    title: "Intellectual property and media rights",
    text: "Website text, photographs, graphics, marks and other media may be protected by intellectual-property or other rights. Do not copy, distribute or reuse material unless you have permission from the relevant rights holder or another lawful basis."
  },
  {
    title: "External links",
    text: "Links to external websites are provided for convenience. EFCC Football Club does not control those websites; their content, availability and privacy practices are governed by their own operators."
  },
  {
    title: "Website availability",
    text: "The website may be changed, interrupted or unavailable from time to time, including for maintenance or technical reasons. Continuous availability is not guaranteed."
  },
  {
    title: "Disclaimers and limitations",
    text: "To the extent permitted by applicable law, website content is provided without a guarantee that it is complete, current or uninterrupted. Nothing in these terms excludes rights or responsibilities that cannot lawfully be excluded."
  },
  {
    title: "Changes and review",
    text: "These terms may be updated as the website evolves. The published terms should be reviewed by the club and qualified legal advisers, and should include any additional details required for the club’s legal status and applicable law."
  }
];

export default function TermsPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <section className="section-hero bg-[#151515] px-6 py-24 text-white md:py-32">
          <div className="mx-auto max-w-[1384px]">
            <p className="text-xs font-bold tracking-[.2em] text-[#ffaaa1]">WEBSITE INFORMATION</p>
            <h1 className="mt-5 uppercase leading-none">Terms and conditions</h1>
            <p className="mt-6 max-w-2xl text-base leading-7 text-neutral-300">
              Important information about using the EFCC Football Club website.
            </p>
          </div>
        </section>
        <section className="section">
          <div className="section-content max-w-4xl">
            <p className="mb-8 border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950">
              These draft terms require club and legal review before publication.
            </p>
            <div className="space-y-9">
              {sections.map((section, index) => (
                <section key={section.title} aria-labelledby={`terms-${index + 1}`}>
                  <h2 id={`terms-${index + 1}`} className="text-xl font-extrabold uppercase tracking-tight">
                    {section.title}
                  </h2>
                  <p className="mt-3 text-sm leading-7 text-neutral-700">{section.text}</p>
                </section>
              ))}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
