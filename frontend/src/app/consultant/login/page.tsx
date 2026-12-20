"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ApiError, apiFetch, setSessionUser, type SessionUser } from "@/lib/api";
import BrandLogo from "@/components/brand/BrandLogo";
import { BRAND_NAME } from "@/components/brand/brand";

export default function ConsultantLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [needsTotp, setNeedsTotp] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await apiFetch<{ user: SessionUser }>("/api/auth/consultant/login", {
        method: "POST",
        body: JSON.stringify({ email, password, totp_code: totpCode || undefined }),
      });
      setSessionUser(result.user);
      router.replace("/consultant/dashboard");
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "MFA_REQUIRED") {
        setNeedsTotp(true);
        setError("Enter the 6-digit code from your authenticator app.");
      } else {
        setError(cause instanceof Error ? cause.message : "Could not sign in.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="admin-login">
      <div className="admin-login-brand">
        <BrandLogo href="/" size="md" tone="plate" priority ariaLabel={`${BRAND_NAME} home`} />
        <span className="admin-login-role">CONSULTANT</span>
      </div>
      <section>
        <p className="admin-eyebrow">CONSULTANT WORKSPACE</p>
        <h1>Consultant sign in</h1>
        <p>Manage the scholarships you provide and view students who are interested.</p>
        <form onSubmit={submit}>
          <label>
            Email
            <input
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label>
            Password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          {needsTotp && (
            <label>
              Authenticator code
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                value={totpCode}
                onChange={(event) => setTotpCode(event.target.value)}
                placeholder="123456"
              />
            </label>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="primary-button" disabled={busy}>
            {busy ? "Signing in..." : "Sign in"}
            <ArrowRight size={15} />
          </button>
        </form>
      </section>
    </main>
  );
}
