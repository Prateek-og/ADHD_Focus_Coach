'use client';
import dynamic from 'next/dynamic';

const LegacyDashboard = dynamic(() => import('@/legacy/LegacyDashboard'), { ssr: false });

/** TEMPORARY (Phase 3): the old screens that are not rebuilt yet (see AppLink). */
export default function ClassicPage() {
  return <LegacyDashboard />;
}
