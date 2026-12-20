import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { SectionHeading } from "@/components/section-heading";
import { NewsCard } from "@/components/news/news-card";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { getLatestPublishedNews, NewsQueryError } from "@/lib/news/queries";
import { HomeMatchWidget } from "@/components/matches/home-match-widget";
import { getHomepageMatches, MatchQueryError } from "@/lib/matches/queries";

export default async function HomePage() {
  const supabaseAvailable = hasSupabaseEnv();
  let newsUnavailable = !supabaseAvailable;
  let matchUnavailable = !supabaseAvailable;
  const newsRequest: ReturnType<typeof getLatestPublishedNews> = supabaseAvailable
    ? getLatestPublishedNews(3).catch(error => {
      if (!(error instanceof NewsQueryError)) throw error;
      console.error("Could not load published news for the homepage.", error);
      newsUnavailable = true;
      return [];
    })
    : Promise.resolve([]);
  const matchRequest: ReturnType<typeof getHomepageMatches> = supabaseAvailable
    ? getHomepageMatches().catch(error => {
      if (!(error instanceof MatchQueryError)) throw error;
      console.error("Could not load match data for the homepage.", error);
      matchUnavailable = true;
      return { fixture: null, result: null, live: [] };
    })
    : Promise.resolve({ fixture: null, result: null, live: [] });
  const [latestNews, matchData] = await Promise.all([newsRequest, matchRequest]);

  return (
    <>
      <SiteHeader />
      <main>
        <section className="hero">
          <div className="hero-content">
            <div className="eyebrow">EFCC FOOTBALL CLUB · GARKI AREA 3, ABUJA</div>
            <h1>Our city.<br />Our colours.<br /><span className="text-[#ffaaa1]">Our club.</span></h1>
            <p>Welcome to the official digital home of EFCC Football Club. Follow the team, discover our story and be part of the journey.</p>
            <Link href="/club" className="primary-button">Discover the club <span aria-hidden>↗</span></Link>
          </div>
        </section>

        <section className="section">
          <SectionHeading eyebrow="The latest from EFCC" title="Blogging" hrefLabel="All posts" href="/blog" />
          <div className="news-grid">
            {latestNews.length ? latestNews.map((article, index) => (
              <NewsCard key={article.id} article={article} featured={index === 0} />
            )) : (
              <div className="col-span-full border border-dashed border-neutral-300 bg-neutral-50 p-7 text-sm leading-6 text-neutral-600">
                {newsUnavailable
                  ? "Blog posts are temporarily unavailable. Please check back later."
                  : "No blog posts have been published yet."}
              </div>
            )}
          </div>
        </section>

        <section className="match-band">
          <div className="match-inner">
            <div className="match-band-heading">
              <div className="match-label">Match centre</div>
              <h2 className="mt-3 font-extrabold uppercase tracking-tight">
                {matchData.live.length ? "Live from the pitch" : matchData.fixture ? "The next match" : "Matchday"}
              </h2>
              <p className="mt-2 text-sm text-neutral-400">
                {matchData.live.length
                  ? "Follow the live score and match events."
                  : matchData.fixture?.venue ?? "Fixtures and results published by the club."}
              </p>
            </div>
            <HomeMatchWidget
              fixture={matchData.fixture}
              result={matchData.result}
              live={matchData.live}
              unavailable={matchUnavailable}
            />
          </div>
        </section>

        <section className="dark-section">
          <div className="section">
            <SectionHeading eyebrow="Inside the club" title="More from EFCC" />
            <div className="feature-grid">
              <Link href="/team" className="feature-tile feature-tile-team"><span>01 · First team</span><h3>Meet the squad ↗</h3></Link>
              <Link href="/media" className="feature-tile feature-tile-media"><span>02 · Club videos</span><h3>Watch videos ↗</h3></Link>
              <Link href="/honours" className="feature-tile feature-tile-journey"><span>03 · Our journey</span><h3>Honours & history ↗</h3></Link>
            </div>
          </div>
        </section>

        <section className="section">
          <SectionHeading eyebrow="Wear the colours" title="Official EFCC store" />
          <div className="promo-banner flex flex-col items-start justify-between gap-5 p-8 md:flex-row md:items-center md:p-12">
            <div><p className="promo-kicker text-xs font-bold tracking-[.18em] text-[#da291c]">THE CLUB. THE COLOURS.</p><h3 className="store-title mt-3 max-w-xl uppercase leading-none tracking-tight">Your colours. Your club.</h3><p className="promo-description mt-3 text-sm text-neutral-600">Official jerseys and merchandise will be available here.</p></div>
            <Link href="/shop" className="primary-button">Explore the store ↗</Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
