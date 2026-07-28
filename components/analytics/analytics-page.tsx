"use client";

import Link from "next/link";
import { useMemo } from "react";

import { getDemoNow } from "../../lib/demo-clock";
import { useDemoState } from "../../lib/demo-state";
import { getAnalyticsData } from "../../lib/overview-selectors";

type MetricTone = "neutral" | "accent" | "warning" | "danger";

export function AnalyticsPage() {
  const { state } = useDemoState();
  const now = useMemo(() => getDemoNow(), []);
  const analytics = useMemo(
    () => getAnalyticsData(state.requests, now),
    [now, state.requests],
  );
  const metrics: ReadonlyArray<{
    label: string;
    value: string;
    detail: string;
    tone: MetricTone;
  }> = [
    {
      label: "Запросов за неделю",
      value: String(analytics.requestsThisWeek),
      detail: "за последние 7 дней",
      tone: "accent",
    },
    {
      label: "Среднее время назначения",
      value:
        analytics.averageAssignmentMinutes === null
          ? "—"
          : `${analytics.averageAssignmentMinutes} мин`,
      detail: "до первого менеджера",
      tone: "neutral",
    },
    {
      label: "Без ответственного",
      value: String(analytics.unassigned),
      detail: "активные RFQ",
      tone: "warning",
    },
    {
      label: "Просрочено",
      value: String(analytics.overdue),
      detail: "deadline уже прошёл",
      tone: "danger",
    },
    {
      label: "Без follow-up",
      value: String(analytics.withoutFollowUp),
      detail: "нет следующего шага",
      tone: "warning",
    },
    {
      label: "Средняя полнота данных",
      value: `${analytics.averageCompletenessPercent}%`,
      detail: "по 6 ключевым полям",
      tone: "accent",
    },
  ];

  return (
    <div className="analytics-page">
      <section className="page-heading" aria-labelledby="analytics-title">
        <div>
          <p className="eyebrow">Контроль · Последние 7 дней</p>
          <h1 id="analytics-title">Аналитика</h1>
          <p>Короткий операционный срез текущей демо-сессии.</p>
        </div>
        <span className="data-scope-badge">Синтетические данные</span>
      </section>

      <section className="analytics-metrics" aria-label="Показатели аналитики">
        {metrics.map((metric) => (
          <article
            className={`metric-card metric-${metric.tone}`}
            key={metric.label}
          >
            <span className="metric-label">{metric.label}</span>
            <div>
              <strong>{metric.value}</strong>
              <small>{metric.detail}</small>
            </div>
          </article>
        ))}
      </section>

      <section
        className="overview-panel analytics-completeness"
        aria-labelledby="completeness-title"
      >
        <div className="overview-panel-heading">
          <div>
            <h2 id="completeness-title">Полнота данных по активным RFQ</h2>
            <p>
              Компания, контакт, email, позиции, срок и адрес доставки.
            </p>
          </div>
          <span className="overview-count">
            {analytics.completeness.length}
          </span>
        </div>

        <div className="completeness-list">
          {analytics.completeness.map((entry) => (
            <Link
              href={`/requests/${entry.request.id}`}
              className="completeness-row"
              key={entry.request.id}
            >
              <span className="completeness-company">
                {entry.request.companyName ?? "Компания не определена"}
              </span>
              <span className="completeness-track" aria-hidden="true">
                <span style={{ width: `${entry.percent}%` }} />
              </span>
              <strong>{entry.percent}%</strong>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
