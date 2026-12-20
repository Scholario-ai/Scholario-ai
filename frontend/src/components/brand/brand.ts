export const BRAND_NAME = "Scholarrio";
export const BRAND_TAGLINE = "Find scholarships you can actually get";
export const SUPPORT_EMAIL = "support@scholarrio.com";
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://scholarrio.com";

export const BRAND_LOGO_FULL = {
  src: "/images/logo/Nlogo.png",
  width: 860,
  height: 308,
  alt: BRAND_NAME,
} as const;

export const BRAND_LOGO_MARK = {
  src: "/images/logo/logo.png",
  width: 612,
  height: 408,
  alt: BRAND_NAME,
} as const;
