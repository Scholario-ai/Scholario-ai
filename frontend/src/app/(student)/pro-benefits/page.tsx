"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock3, Sparkles, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";

type Benefit = { name: string; available: boolean; description: string; access: string };
type ProBenefits = { plan: string; is_pro: boolean; plan_expires_at: string | null; features: Benefit[] };

export default function ProBenefitsPage() {
  const [data, setData] = useState<ProBenefits | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch<ProBenefits>("/api/billing/pro-benefits")
      .then(setData)
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load Pro benefits."));
  }, []);

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">YOUR PLAN</p>
          <h1>My Pro benefits.</h1>
          <p className="page-subtitle">See what your current Scholarrio plan includes and where to use it.</p>
        </div>
        <Link href="/billing" className="outline-button">Plan & billing</Link>
      </section>

      {error && <p className="form-error" role="alert">{error}</p>}

      <section className="billing-history">
        <p className="eyebrow">ACCOUNT STATUS</p>
        <h2><Sparkles size={18} /> {data?.is_pro ? "Pro active" : "Free plan"}</h2>
        <div className="billing-history-list">
          <div className="billing-history-row">
            <div><strong>Current plan</strong><span>{data?.plan ?? "..."}</span></div>
            <div>
              <span className="billing-status" data-status={data?.is_pro ? "succeeded" : "pending"}>
                {data?.is_pro ? "Active" : "Free"}
              </span>
              <span>
                {data?.plan_expires_at
                  ? `Expires ${new Date(data.plan_expires_at).toLocaleDateString()}`
                  : data?.is_pro
                    ? "No expiry date"
                    : "Upgrade when ready"}
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="billing-grid">
        {(data?.features ?? []).map((feature) => (
          <article className="billing-plan" key={feature.name}>
            <p className="eyebrow">{feature.available ? "AVAILABLE" : "PRO FEATURE"}</p>
            <h2>{feature.name}</h2>
            <p className="page-subtitle" style={{ marginTop: 8 }}>{feature.description}</p>
            <p style={{ marginTop: 12, fontSize: 13, opacity: 0.85 }}><strong>How to access:</strong> {feature.access}</p>
            <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              {feature.available ? <CheckCircle2 size={16} /> : data?.is_pro ? <Clock3 size={16} /> : <XCircle size={16} />}
              <span>{feature.available ? "Available on your account" : "Activate Pro to unlock"}</span>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
