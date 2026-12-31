import { stripTrailingSlash } from "./string";

export const isBrowser: boolean = typeof window !== "undefined";

export function getSiteUrl(): string {
  const siteUrl =
    typeof process === "undefined" ? undefined : process.env.SITE_URL;
  return stripTrailingSlash(siteUrl || "http://localhost:3000");
}

export function getCurrentPath(): string {
  if (!isBrowser) return "/";
  return `${window.location.pathname}${window.location.search}`;
}
