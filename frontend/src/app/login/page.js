'use client';

import { SignIn, SignUp, useAuth, useSignIn, useUser } from "@clerk/nextjs";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useRef, Suspense } from "react";
import { loginAction, AFTER_SIGN_UP_URL, AFTER_SIGN_IN_URL, SIGN_UP_URL, SIGN_IN_URL } from "@/lib/authFlow";
import { onboardUser, getMe, giveConsent } from "@/lib/api";
import { rememberSignupConsent, takeSignupConsent } from "@/lib/privacy";
import { hasPendingTicket, hasPinReset, takePendingTicket } from "@/lib/accountSwitch";
import { useT, setLanguage } from "@/i18n";
import LanguageSwitch from "@/i18n/LanguageSwitch";
import Buddy, { MOOD } from "@/components/buddy/Buddy";
import Icon from "@/components/Icon";
// A full load, so the app starts with the account that just signed in.
const openApp = () => window.location.replace('/');

function LoginContent({ defaultMode = "login" }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlMode = searchParams?.get("mode") || defaultMode;

  const justSignedUp = searchParams?.get("done") === "1";
  const { isSignedIn, isLoaded, getToken, signOut } = useAuth();
  const { user } = useUser();
  const t = useT();
  const [agreed, setAgreed] = useState(false);
  const deleted = searchParams?.get("deleted") === "1";
  const [authMode, setAuthMode] = useState(urlMode === "signup" ? "signup" : "login");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const syncedRef = useRef(false);
  const { signIn } = useSignIn();
  const action = loginAction({ isSignedIn, mode: authMode, justSignedUp });
  const [signingOut, setSigningOut] = useState(false);
  // After "Forgot PIN?" on the child's Lock screen: say what comes next.
  const [pinReset, setPinReset] = useState(false);
  useEffect(() => { setPinReset(hasPinReset(window.sessionStorage)); }, []);

  // Keep the tab in step with the URL (Clerk's "Sign in"/"Sign up" links change it).
  useEffect(() => {
    setAuthMode(urlMode === "signup" ? "signup" : "login");
  }, [urlMode]);
  const ticketTriedRef = useRef(false);
  // An account switch (the child's Lock screen → the caregiver's PIN): from the moment the page knows
  // about the ticket until the app opens, only a short "Switching account…" screen shows, never the
  // sign-in page or Clerk's form. Read once Clerk has loaded (client only, so no hydration mismatch);
  // the effect below takes the ticket and sets `switching` in one step.
  const [switching, setSwitching] = useState(false);
  const pendingSwitch = switching || (isLoaded && !isSignedIn && typeof window !== "undefined"
    && hasPendingTicket(window.sessionStorage));

  // Account switch on a shared device: the previous account stored a
  // single-use ticket from the backend and signed out. Sign in with it.
  useEffect(() => {
    if (!isLoaded || isSignedIn || !signIn || ticketTriedRef.current) return;
    ticketTriedRef.current = true;
    const pending = takePendingTicket(window.sessionStorage);
    if (!pending) return;
    setSwitching(true);
    const failed = (...why) => {
      console.error("Account switch failed:", ...why);
      setSwitching(false); // the normal sign-in page, with the reason
      setStatus("");
      setError(t("login.switchFailed"));
    };
    (async () => {
      setStatus(t("login.switching"));
      const { error: ticketError } = await signIn.ticket({ ticket: pending.ticket });
      if (ticketError) return failed(ticketError.message || ticketError.code);
      if (signIn.status !== "complete") return failed("sign-in status", signIn.status);
      const { error: finalizeError } = await signIn.finalize();
      if (finalizeError) return failed(finalizeError.message);
      // Signed in: the sync below opens the app; this screen stays until then.
      return undefined;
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
        // The privacy box ticked on the sign-up form: saved now that the account exists.
        const agreedVersion = takeSignupConsent(sessionStorage);
        if (agreedVersion && me?.consent?.needed) {
          try { await giveConsent(getToken, agreedVersion); } catch (e) { console.warn("Could not save the consent:", e.message); }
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
      <main className="status-page">
        <p className="status-text" role="status">{t("login.loading")}</p>
      </main>
    );
  }
  if (pendingSwitch && !error) { // any failure shows the normal page with the reason
    return (
      <main className="status-page" data-switching="true">
        <Buddy mood={MOOD.wave} size={110} still />
        <p className="status-text" role="status">{status || t("login.switching")}</p>
      </main>
    );
  }

  return (
    <main className="auth-page">

      <div className="auth-shell">
        {/* LEFT COLUMN: BRANDING (Sticky on desktop, never scrolls off) */}
        <div className="auth-brand">
          <div className="brand-header">
            <Buddy mood={MOOD.wave} size={120} />

            <h1 className="brand-title">{t("app.name")}</h1>
            <p className="brand-subtitle">
              {t("login.subtitle")}
            </p>
          </div>

          <div className="brand-features">
            <div className="feature-card">
              <span className="tile tile--44" style={{ background: "var(--soft-green)" }}><Icon name="focus" size={24} /></span>
              <div>
                <div className="feature-head">{t("login.feature1.head")}</div>
                <div className="feature-desc">{t("login.feature1.desc")}</div>
              </div>
            </div>
            <div className="feature-card">
              <span className="tile tile--44" style={{ background: "var(--ice)" }}><Icon name="stuck" size={24} /></span>
              <div>
                <div className="feature-head">{t("login.feature2.head")}</div>
                <div className="feature-desc">{t("login.feature2.desc")}</div>
              </div>
            </div>
            <div className="feature-card">
              <span className="tile tile--44" style={{ background: "var(--gold)" }}><Icon name="star" size={24} /></span>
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
          <LanguageSwitch className="auth-lang" />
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
          {deleted && !status && <div className="auth-status" role="status">{t("login.deleted")}</div>}
          {pinReset && !status && <div className="auth-status" role="status">{t("login.pinResetHint")}</div>}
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
              <>
                <label className="consent-check consent-check--signup">
                  <input type="checkbox" checked={agreed} onChange={(e) => { setAgreed(e.target.checked); rememberSignupConsent(sessionStorage, e.target.checked); }} />
                  <span>
                    {t("consent.check")}{" "}
                    <a className="g-link" href="/privacy" target="_blank" rel="noopener">{t("consent.read")}</a>
                  </span>
                </label>
                {agreed ? (
                  <SignUp
                    routing="hash"
                    signInUrl={SIGN_IN_URL}
                    forceRedirectUrl={AFTER_SIGN_UP_URL}
                  />
                ) : <p className="auth-status" id="signup-needs-consent">{t("consent.signupHint")}</p>}
              </>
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
  return <main className="status-page"><p className="status-text" role="status">{t("common.loading")}</p></main>;
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <LoginContent defaultMode="login" />
    </Suspense>
  );
}
