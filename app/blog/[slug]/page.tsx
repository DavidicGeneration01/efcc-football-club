import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { getPublishedArticle, NewsQueryError } from "@/lib/news/queries";
import { parseNewsContent } from "@/lib/news/content";
import { getSiteUrl } from "@/lib/site-url";
import { FormattedText } from "@/components/team/profile-biography";

type BlogRouteProps = { params: Promise<{ slug: string }> };

function getBlogArticleUrl(slug: string) {
  return new URL(`/blog/${encodeURIComponent(slug)}`, getSiteUrl()).toString();
}

export async function generateMetadata({ params }: BlogRouteProps): Promise<Metadata> {
  const { slug } = await params;
  if (!hasSupabaseEnv()) return { title: "Blog | EFCC Football Club" };

  try {
    const article = await getPublishedArticle(slug);
    if (!article) return { title: "Blog post not found | EFCC Football Club" };

    const title = article.seo_title || article.title;
    const description = article.seo_description || article.excerpt || undefined;
    const articleUrl = getBlogArticleUrl(article.slug);
    const image = article.featured_image ? [article.featured_image] : undefined;

    return {
      title: article.seo_title || `${article.title} | EFCC Football Club`,
      description,
      alternates: { canonical: articleUrl },
      openGraph: {
        type: "article",
        url: articleUrl,
        title,
        description,
        publishedTime: article.published_at ?? undefined,
        modifiedTime: article.updated_at,
        images: image
      },
      twitter: {
        card: image ? "summary_large_image" : "summary",
        title,
        description,
        images: image
      }
    };
  } catch (error) {
    if (!(error instanceof NewsQueryError)) throw error;
    console.error("Could not load metadata for the public blog post.", error);
    return { title: "Blog | EFCC Football Club" };
  }
}

export default async function BlogArticlePage({ params }: BlogRouteProps) {
  const { slug } = await params;
  if (!hasSupabaseEnv()) {
    return (
      <>
        <SiteHeader />
        <main className="section">
          <p className="border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900" role="status">
            Blog posts are temporarily unavailable. Please check back later.
          </p>
        </main>
        <SiteFooter />
      </>
    );
  }

  let article;
  try {
    article = await getPublishedArticle(slug);
  } catch (error) {
    if (!(error instanceof NewsQueryError)) throw error;
    console.error("Could not load the public blog post.", error);
    return (
      <>
        <SiteHeader />
        <main className="section">
          <p className="border border-red-200 bg-red-50 p-6 text-sm text-red-800" role="alert">
            This blog post is temporarily unavailable. Please try again later.
          </p>
        </main>
        <SiteFooter />
      </>
    );
  }

  if (!article) notFound();

  const publishedAt = article.published_at
    ? new Intl.DateTimeFormat("en-NG", { dateStyle: "long" }).format(new Date(article.published_at))
    : null;
  const contentBlocks = parseNewsContent(article.body);
  const isBlockContent = article.body.startsWith("__EFCC_NEWS_CONTENT__");
  const articleUrl = getBlogArticleUrl(article.slug);
  const encodedUrl = encodeURIComponent(articleUrl);
  const encodedTitle = encodeURIComponent(article.title);

  return (
    <>
      <SiteHeader />
      <main>
        <article>
          <header className="bg-[#151515] px-5 py-16 text-white sm:py-24">
            <div className="mx-auto max-w-4xl">
              <p className="text-xs font-bold tracking-[.2em] text-[#ffaaa1]">
                {article.category?.name ?? "EFCC FOOTBALL CLUB"}
              </p>
              <h1 className="mt-5 text-3xl font-extrabold uppercase leading-tight tracking-tight sm:text-5xl">
                {article.title}
              </h1>
              {article.excerpt ? <p className="mt-5 max-w-3xl text-base leading-7 text-neutral-300">{article.excerpt}</p> : null}
              {publishedAt ? <time className="mt-6 block text-xs font-bold uppercase tracking-wider text-neutral-400" dateTime={article.published_at ?? undefined}>{publishedAt}</time> : null}
            </div>
          </header>

          <div className="mx-auto max-w-4xl px-5 py-10 sm:py-14">
            {article.featured_image ? (
              <div className="relative mb-10 aspect-[16/9] overflow-hidden bg-neutral-100">
                <Image
                  src={article.featured_image}
                  alt={article.title}
                  fill
                  priority
                  unoptimized
                  sizes="(max-width: 896px) 100vw, 896px"
                  className="object-cover"
                />
              </div>
            ) : null}
            <nav aria-label="Share this blog post" className="mb-8 flex flex-wrap items-center gap-3 border-y border-neutral-200 py-4 text-sm">
              <span className="mr-1 font-bold">Share this post</span>
              <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#b51f17] hover:underline">Facebook</a>
              <a href={`https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#b51f17] hover:underline">X</a>
              <a href={`https://wa.me/?text=${encodeURIComponent(`${article.title} ${articleUrl}`)}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#b51f17] hover:underline">WhatsApp</a>
            </nav>
            {isBlockContent ? (
              <div className="space-y-8">
                {contentBlocks.map((block, index) => block.type === "text" ? (
                  <FormattedText
                    key={index}
                    text={block.text}
                    headingLevel="h2"
                    className="space-y-5 break-words text-base leading-8 text-neutral-800 sm:text-lg"
                    headingClassName="text-2xl font-extrabold leading-tight tracking-tight text-neutral-950 sm:text-3xl"
                  />
                ) : (
                  <figure key={block.mediaId} className="overflow-hidden">
                    <div className="relative aspect-[16/9] overflow-hidden bg-neutral-100">
                      <Image
                        src={`/api/news-media/${block.mediaId}`}
                        alt={block.alt || article.title}
                        fill
                        unoptimized
                        sizes="(max-width: 896px) 100vw, 896px"
                        className="object-contain"
                      />
                    </div>
                    {block.caption ? <figcaption className="mt-3 text-sm leading-6 text-neutral-600">{block.caption}</figcaption> : null}
                  </figure>
                ))}
              </div>
            ) : (
              <FormattedText
                text={article.body}
                headingLevel="h2"
                className="space-y-5 break-words text-base leading-8 text-neutral-800 sm:text-lg"
                headingClassName="text-2xl font-extrabold leading-tight tracking-tight text-neutral-950 sm:text-3xl"
              />
            )}
          </div>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
