"use client";
import '@/legacy/legacy.css'; // TEMPORARY (Phase 3): removed with this page

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import {
  listChildren,
  exportChild,
  getProgress,
  getProgressSummary,
  getChildFeedback,
  listTasks,
} from "@/lib/api";
import { useT } from "@/i18n";

function asList(data) {
  return Array.isArray(data) ? data : data?.items || data?.children || [];
}

/** Most common answer for a feedback field: {code, count}. */
function topAnswer(rows, key) {
  const counts = {};
  rows.forEach((row) => {
    const value = row?.[key];
    if (value) counts[value] = (counts[value] || 0) + 1;
  });
  const [entry] = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (!entry) return null;
  return { code: entry[0], count: entry[1] };
}

function ReportHeader() {
  const t = useT();
  return (
    <header className="report-header">
      <div>
        <h1>{t('progress.title')}</h1>
        <p>{t('progress.subtitle')}</p>
      </div>
      {/* TEMPORARY (Phase 3): a full load, so the old styles stay on the old pages */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a className="btn quiet sm report-back" href="/" aria-label={t('progress.back')}>←</a>
    </header>
  );
}

function InsightCard({ icon, title, primary, secondary, warn = false }) {
  return (
    <div className={`glass-card report-insight${warn ? " warn" : ""}`}>
      <div className="report-insight-head">
        <span className="report-insight-icon" aria-hidden="true">{icon}</span>
        <h3>{title}</h3>
      </div>
      <p className="report-insight-primary">{primary}</p>
      {secondary && <p className="report-insight-secondary">{secondary}</p>}
    </div>
  );
}

export default function ProgressPage() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const t = useT();

  const [children, setChildren] = useState([]);
  const [selectedChildId, setSelectedChildId] = useState(null);
  const [exportData, setExportData] = useState(null);
  const [progress, setProgress] = useState(null);
  const [summary, setSummary] = useState(null);
  const [feedback, setFeedback] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      setLoading(false);
      return;
    }
    setLoading(true);

    try {
      // /children, /export and /feedback are caregiver-only. A child account
      // can still read /progress, /progress/summary and /tasks, so a 403 on
      // those caregiver calls must never abort the whole report.
      const childList = await listChildren(getToken).then(asList).catch(() => []);
      setChildren(childList);

      const childId = selectedChildId || childList[0]?.id || null;
      if (childId && childId !== selectedChildId) setSelectedChildId(childId);

      const [exportRes, progressRes, summaryRes, feedbackRes, tasksRes] =
        await Promise.allSettled([
          childId ? exportChild(getToken, childId) : Promise.resolve(null),
          getProgress(getToken, childId || null),
          getProgressSummary(getToken, childId || null),
          childId ? getChildFeedback(getToken, childId) : Promise.resolve([]),
          listTasks(getToken, childId || null),
        ]);

      setExportData(exportRes.status === "fulfilled" ? exportRes.value : null);
      setProgress(progressRes.status === "fulfilled" ? progressRes.value : null);
      setSummary(summaryRes.status === "fulfilled" ? summaryRes.value : null);
      setFeedback(feedbackRes.status === "fulfilled" ? asList(feedbackRes.value) : []);
      setTasks(tasksRes.status === "fulfilled" ? asList(tasksRes.value) : []);
    } catch (e) {
      // Keep the report layout visible even when the API is unavailable.
      console.warn("Could not load full report:", e.message);
    } finally {
      setLoading(false);
    }
  }, [isLoaded, isSignedIn, getToken, selectedChildId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  if (!isLoaded || loading) {
    return <main className="report-main"><div className="report-page">{t('progress.loading')}</div></main>;
  }

  // A caregiver who hasn't added a child yet: an empty report, not an error.
  if (summary?.has_child === false && children.length === 0) {
    return (
      <main className="report-main">
        <div className="report-page">
          <ReportHeader />
          <section className="report-insight" style={{ textAlign: "center" }}>
            <h2 className="report-section-title">{t("progress.empty.title")}</h2>
            <p className="report-insight-secondary" style={{ margin: "12px 0 20px" }}>{t("progress.empty.body")}</p>
            <Link className="btn" href="/?screen=child&add=1">{t("progress.empty.action")}</Link>
          </section>
        </div>
      </main>
    );
  }

  const total = exportData?.total_tasks ?? summary?.tasks_total ?? 0;
  const completed = exportData?.completed_tasks ?? summary?.tasks_completed ?? 0;
  const pending = Math.max(0, total - completed);
  const completionPct = summary ? Math.round((summary.completion_rate || 0) * 100) : null;
  const avgMinutes = progress?.average_completion_minutes
    ? Math.round(progress.average_completion_minutes)
    : null;
  const answer = (field, top) => top
    ? t("progress.answerCount", { label: t(`feedback.${field}.${top.code}`), n: top.count })
    : null;
  const topHelped = topAnswer(feedback, "helped_by");
  const topHardest = topAnswer(feedback, "hardest_part");
  const topFocus = topAnswer(feedback, "focus_level");

  return (
    <main className="report-main">
      <div className="report-page">
        <ReportHeader />

        {children.length > 1 && (
          <div className="report-children">
            {children.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedChildId(c.id)}
                className={`report-chip${c.id === selectedChildId ? " active" : ""}`}
              >
                {c.name || t("progress.childFallback", { id: c.id })}
              </button>
            ))}
          </div>
        )}

        <div className="stats report-stats">
          <div className="stat report-stat">
            <div className="v tnum">{total}</div>
            <div className="k">{t('progress.stat.total')}</div>
          </div>
          <div className="stat report-stat">
            <div className="v tnum">{completed}</div>
            <div className="k">{t('progress.stat.completed')}</div>
          </div>
          <div className="stat report-stat">
            <div className="v tnum">{summary?.current_streak ?? 0}</div>
            <div className="k">{t('progress.stat.streak')}</div>
          </div>
          <div className="stat report-stat">
            <div className="v tnum">{summary?.steps_completed ?? 0}</div>
            <div className="k">{t('progress.stat.steps')}</div>
          </div>
        </div>

        <h2 className="report-section-title">{t('progress.insights')}</h2>

        <div className="report-insights">
          <InsightCard
            icon="🎯"
            title={t("progress.completion.title")}
            primary={completionPct === null ? t("progress.noData") : `${completionPct}%`}
            secondary={completionPct === null ? undefined : t("progress.completion.secondary", { completed, total })}
          />
          <InsightCard
            icon="⏳"
            title={t("progress.todo.title")}
            primary={t("progress.todo.primary", { n: pending })}
            secondary={t("progress.todo.secondary", { n: tasks.length })}
            warn={pending > 0}
          />
          <InsightCard
            icon="🧩"
            title={t("progress.steps.title")}
            primary={t("progress.steps.primary", { n: summary?.steps_completed ?? 0 })}
            secondary={avgMinutes ? t("progress.steps.secondary", { n: avgMinutes }) : undefined}
          />
          <InsightCard
            icon="🤝"
            title={t("progress.helped.title")}
            primary={answer("helped_by", topHelped) || t("progress.helped.none")}
            secondary={topHelped ? t("progress.helped.from", { n: feedback.length }) : t("progress.helped.hint")}
          />
          <InsightCard
            icon="🧗"
            title={t("progress.hardest.title")}
            primary={answer("hardest_part", topHardest) || t("progress.noData")}
            secondary={topHardest ? t("progress.hardest.secondary") : undefined}
          />
          <InsightCard
            icon="🔍"
            title={t("progress.focus.title")}
            primary={answer("focus_level", topFocus) || t("progress.noData")}
          />
        </div>
      </div>
    </main>
  );
}
