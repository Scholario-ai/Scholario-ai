import Link from "next/link";
import BrandLogo from "@/components/brand/BrandLogo";
import { BRAND_NAME, SUPPORT_EMAIL } from "@/components/brand/brand";

const columns = [
  {
    title: "Product",
    links: [
      { label: "How it works", href: "/how-it-works" },
      { label: "Pricing", href: "/#pricing" },
      { label: "Why trust us", href: "/#trust" },
      { label: "FAQ", href: "/#faq" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Create account", href: "/register" },
      { label: "Log in", href: "/login" },
      { label: "Forgot password", href: "/forgot-password" },
      { label: "Student workspace", href: "/dashboard" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy policy", href: "/privacy" },
      { label: "Terms of service", href: "/terms" },
      { label: "Refund policy", href: "/refund-policy" },
      { label: "Contact", href: "/contact" },
    ],
  },
];

export default function PublicFooter() {
  return (
    <footer className="lp-footer">
      <div className="lp-footer-top">
        <div className="lp-footer-brand">
          <BrandLogo href="/" size="lg" className="brand" ariaLabel="Scholarrio home" />
          <p>Thoughtful tools for your next chapter. Built for students, with care.</p>
          <a className="lp-footer-mail" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
        </div>
        <div className="lp-footer-cols">
          {columns.map((column) => (
            <div key={column.title}>
              <h2>{column.title}</h2>
              <ul>
                {column.links.map((link) => (
                  <li key={link.label}><Link href={link.href}>{link.label}</Link></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <div className="lp-footer-note">
        <p>
          {BRAND_NAME} is an independent scholarship discovery tool. It is not affiliated with any
          university, government, or funding body. Selection ratios and chances are estimates, not
          guarantees of admission or funding. Always verify details on the official provider page.
        </p>
      </div>
      <div className="lp-footer-bottom">
        <span>Ac {new Date().getFullYear()} {BRAND_NAME}. All rights reserved.</span>
        <span>Made for students, starting from Pakistan and beyond.</span>
      </div>
    </footer>
  );
}
