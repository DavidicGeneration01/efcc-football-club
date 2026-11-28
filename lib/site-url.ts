const localSiteUrl = "http://localhost:3000";

export function getSiteUrl() {
  const configuredUrl = process.env.SITE_URL?.trim();

  if (!configuredUrl) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SITE_URL must be configured with the public canonical origin in production.");
    }

    return new URL(localSiteUrl);
  }

  let siteUrl: URL;
  try {
    siteUrl = new URL(configuredUrl);
  } catch {
    throw new Error("SITE_URL must be an absolute HTTP or HTTPS origin.");
  }

  if (
    (siteUrl.protocol !== "http:" && siteUrl.protocol !== "https:") ||
    siteUrl.username ||
    siteUrl.password ||
    siteUrl.pathname !== "/" ||
    siteUrl.search ||
    siteUrl.hash
  ) {
    throw new Error("SITE_URL must contain only an HTTP or HTTPS origin.");
  }

  if (
    process.env.NODE_ENV === "production" &&
    (siteUrl.hostname === "localhost" ||
      siteUrl.hostname.endsWith(".localhost") ||
      siteUrl.hostname === "example.com" ||
      siteUrl.hostname.endsWith(".example.com"))
  ) {
    throw new Error("SITE_URL must use the explicitly configured public production domain.");
  }

  return siteUrl;
}
