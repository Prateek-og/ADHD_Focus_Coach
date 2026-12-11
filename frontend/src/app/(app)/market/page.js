'use client';
import AppGate from '@/components/app/AppGate';
import ChildShell from '@/components/app/ChildShell';
import MarketScreen from '@/components/market/MarketScreen';

/** /market: things for the buddy, unlocked with points. */
export default function MarketPage() {
  return (
    <AppGate role="child">
      <ChildShell><MarketScreen /></ChildShell>
    </AppGate>
  );
}
