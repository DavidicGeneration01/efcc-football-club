import type { Metadata } from "next";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

// Club and legal review is required before this draft is published.
export const metadata: Metadata = {
  title: "Privacy Policy | EFCC Football Club",
  description: "How the EFCC Football Club website handles information and site sessions."
};

const sections = [
  {
    title: "Information handled by the website",
    paragraphs: [
      "The public website presents club pages, published news and editorial content, player and staff profiles, and media. Visitors may create a customer account for future store use and may separately opt in to email updates through the newsletter form.",
      "Customer accounts use Supabase Authentication. Staff permissions are checked separately before access to protected administration features; a customer account alone does not grant staff access."
    ]
  },
  {
    title: "Content, database and media",
    paragraphs: [
      "The application uses Supabase for authentication and its PostgreSQL database for website content and role records. Image files are stored using Supabase Storage, with related media information held in the database.",
      "Public pages request content that is intended for publication. Administration features allow authorised staff to manage content and media. No specific retention period is defined in the application."
    ]
  },
  {
    title: "Cookies and session technology",
    paragraphs: [
      "Supabase Authentication uses necessary browser cookies to maintain and refresh signed-in sessions. The cookie preference choice is stored in this browser so it can be changed later.",
      "Optional analytics and marketing categories are off unless a visitor opts in. No analytics or advertising scripts are currently configured in the application. Newsletter signup is a separate choice and does not change cookie preferences."
    ]
  },
  {
    title: "Newsletter",
    paragraphs: [
      "Submitting the newsletter form is a separate, explicit opt-in. The normalized email address and consent time are stored in the website database; subscriber records are not publicly readable.",
      "Email delivery and subscription-management tooling are not configured yet. A signup records the visitor's request, but the website cannot currently send newsletter messages."
    ]
  },
  {
    title: "Customer accounts and store",
    paragraphs: [
      "Customer account details are handled by Supabase Authentication. The customer account area can display orders only when an order is linked to the signed-in customer. The official store catalogue, checkout and payment processing are not currently available, and no purchase can be made through the website."
    ]
  },
  {
    title: "Service providers and hosting",
    paragraphs: [
      "Supabase provides the authentication, database and media-storage services used by the application. The website hosting provider is not identified in the project source and should be named in this policy before publication."
    ]
  },
  {
    title: "Advertising",
    paragraphs: [
      "Google AdSense and other advertising code are not enabled in the current application. This policy must be updated before advertising is enabled to explain any advertising-related data use, cookies, personalisation choices and applicable privacy information."
    ]
  },
  {
    title: "Questions and requests",
    paragraphs: [
      "The website does not currently publish a dedicated privacy contact channel. Verified club contact details should be added before this policy is published so visitors know where to direct privacy questions or requests."
    ]
  },
  {
    title: "Updates",
    paragraphs: [
      "This notice may be revised as website features and service providers change. The published version should include an accurate review date and reflect the services actually in use."
    ]
  }
];

export default function PrivacyPolicyPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <section className="section-hero bg-[#151515] px-6 py-24 text-white md:py-32">
          <div className="mx-auto max-w-[1384px]">
            <p className="text-xs font-bold tracking-[.2em] text-[#ffaaa1]">WEBSITE INFORMATION</p>
            <h1 className="mt-5 uppercase leading-none">Privacy policy</h1>
            <p className="mt-6 max-w-2xl text-base leading-7 text-neutral-300">
              Information about account sessions, cookie choices and optional email signup on this website.
            </p>
          </div>
        </section>
        <section className="section">
          <div className="section-content max-w-4xl">
            <p className="mb-8 border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950">
              This draft describes the current application implementation and requires club and legal review before publication.
            </p>
            <div className="space-y-9">
              {sections.map(section => (
                <section key={section.title} aria-labelledby={`privacy-${section.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
                  <h2 id={`privacy-${section.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`} className="text-xl font-extrabold uppercase tracking-tight">
                    {section.title}
                  </h2>
                  <div className="mt-3 space-y-3">
                    {section.paragraphs.map(paragraph => (
                      <p key={paragraph} className="text-sm leading-7 text-neutral-700">{paragraph}</p>
                    ))}
                  </div>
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
