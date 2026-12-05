import "./landing.css";
import type { Metadata } from "next";
import { landingDescription, landingMarkup, landingTitle } from "@/lib/landing";

export const metadata: Metadata = {
  title: { absolute: landingTitle },
  description: landingDescription,
  robots: { index: true, follow: true },
};

export default function Page() {
  return (
    <div className="promo" dangerouslySetInnerHTML={{ __html: landingMarkup(process.env.FITNESS_PUBLIC_WHATSAPP) }} />
  );
}
