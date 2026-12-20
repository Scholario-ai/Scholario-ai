"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import BrandLogo from "@/components/brand/BrandLogo";
import MobileTabBar from "@/components/MobileTabBar";

export default function PublicHeader() {
  const [hidden, setHidden] = useState(false);
  const lastScroll = useRef(0);

  useEffect(() => {
    lastScroll.current = window.scrollY;

    const onScroll = () => {
      const current = window.scrollY;
      const delta = current - lastScroll.current;

      if (current < 96) {
        setHidden(false);
      } else if (delta > 6) {
        setHidden(true);
      } else if (delta < -6) {
        setHidden(false);
      }

      lastScroll.current = current;
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      <header className={`topbar${hidden ? " is-hidden" : ""}`}>
        <BrandLogo href="/" size="md" priority className="brand" ariaLabel="Scholarrio home" />
        <nav aria-label="Main navigation">
          <Link href="/how-it-works">How it works</Link>
          <Link href="/#scholarships">Scholarships</Link>
          <Link href="/#pricing">Pricing</Link>
          <Link href="/#faq">FAQ</Link>
        </nav>
        <div className="public-actions">
          <Link className="top-link" href="/login">Log in</Link>
          <Link
            className="public-signup"
            href="/register"
            aria-label="Check my scholarship eligibility"
          >
            <span className="cta-long">Check My Eligibility</span>
            <span className="cta-short">Check eligibility</span>
            <ArrowUpRight size={15} />
          </Link>
        </div>
      </header>
      <MobileTabBar />
    </>
  );
}
