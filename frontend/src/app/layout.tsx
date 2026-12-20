import type { Metadata, Viewport } from "next";
import { BRAND_LOGO_FULL, BRAND_LOGO_MARK, BRAND_NAME, SITE_URL } from "@/components/brand/brand";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: `${BRAND_NAME} | Find scholarships you can actually get`,
  description:
    `Tell ${BRAND_NAME} about yourself and get scholarship recommendations based on your profile, eligibility, goals, and preferences.`,
  icons: {
    icon: BRAND_LOGO_MARK.src,
    apple: BRAND_LOGO_MARK.src,
  },
  openGraph: {
    title: `${BRAND_NAME} | Find scholarships you can actually get`,
    description:
      "Profile-first scholarship matching with clear eligibility rules, visible deadlines, and an honest shortlist.",
    type: "website",
    images: [{ url: BRAND_LOGO_FULL.src, width: BRAND_LOGO_FULL.width, height: BRAND_LOGO_FULL.height, alt: BRAND_NAME }],
  },
  twitter: {
    card: "summary",
    title: `${BRAND_NAME} | Find scholarships you can actually get`,
    description:
      "Profile-first scholarship matching with clear eligibility rules, visible deadlines, and an honest shortlist.",
    images: [BRAND_LOGO_FULL.src],
  },
};

export const viewport: Viewport = {
  themeColor: "#0D4F4B",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
