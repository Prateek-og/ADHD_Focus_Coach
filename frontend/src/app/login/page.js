'use client';

import { SignIn, SignUp, useAuth, useSignIn, useUser } from "@clerk/nextjs";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useRef, Suspense } from "react";
import { loginAction, AFTER_SIGN_UP_URL, AFTER_SIGN_IN_URL, SIGN_UP_URL, SIGN_IN_URL } from "@/lib/authFlow";
import { onboardUser, getMe } from "@/lib/api";
import { takePendingTicket } from "@/lib/accountSwitch";
import { useT, setLanguage } from "@/i18n";
import LanguageSwitch from "@/i18n/LanguageSwitch";
// TEMPORARY (Phase 3): the sign-in page keeps its old look until it is rebuilt,
// and opens the app with a full load (openApp) so these styles stay here.
import '@/legacy/legacy.css';
const openApp = () => window.location.replace('/');

function LoginContent({ defaultMode = "login" }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlMode = searchParams?.get("mode") || defaultMode;

  const justSignedUp = searchParams?.get("done") === "1";
  const { isSignedIn, isLoaded, getToken, signOut } = useAuth();
  const { user } = useUser();
  const t = useT();
  const [authMode, setAuthMode] = useState(urlMode === "signup" ? "signup" : "login");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const syncedRef = useRef(false);
  const { signIn } = useSignIn();
  const action = loginAction({ isSignedIn, mode: authMode, justSignedUp });
  const [signingOut, setSigningOut] = useState(false);

  // Keep the tab in step with the URL (Clerk's "Sign in"/"Sign up" links change it).
  useEffect(() => {
    setAuthMode(urlMode === "signup" ? "signup" : "login");
  }, [urlMode]);
  const ticketTriedRef = useRef(false);

  // Account switch on a shared device: the previous account stored a
  // single-use ticket from the backend and signed out. Sign in with it.
  useEffect(() => {
    if (!isLoaded || isSignedIn || !signIn || ticketTriedRef.current) return;
    ticketTriedRef.current = true;
    const pending = takePendingTicket(window.sessionStorage);
    if (!pending) return;
    (async () => {
      setStatus(t("login.switching"));
      const { error: ticketError } = await signIn.ticket({ ticket: pending.ticket });
      if (ticketError) {
        console.error("Account switch failed:", ticketError.message || ticketError.code);
        setStatus("");
        setError(t("login.switchFailed"));
        return;
      }
      if (signIn.status === "complete") {
        const { error: finalizeError } = await signIn.finalize();
        if (finalizeError) {
          console.error("Account switch failed:", finalizeError.message);
          setStatus("");
          setError(t("login.switchFailed"));
        }
      } else {
        console.error("Account switch failed, sign-in status:", signIn.status);
        setStatus("");
        setError(t("login.switchFailed"));
      }
    })();
  }, [isLoaded, isSignedIn, signIn, t]);

  // After Clerk sign-in completes, onboard and redirect
  useEffect(() => {
    if (!isLoaded || action !== "sync" || syncedRef.current) return;

    async function syncWithBackend() {
      syncedRef.current = true;
      setSyncing(true);
      setError("");
      setStatus(t("login.syncing"));

      try {
        // Existing accounts (including child accounts created by a caregiver)
        // already have a role; only brand-new Clerk users need onboarding, and
        // public sign-up is for caregivers only (children get their login from
        // a caregiver, see docs/caregiver-lock-options.md).
        const role = "CAREGIVER";
        let me = null;
        try {
          me = await getMe(getToken);
        } catch (e) {
          if (!/HTTP 403/.test(e.message)) throw e;
        }
        if (!me) {
          await onboardUser(getToken, role);
          me = await getMe(getToken);
        }
        const userRole = String(me?.role || "")
          .split(".")
          .pop()
          .toUpperCase();

        const sessionData = {
          email: user?.primaryEmailAddress?.emailAddress || "",
          name: user?.firstName || user?.username || "",
          role: userRole === "CAREGIVER" ? "caregiver" : "child",
          userId: me?.id,
          clerkUserId: me?.clerk_user_id,
        };
        localStorage.setItem("focus-buddy-session", JSON.stringify(sessionData));
        // A child account always uses the language its caregiver chose.
        if (me?.child?.language) setLanguage(me.child.language);

        // The Family Profile form is a one-time step shown only right after a
        // new caregiver account is created. Store a per-user flag so existing
        // accounts never see it again.
        const isNewCaregiver = justSignedUp && String(me?.role || "").toUpperCase().includes("CAREGIVER");
        if (isNewCaregiver && user?.id) {
          localStorage.setItem(
            `focus-buddy-needs-onboarding:${user.id}`,
            JSON.stringify({ at: Date.now() })
          );
        }

        setStatus(t("login.welcome"));
        openApp();
      } catch (e) {
        syncedRef.current = false;
        console.error("Sign-in sync with the backend failed:", e.message);
        setError(t("login.syncFailed"));
        setStatus("");
      } finally {
        setSyncing(false);
      }
    }

    syncWithBackend();
  }, [isLoaded, action, getToken, user, justSignedUp, router, t]);

  // If already signed in and synced, redirect
  useEffect(() => {
    if (isLoaded && action === "sync" && !syncing) {
      try {
        const sess = JSON.parse(localStorage.getItem("focus-buddy-session"));
        if (sess?.userId) {
          openApp();
        }
      } catch {}
    }
  }, [isLoaded, action, syncing, router]);

  if (!isLoaded) {
    return (
      <main style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
        <p style={{ fontWeight: 700, color: "#64748b" }}>{t("login.loading")}</p>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <style jsx>{`
        .auth-page {
          /* The page body never scrolls, so this does (sign-up is a tall form).
             .auth-shell's auto margins centre it when it fits. */
          height: 100dvh;
          /* At least 4.5:1 on the tinted background. */
          --login-muted: light-dark(#526077, #94a3b8);
          width: 100%;
          display: flex;
          padding: 32px 20px;
          background: var(--bg-gradient, #0f172a);
          overflow-y: auto;
          box-sizing: border-box;
        }

        .auth-shell {
          display: flex;
          flex-direction: row;
          align-items: flex-start;
          justify-content: center;
          gap: 64px;
          width: 100%;
          max-width: 1060px;
          margin: auto;
        }

        .auth-brand {
          flex: 1;
          max-width: 440px;
          position: sticky;
          top: 32px;
          display: flex;
          flex-direction: column;
        }

        .brand-header {
          margin-bottom: 24px;
        }

        .brand-title {
          font-size: 2.75rem;
          font-family: var(--f-head, system-ui);
          font-weight: 800;
          margin: 12px 0 6px;
          /* Devanagari vowel signs rise above the line; the gradient only paints
             inside the box, so a tight line height cuts them off. */
          line-height: 1.5;
          padding-top: 0.1em;
          background: linear-gradient(135deg, #6366f1, #f59e0b);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }

        .brand-subtitle {
          color: var(--login-muted);
          font-size: 1.1rem;
          font-weight: 600;
          margin: 0;
          line-height: 1.5;
        }

        .brand-features {
          display: flex;
          flex-direction: column;
          gap: 14px;
          margin-top: 12px;
        }

        .feature-card {
          display: flex;
          align-items: flex-start;
          gap: 14px;
          padding: 14px 18px;
          border-radius: 16px;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.08);
          backdrop-filter: blur(8px);
        }

        .feature-icon {
          font-size: 1.5rem;
          line-height: 1;
        }

        .feature-head {
          font-weight: 700;
          font-size: 0.95rem;
          color: var(--text-main);
          margin-bottom: 2px;
        }

        .feature-desc {
          font-size: 0.85rem;
          color: var(--login-muted);
          line-height: 1.4;
        }

        .auth-panel {
          flex: 1;
          max-width: 440px;
          width: 100%;
          display: flex;
          flex-direction: column;
          align-items: center;
        }

        .auth-toggle-bar {
          display: flex;
          gap: 8px;
          background: rgba(255, 255, 255, 0.05);
          padding: 5px;
          border-radius: 16px;
          border: 1px solid rgba(255, 255, 255, 0.1);
          margin-bottom: 16px;
          width: 100%;
        }

        .toggle-tab {
          flex: 1;
          padding: 10px 16px;
          border-radius: 12px;
          border: none;
          background: transparent;
          color: var(--login-muted);
          font-weight: 700;
          font-size: 0.95rem;
          cursor: pointer;
          transition: all 0.2s ease;
        }

        .toggle-tab.active {
          background: #6366f1;
          color: white;
          box-shadow: 0 4px 12px rgba(99, 102, 241, 0.35);
        }

        .role-selector {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 16px;
          width: 100%;
          padding: 8px 12px;
          border-radius: 12px;
          background: rgba(99, 102, 241, 0.08);
          border: 1px solid rgba(99, 102, 241, 0.2);
        }

        .role-label {
          font-size: 0.85rem;
          font-weight: 700;
          color: #a5b4fc;
        }

        .role-tab {
          flex: 1;
          padding: 6px 12px;
          border-radius: 8px;
          border: 1px solid transparent;
          background: transparent;
          color: var(--login-muted);
          font-weight: 700;
          font-size: 0.85rem;
          cursor: pointer;
        }

        .role-tab.active {
          background: #6366f1;
          color: white;
        }

        .auth-status {
          background: #eef2ff;
          color: #3730a3;
          padding: 10px 16px;
          border-radius: 12px;
          margin-bottom: 12px;
          font-weight: 700;
          width: 100%;
          text-align: center;
          box-sizing: border-box;
        }

        .auth-error {
          background: #fff1f2;
          color: #9f1239;
          padding: 10px 16px;
          border-radius: 12px;
          margin-bottom: 12px;
          font-weight: 700;
          width: 100%;
          text-align: center;
          box-sizing: border-box;
        }

        .clerk-container {
          width: 100%;
        }

        .auth-footer-note {
          font-size: 0.8rem;
          color: var(--login-muted);
          margin-top: 16px;
          font-weight: 600;
          text-align: center;
        }

        @media (max-width: 880px) {
          .auth-page {
            padding: 24px 16px;
          }
          .auth-shell {
            flex-direction: column;
            align-items: center;
            gap: 24px;
          }
          .auth-brand {
            position: static;
            max-width: 440px;
            text-align: center;
            align-items: center;
          }
          .brand-title {
            font-size: 2.2rem;
          }
          .brand-features {
            display: none;
          }
        }
      `}</style>

      <div className="auth-shell">
        {/* LEFT COLUMN: BRANDING (Sticky on desktop, never scrolls off) */}
        <div className="auth-brand">
          <div className="brand-header">
            {/* Buddy SVG */}
            <svg viewBox="0 0 120 120" width="100" height="100" aria-label={t("login.buddyAlt")}>
              <ellipse cx="60" cy="112" rx="35" ry="6" fill="currentColor" opacity="0.1" />
              <g>
                <path d="M30 45C15 25 5 50 15 75Q25 65 35 60Z" fill="#f59e0b" />
                <path d="M90 45C105 25 115 50 105 75Q95 65 85 60Z" fill="#f59e0b" />
                <path d="M30 45C30 15 90 15 90 45 100 75 85 95 60 95 35 95 20 75 30 45Z" fill="#FFE4B5" />
                <path d="M25 45C25 35 50 35 50 50 50 65 30 65 25 45Z" fill="#f59e0b" />
                <circle cx="38" cy="48" r="5" fill="#451A03" />
                <circle cx="82" cy="48" r="5" fill="#451A03" />
                <circle cx="36.5" cy="46" r="1.5" fill="#fff" />
                <circle cx="80.5" cy="46" r="1.5" fill="#fff" />
                <ellipse cx="60" cy="72" rx="22" ry="16" fill="#FFF8DC" />
                <path d="M52 65Q60 62 68 65C68 76 52 76 52 65" fill="#451A03" />
                <path d="M50 78C55 86 65 86 70 78" stroke="#451A03" strokeWidth="2.5" strokeLinecap="round" fill="none" />
              </g>
            </svg>

            <h1 className="brand-title">{t("app.name")}</h1>
            <p className="brand-subtitle">
              {t("login.subtitle")}
            </p>
          </div>

          <div className="brand-features">
            <div className="feature-card">
              <span className="feature-icon">🐾</span>
              <div>
                <div className="feature-head">{t("login.feature1.head")}</div>
                <div className="feature-desc">{t("login.feature1.desc")}</div>
              </div>
            </div>
            <div className="feature-card">
              <span className="feature-icon">🐶</span>
              <div>
                <div className="feature-head">{t("login.feature2.head")}</div>
                <div className="feature-desc">{t("login.feature2.desc")}</div>
              </div>
            </div>
            <div className="feature-card">
              <span className="feature-icon">🏆</span>
              <div>
                <div className="feature-head">{t("login.feature3.head")}</div>
                <div className="feature-desc">{t("login.feature3.desc")}</div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: AUTH PANEL */}
        <div className="auth-panel">
          {/* Mode Switcher */}
          <LanguageSwitch style={{ alignSelf: "flex-end", marginBottom: 12 }} />
          <div className="auth-toggle-bar">
            <button
              onClick={() => {
                if (typeof window !== "undefined" && window.location.hash) {
                  window.history.replaceState(null, "", window.location.pathname);
                }
                router.replace(SIGN_IN_URL);
              }}
              className={`toggle-tab ${authMode === "login" ? "active" : ""}`}
            >
              {t("login.tab.login")}
            </button>
            <button
              onClick={() => {
                if (typeof window !== "undefined" && window.location.hash) {
                  window.history.replaceState(null, "", window.location.pathname);
                }
                router.replace(SIGN_UP_URL);
              }}
              className={`toggle-tab ${authMode === "signup" ? "active" : ""}`}
            >
              {t("login.tab.signup")}
            </button>
          </div>

          {authMode === "signup" && action === "form" && (
            <div className="auth-status">
              {t("login.signupNote")}
            </div>
          )}

          {/* Status & Error alerts */}
          {status && <div className="auth-status">{status}</div>}
          {error && <div className="auth-error">{error}</div>}

          {/* Clerk Component */}
          <div className="clerk-container">
            {action === "notice" ? (
              <div className="auth-status" id="signed-in-notice">
                <p>
                  {t("login.signedInAs", { name: user?.username || user?.primaryEmailAddress?.emailAddress || t("login.anotherAccount") })}
                </p>
                <button
                  className="toggle-tab active"
                  id="signout-to-signup"
                  disabled={signingOut}
                  onClick={async () => {
                    setSigningOut(true);
                    try { localStorage.removeItem("focus-buddy-session"); } catch {}
                    await signOut({ redirectUrl: SIGN_UP_URL });
                  }}
                >
                  {signingOut ? t("login.signingOut") : t("login.signOutAndCreate")}
                </button>
                <button className="toggle-tab" onClick={() => openApp()}>{t("login.backToApp")}</button>
              </div>
            ) : action === "form" && authMode === "signup" ? (
              <SignUp
                routing="hash"
                signInUrl={SIGN_IN_URL}
                forceRedirectUrl={AFTER_SIGN_UP_URL}
              />
            ) : action === "form" ? (
              <SignIn
                routing="hash"
                signUpUrl={SIGN_UP_URL}
                forceRedirectUrl={AFTER_SIGN_IN_URL}
              />
            ) : null}
          </div>

          <p className="auth-footer-note">
            {t("login.footer")}
          </p>
        </div>
      </div>
    </main>
  );
}

function LoadingFallback() {
  const t = useT();
  return <div style={{ padding: 40, textAlign: "center" }}>{t("common.loading")}</div>;
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <LoginContent defaultMode="login" />
    </Suspense>
  );
}
