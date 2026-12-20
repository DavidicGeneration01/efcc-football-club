import { permanentRedirect } from "next/navigation";

export default async function NewsRedirect({
  searchParams
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const { page: pageValue } = await searchParams;
  const page = Array.isArray(pageValue) ? pageValue[0] : pageValue;
  permanentRedirect(page ? `/blog?page=${encodeURIComponent(page)}` : "/blog");
}
