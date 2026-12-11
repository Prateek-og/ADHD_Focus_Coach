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
    <main className="status-page">
      <p className="status-text" role="status">{t('common.redirecting')}</p>
    </main>
  );
}
