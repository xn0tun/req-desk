"use client";

import Link from "next/link";
import { useMemo } from "react";

import { DEMO_TIME_ZONE, getDemoNow } from "../../lib/demo-clock";
import { useDemoState } from "../../lib/demo-state";
import { formatRussianDateTime } from "../../lib/date-format";
import { getOverdueRequests } from "../../lib/overview-selectors";
import { getRequestSubject } from "../../lib/request-selectors";

function formatOverdueDuration(durationMs: number): string {
  const totalHours = Math.max(0, Math.floor(durationMs / 3_600_000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;

  if (days === 0) {
    return `${totalHours} ч`;
  }

  return hours === 0 ? `${days} д` : `${days} д ${hours} ч`;
}

export function OverduePage() {
  const { state } = useDemoState();
  const now = useMemo(() => getDemoNow(), []);
  const overdueRequests = useMemo(
    () => getOverdueRequests(state.requests, now),
    [now, state.requests],
  );
  const managerById = useMemo(
    () => new Map(state.managers.map((manager) => [manager.id, manager])),
    [state.managers],
  );
  const longestOverdue = overdueRequests[0]?.overdueMs ?? 0;
  const withoutFollowUp = overdueRequests.filter(
    ({ request }) => request.nextFollowUpAt === null,
  ).length;

  return (
    <div className="overdue-page">
      <section className="page-heading" aria-labelledby="overdue-title">
        <div>
          <p className="eyebrow">Контроль · Нарушенный SLA</p>
          <h1 id="overdue-title">Просроченные</h1>
          <p>Запросы, у которых срок первого действия уже прошёл.</p>
        </div>
        <span className="data-scope-badge">Синтетические данные</span>
      </section>

      <section className="overdue-metrics" aria-label="Показатели просрочек">
        <article className="metric-card metric-danger">
          <span className="metric-label">Просрочено</span>
          <div>
            <strong>{overdueRequests.length}</strong>
            <small>активных запросов</small>
          </div>
        </article>
        <article className="metric-card metric-warning">
          <span className="metric-label">Самая долгая просрочка</span>
          <div>
            <strong>
              {overdueRequests.length === 0
                ? "—"
                : formatOverdueDuration(longestOverdue)}
            </strong>
            <small>от deadline</small>
          </div>
        </article>
        <article className="metric-card">
          <span className="metric-label">Без follow-up</span>
          <div>
            <strong>{withoutFollowUp}</strong>
            <small>среди просроченных</small>
          </div>
        </article>
      </section>

      <section className="overdue-panel" aria-labelledby="overdue-table-title">
        <div className="queue-panel-header">
          <div>
            <h2 id="overdue-table-title">Нарушения SLA</h2>
            <p>Сначала показана самая длительная просрочка.</p>
          </div>
        </div>

        {overdueRequests.length === 0 ? (
          <div className="overview-empty">
            <span aria-hidden="true">✓</span>
            <p>Просроченных запросов нет</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="overdue-table">
              <thead>
                <tr>
                  <th>Компания и запрос</th>
                  <th>Deadline</th>
                  <th>Просрочка</th>
                  <th>Ответственный</th>
                  <th>Последний следующий шаг</th>
                  <th aria-label="Действие" />
                </tr>
              </thead>
              <tbody>
                {overdueRequests.map(({ request, overdueMs }) => {
                  const manager =
                    request.managerId === null
                      ? null
                      : managerById.get(request.managerId) ?? null;

                  return (
                    <tr key={request.id}>
                      <td>
                        <span className="overdue-request-main">
                          <strong>
                            {request.companyName ?? "Компания не определена"}
                          </strong>
                          <small>{getRequestSubject(request)}</small>
                        </span>
                      </td>
                      <td>
                        <time dateTime={request.responseDeadline ?? undefined}>
                          {formatRussianDateTime(
                            request.responseDeadline ?? request.receivedAt,
                            {
                              timeZone: DEMO_TIME_ZONE,
                              month: "short",
                            },
                          )}
                        </time>
                      </td>
                      <td>
                        <span className="overdue-duration">
                          {formatOverdueDuration(overdueMs)}
                        </span>
                      </td>
                      <td>
                        {manager === null ? (
                          <span className="unassigned-label">Не назначен</span>
                        ) : (
                          <span className="overdue-manager">
                            <span aria-hidden="true">{manager.initials}</span>
                            <strong>{manager.name}</strong>
                          </span>
                        )}
                      </td>
                      <td>
                        {request.nextFollowUpAt === null ? (
                          <span className="next-step-empty">Не назначен</span>
                        ) : (
                          <span className="overdue-next-step">
                            <strong>{request.nextFollowUpNote}</strong>
                            <time dateTime={request.nextFollowUpAt}>
                              {formatRussianDateTime(request.nextFollowUpAt, {
                                timeZone: DEMO_TIME_ZONE,
                                month: "short",
                              })}
                            </time>
                          </span>
                        )}
                      </td>
                      <td>
                        <Link
                          href={`/requests/${request.id}`}
                          className="table-action-link"
                        >
                          Открыть
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
