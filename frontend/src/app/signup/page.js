'use client';

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/i18n";

export default function SignUpPage() {
  const router = useRouter();
  const t = useT();

  useEffect(() => {
    router.replace("/login?mode=signup");
  }, [router]);

  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", background: "#0f172a" }}>
      <p style={{ color: "#94a3b8", fontWeight: 700 }}>{t('common.redirecting')}</p>
    </div>
  );
}
