'use client';
/** The step timer from the design: a white disc whose blue part shrinks. */
import { discDash } from '@/lib/focusSession';

export default function TimerDisc({ left, total, className = '' }) {
  return (
    <svg className={`timer-disc ${className}`} viewBox="0 0 320 320" aria-hidden="true">
      <circle cx="160" cy="160" r="156" fill="#fff" />
      <circle cx="160" cy="160" r="146" fill="none" stroke="#D6E8FA" strokeWidth="4" />
      <circle
        className="timer-pie" cx="160" cy="160" r="70" fill="none" stroke="#4CB2F5" strokeWidth="140"
        strokeDasharray={discDash(left, total)} transform="rotate(-90 160 160)"
      />
      <circle cx="160" cy="160" r="16" fill="#fff" stroke="#4CB2F5" strokeWidth="4" />
    </svg>
  );
}
