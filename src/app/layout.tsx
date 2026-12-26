import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { FIRM } from "@/lib/business";
import "./globals.css";

const title = `${FIRM.name}, Denver`;
const description =
  "Kitchens, bathrooms, basements and porches in Denver’s older houses. Prices on the first page, and a reply from the owner. A demo: the business is fictional.";
/** Read when a page is asked for, because building needs no settings. */
export function generateMetadata(): Metadata {
  const site = URL.parse(process.env.APP_URL ?? "");
  return {
    ...(site && { metadataBase: site }),
    title: { default: title, template: `%s | ${FIRM.short}` },
    description,
    openGraph: { type: "website", locale: "en_US", siteName: FIRM.name, title, description },
    twitter: { card: "summary_large_image" },
  };
}
export const viewport: Viewport = { themeColor: "#0b1f44" };

export default function Root({ children }: { children: ReactNode }) {
  return (
    <html lang="en-US" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
