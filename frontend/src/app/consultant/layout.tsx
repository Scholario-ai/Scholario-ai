"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Briefcase,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Users,
  X,
} from "lucide-react";
import { getMe, isAuthError, signOut } from "@/lib/api";
import BrandLogo from "@/components/brand/BrandLogo";
import { BRAND_NAME } from "@/components/brand/brand";

const consultantLinks = [
  { href: "/consultant/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/consultant/scholarships", label: "My scholarships", icon: FileSpreadsheet },
  { href: "/consultant/applicants", label: "Applicants", icon: Users },
  { href: "/consultant/warnings", label: "Warnings", icon: AlertTriangle },
  { href: "/consultant/settings", label: "Settings", icon: Settings },
];

const labels = Object.fromEntries(consultantLinks.map((link) => [link.href, link.label]));

export default function ConsultantLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const router = useRouter();
  const [allowed, setAllowed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [accessError, setAccessError] = useState("");
  const [retry, setRetry] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (pathname === "/consultant/login") return;
    let active = true;
    getMe(retry > 0)
      .then((user) => {
        if (!active) return;
        setAllowed(user.role === "consultant");
        if (user.role !== "consultant") router.replace("/consultant/login");
      })
      .catch((cause) => {
        if (!active) return;
        if (isAuthError(cause)) {
          router.replace("/consultant/login");
          return;
        }
        setAccessError(cause instanceof Error ? cause.message : "Could not verify consultant access.");
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [pathname, router, retry]);

  if (pathname === "/consultant/login") return children;
  if (accessError)
    return (
      <div className="admin-loading">
        <div>
          <Briefcase size={20} />
          <p>{accessError}</p>
          <button
            className="primary-button"
            onClick={() => {
              setAccessError("");
              setChecking(true);
              setRetry((value) => value + 1);
            }}
          >
            Try again
          </button>
        </div>
      </div>
    );
  if (checking || !allowed)
    return (
      <div className="admin-loading">
        <Briefcase size={20} /> Checking consultant access...
      </div>
    );

  async function handleSignOut() {
    await signOut("/consultant/login");
  }

  const crumbs = pathname.slice("/consultant".length).split("/").filter(Boolean);

  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar ${mobileOpen ? "is-open" : ""}`}>
        <div className="admin-brand-row">
          <BrandLogo href="/consultant/dashboard" size="sm" tone="plate" className="admin-brand-logo" ariaLabel={`${BRAND_NAME} consultant`} />
          <small>CONSULTANT</small>
        </div>
        <p className="admin-nav-label">WORKSPACE</p>
        <nav>
          {consultantLinks.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={pathname === href ? "active" : ""}
              onClick={() => setMobileOpen(false)}
            >
              <Icon size={17} />
              {label}
            </Link>
          ))}
        </nav>
        <button className="admin-signout" onClick={handleSignOut}>
          <LogOut size={16} /> Sign out
        </button>
      </aside>
      {mobileOpen && (
        <button
          className="admin-scrim admin-scrim-solid"
          aria-label="Close consultant navigation"
          onClick={() => setMobileOpen(false)}
        >
          <X size={1} />
        </button>
      )}
      <div className="admin-main">
        <header className="admin-topbar">
          <button
            className="admin-mobile-menu"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle consultant menu"
          >
            <Menu size={18} />
          </button>
          <nav className="admin-breadcrumbs" aria-label="Breadcrumb">
            <span>Consultant</span>
            {crumbs.map((crumb) => (
              <span key={crumb}>
                <span className="admin-breadcrumb-sep">/</span>
                <strong>{labels[`/consultant/${crumbs.join("/")}`] ?? crumb.replaceAll("-", " ")}</strong>
              </span>
            ))}
          </nav>
          <span className="admin-role-chip">Consultant</span>
        </header>
        <main className="admin-content">{children}</main>
      </div>
    </div>
  );
}
