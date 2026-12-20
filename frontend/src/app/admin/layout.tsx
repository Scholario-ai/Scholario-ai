"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Bell,
  Briefcase,
  CreditCard,
  Database,
  FileText,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { getMe, isAuthError, signOut } from "@/lib/api";
import BrandLogo from "@/components/brand/BrandLogo";
import { BRAND_NAME } from "@/components/brand/brand";

const adminLinks = [
  { href: "/admin/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/consultants", label: "Consultants", icon: Briefcase },
  { href: "/admin/scholarships", label: "Scholarships", icon: FileSpreadsheet },
  { href: "/admin/data-quality", label: "Data quality", icon: Database },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/warnings", label: "Warnings", icon: AlertTriangle },
  { href: "/admin/templates", label: "Templates", icon: FileText },
  { href: "/admin/announcements", label: "Announcements", icon: Bell },
  { href: "/admin/payments", label: "Payments", icon: CreditCard },
  { href: "/admin/audit", label: "Audit log", icon: ScrollText },
  { href: "/admin/ai", label: "AI activity", icon: Activity },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

const labels = Object.fromEntries(adminLinks.map((link) => [link.href, link.label]));

export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const router = useRouter();
  const [allowed, setAllowed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [accessError, setAccessError] = useState("");
  const [retry, setRetry] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => {
    if (pathname === "/admin/login") {
      return;
    }
    let active = true;
    getMe(retry > 0)
      .then((user) => {
        if (!active) return;
        setAllowed(user.role === "super_admin");
        if (user.role !== "super_admin") router.replace("/admin/login");
      })
      .catch((cause) => {
        if (!active) return;
        if (isAuthError(cause)) {
          router.replace("/admin/login");
          return;
        }
        setAccessError(cause instanceof Error ? cause.message : "Could not verify administrator access.");
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [pathname, router, retry]);
  if (pathname === "/admin/login") return children;
  if (accessError)
    return (
      <div className="admin-loading">
        <div>
          <ShieldCheck size={20} />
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
        <ShieldCheck size={20} /> Checking administrator access...
      </div>
    );

  async function handleSignOut() {
    await signOut("/admin/login");
  }

  const crumbs = pathname.slice("/admin".length).split("/").filter(Boolean);

  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar ${mobileOpen ? "is-open" : ""}`}>
        <div className="admin-brand-row">
          <BrandLogo href="/admin/dashboard" size="sm" tone="plate" className="admin-brand-logo" ariaLabel={`${BRAND_NAME} admin`} />
          <small>ADMIN</small>
        </div>
        <p className="admin-nav-label">OPERATIONS</p>
        <nav>
          {adminLinks.map(({ href, label, icon: Icon }) => (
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
          aria-label="Close admin navigation"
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
            aria-label="Toggle admin menu"
          >
            <Menu size={18} />
          </button>
          <nav className="admin-breadcrumbs" aria-label="Breadcrumb">
            <span>Administration</span>
            {crumbs.map((crumb) => (
              <span key={crumb}>
                <span className="admin-breadcrumb-sep">/</span>
                <strong>
                  {labels[`/admin/${crumbs.join("/")}`] ??
                    crumb.replaceAll("-", " ")}
                </strong>
              </span>
            ))}
          </nav>
          <span className="admin-role-chip">Super admin</span>
        </header>
        <main className="admin-content">{children}</main>
      </div>
    </div>
  );
}
