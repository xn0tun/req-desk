"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { DEMO_TIME_ZONE, getDemoNow } from "../../lib/demo-clock";
import { useDemoState } from "../../lib/demo-state";
import { formatRussianDateTime } from "../../lib/date-format";
import { primaryMockEmail } from "../../lib/fixtures/emails";
import { getGmailFlowCounters } from "../../lib/gmail-selectors";
import { rfqStatusLabels } from "../../lib/labels";
import { mockRfqParser } from "../../lib/mock-parser";
import { getMissingFields, hasNextStep } from "../../lib/request-rules";
import {
  getEffectiveRequestStatus,
  getRequestSubject,
  isRequestUnassigned,
  matchesRequestSearch,
} from "../../lib/request-selectors";
import {
  gmailSyncApiErrorSchema,
  gmailSyncResultSchema,
  manualEmailInputSchema,
  manualRfqImportResultSchema,
  rfqParseApiErrorSchema,
} from "../../lib/schemas";
import { getSla, isRequestOverdue } from "../../lib/sla";
import type {
  Manager,
  MockEmail,
  RFQRequest,
  RFQStatus,
  SlaState,
} from "../../lib/types";
import { StatusBadge } from "../shared/status-badge";

type StatusFilter = RFQStatus | "all";
type ManagerFilter = string | "all" | "unassigned";
type QuickFilter = "all" | "unassigned" | "overdue" | "without_next_step";
type ImportPhase = "idle" | "processing" | "success" | "duplicate" | "error";
type ImportMode = "fixture" | "manual";
type GmailSyncPhase = "idle" | "loading" | "success" | "error";

const STATUS_OPTIONS = Object.keys(rfqStatusLabels) as RFQStatus[];
const MOCK_IMPORT_DELAY_MS = 1_000;

function formatItemCount(count: number): string {
  const lastTwoDigits = count % 100;
  const lastDigit = count % 10;

  if (lastTwoDigits >= 11 && lastTwoDigits <= 14) {
    return `${count} позиций`;
  }
  if (lastDigit === 1) {
    return `${count} позиция`;
  }
  if (lastDigit >= 2 && lastDigit <= 4) {
    return `${count} позиции`;
  }
  return `${count} позиций`;
}

function getManager(
  request: RFQRequest,
  managerById: ReadonlyMap<string, Manager>,
): Manager | null {
  if (request.managerId === null) {
    return null;
  }

  return managerById.get(request.managerId) ?? null;
}

function SlaBadge({ state, label }: Readonly<{ state: SlaState; label: string }>) {
  return <span className={`sla-badge sla-${state}`}>{label}</span>;
}

function ImportDialog({
  onClose,
}: Readonly<{
  onClose: () => void;
}>) {
  const router = useRouter();
  const { state, dispatch } = useDemoState();
  const [mode, setMode] = useState<ImportMode>("fixture");
  const [phase, setPhase] = useState<ImportPhase>("idle");
  const [importedRequestId, setImportedRequestId] = useState<string | null>(
    null,
  );
  const [senderName, setSenderName] = useState("");
  const [senderEmail, setSenderEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const processing = phase === "processing";

  function selectMode(nextMode: ImportMode) {
    if (processing) {
      return;
    }

    setMode(nextMode);
    setPhase("idle");
    setImportedRequestId(null);
    setErrorMessage("");
  }

  async function importFixture() {
    setPhase("processing");
    setErrorMessage("");

    try {
      await new Promise((resolve) =>
        window.setTimeout(resolve, MOCK_IMPORT_DELAY_MS),
      );
      const result = await mockRfqParser.parse(primaryMockEmail);
      const requestAlreadyExists = state.requests.some(
        (request) => request.id === result.request.id,
      );
      dispatch({
        type: "import_request",
        request: result.request,
        email: primaryMockEmail,
      });
      setImportedRequestId(result.request.id);
      setPhase(requestAlreadyExists ? "duplicate" : "success");
    } catch {
      setErrorMessage(
        "Fixture не удалось обработать. Повторите локальный импорт.",
      );
      setPhase("error");
    }
  }

  async function recognizeManualEmail() {
    const input = manualEmailInputSchema.safeParse({
      senderName,
      senderEmail,
      subject,
      body,
    });

    if (!input.success) {
      setErrorMessage(
        "Заполните отправителя, корректный email, тему и текст письма.",
      );
      setPhase("error");
      return;
    }

    setPhase("processing");
    setErrorMessage("");

    try {
      let response: Response;

      try {
        response = await fetch("/api/rfq/parse", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(input.data),
        });
      } catch {
        throw new Error(
          "Не удалось связаться с сервисом распознавания. Повторите попытку.",
        );
      }

      let payload: unknown;

      try {
        payload = await response.json();
      } catch {
        throw new Error(
          "Сервис распознавания вернул нечитаемый ответ. Повторите попытку.",
        );
      }

      if (!response.ok) {
        const apiError = rfqParseApiErrorSchema.safeParse(payload);
        throw new Error(
          apiError.success
            ? apiError.data.error.message
            : "Сервис распознавания вернул ошибку.",
        );
      }

      const imported = manualRfqImportResultSchema.safeParse(payload);

      if (!imported.success) {
        throw new Error(
          "Сервис вернул некорректную карточку. Повторите попытку.",
        );
      }

      dispatch({
        type: "import_request",
        request: imported.data.result.request,
        email: imported.data.email,
      });
      setImportedRequestId(imported.data.result.request.id);
      setPhase("success");
      router.push(`/requests/${imported.data.result.request.id}`);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Не удалось распознать письмо. Повторите попытку.",
      );
      setPhase("error");
    }
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <section
        className="import-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
      >
        <div className="import-dialog-header">
          <div>
            <span className="section-kicker">Импорт RFQ</span>
            <h2 id="import-title">Импортировать новое письмо</h2>
            <p>
              Выберите фиксированный fixture или распознайте вставленный текст.
            </p>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            disabled={processing}
            aria-label="Закрыть импорт"
            autoFocus
          >
            ×
          </button>
        </div>

        <div className="import-mode-switch" aria-label="Режим импорта">
          <button
            type="button"
            className={mode === "fixture" ? "import-mode-active" : ""}
            aria-pressed={mode === "fixture"}
            onClick={() => selectMode("fixture")}
            disabled={processing}
          >
            Демо-письмо
          </button>
          <button
            type="button"
            className={mode === "manual" ? "import-mode-active" : ""}
            aria-pressed={mode === "manual"}
            onClick={() => selectMode("manual")}
            disabled={processing}
          >
            Вставить письмо
          </button>
        </div>

        {mode === "fixture" ? (
          <article className="email-fixture">
            <div className="email-fixture-title">
              <label>
                <input type="radio" checked readOnly />
                ООО «СтройПак» · запрос на упаковочные материалы
              </label>
              <span className="data-scope-badge">Демо-данные</span>
            </div>
            <dl className="email-fixture-meta">
              <div>
                <dt>Отправитель</dt>
                <dd>
                  {primaryMockEmail.fromName} · {primaryMockEmail.fromEmail}
                </dd>
              </div>
              <div>
                <dt>Текст</dt>
                <dd>{primaryMockEmail.body}</dd>
              </div>
              <div>
                <dt>Вложение</dt>
                <dd>{primaryMockEmail.attachments[0]?.name}</dd>
              </div>
            </dl>
          </article>
        ) : (
          <div className="manual-email-form">
            <div className="manual-email-grid">
              <label className="detail-field">
                <span>Отправитель</span>
                <input
                  value={senderName}
                  onChange={(event) => setSenderName(event.target.value)}
                  disabled={processing}
                  autoComplete="name"
                  maxLength={160}
                  required
                />
              </label>
              <label className="detail-field">
                <span>Email отправителя</span>
                <input
                  type="email"
                  value={senderEmail}
                  onChange={(event) => setSenderEmail(event.target.value)}
                  disabled={processing}
                  autoComplete="email"
                  maxLength={320}
                  required
                />
              </label>
              <label className="detail-field manual-email-wide-field">
                <span>Тема</span>
                <input
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  disabled={processing}
                  maxLength={300}
                  required
                />
              </label>
              <label className="detail-field manual-email-wide-field">
                <span>Текст письма</span>
                <textarea
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  disabled={processing}
                  maxLength={20_000}
                  rows={9}
                  required
                />
              </label>
            </div>
            <p className="manual-email-notice">
              Текст передаётся AI-провайдеру только для распознавания и не
              сохраняется после обновления страницы. Не вставляйте секреты и
              лишние персональные данные.
            </p>
          </div>
        )}

        {phase === "processing" ? (
          <p className="import-feedback" role="status">
            {mode === "fixture"
              ? "Разбираем письмо детерминированным mock parser…"
              : "Распознаём письмо и проверяем структуру ответа…"}
          </p>
        ) : null}
        {phase === "success" && mode === "fixture" ? (
          <p className="import-feedback import-feedback-success" role="status">
            Карточка создана. Вторая позиция намеренно распознана как
            «20 упаковок».
          </p>
        ) : null}
        {phase === "duplicate" ? (
          <p className="import-feedback import-feedback-success" role="status">
            Карточка уже есть в очереди. Повторная запись не создана.
          </p>
        ) : null}
        {phase === "error" ? (
          <p className="import-feedback import-feedback-error" role="alert">
            {errorMessage}
          </p>
        ) : null}

        <div className="import-dialog-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={onClose}
            disabled={processing}
          >
            Отмена
          </button>
          {mode === "fixture" &&
          (phase === "success" || phase === "duplicate") &&
          importedRequestId !== null ? (
            <Link
              href={`/requests/${importedRequestId}`}
              className="primary-button"
            >
              Открыть карточку
            </Link>
          ) : (
            <button
              type="button"
              className="primary-button"
              onClick={
                mode === "fixture" ? importFixture : recognizeManualEmail
              }
              disabled={processing}
            >
              {processing
                ? "Обрабатываем…"
                : mode === "fixture"
                  ? "Запустить разбор"
                  : "Распознать запрос"}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

export function RequestQueuePage() {
  const { state, dispatch } = useDemoState();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [managerFilter, setManagerFilter] = useState<ManagerFilter>("all");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("all");
  const [importOpen, setImportOpen] = useState(false);
  const [gmailSyncPhase, setGmailSyncPhase] =
    useState<GmailSyncPhase>("idle");
  const [gmailSyncError, setGmailSyncError] = useState("");
  const [lastGmailCheckAt, setLastGmailCheckAt] = useState<string | null>(null);

  const now = useMemo(() => getDemoNow(), []);
  const managerById = useMemo(
    () => new Map(state.managers.map((manager) => [manager.id, manager])),
    [state.managers],
  );
  const emailByMessageId = useMemo(
    () => new Map(state.emails.map((email) => [email.id, email])),
    [state.emails],
  );
  const gmailCounters = useMemo(() => getGmailFlowCounters(state), [state]);

  const metrics = useMemo(() => {
    const activeRequests = state.requests.filter(
      (request) =>
        request.status !== "completed" && request.status !== "not_rfq",
    );

    return [
      {
        label: "Активные запросы",
        value: activeRequests.length,
        detail: "в рабочей очереди",
        tone: "neutral",
      },
      {
        label: "Требуют проверки",
        value: gmailCounters.requiresReview,
        detail: "сомнительные Gmail-письма",
        tone: "warning",
      },
      {
        label: "Просрочено",
        value: activeRequests.filter((request) =>
          isRequestOverdue(request, now),
        ).length,
        detail: "нужна реакция",
        tone: "danger",
      },
      {
        label: "Без ответственного",
        value: activeRequests.filter(isRequestUnassigned).length,
        detail: "нужно назначить",
        tone: "accent",
      },
    ] as const;
  }, [gmailCounters.requiresReview, now, state.requests]);

  const filteredRequests = useMemo(
    () =>
      state.requests
        .filter((request) => matchesRequestSearch(request, query))
        .filter((request) => {
          if (statusFilter === "all") {
            return true;
          }
          return getEffectiveRequestStatus(request, now) === statusFilter;
        })
        .filter((request) => {
          if (managerFilter === "all") {
            return true;
          }
          if (managerFilter === "unassigned") {
            return isRequestUnassigned(request);
          }
          return request.managerId === managerFilter;
        })
        .filter((request) => {
          if (quickFilter === "unassigned") {
            return isRequestUnassigned(request);
          }
          if (quickFilter === "overdue") {
            return isRequestOverdue(request, now);
          }
          if (quickFilter === "without_next_step") {
            return (
              request.status !== "completed" &&
              request.status !== "not_rfq" &&
              !hasNextStep(request)
            );
          }
          return true;
        })
        .sort((left, right) => {
          const overdueDifference =
            Number(isRequestOverdue(right, now)) -
            Number(isRequestOverdue(left, now));

          if (overdueDifference !== 0) {
            return overdueDifference;
          }

          return (
            new Date(right.receivedAt).getTime() -
            new Date(left.receivedAt).getTime()
          );
        }),
    [
      managerFilter,
      now,
      query,
      quickFilter,
      state.requests,
      statusFilter,
    ],
  );

  const hasActiveFilters =
    query.trim().length > 0 ||
    statusFilter !== "all" ||
    managerFilter !== "all" ||
    quickFilter !== "all";

  function resetFilters() {
    setQuery("");
    setStatusFilter("all");
    setManagerFilter("all");
    setQuickFilter("all");
  }

  async function checkGmail() {
    const attemptedAt = new Date().toISOString();
    setGmailSyncPhase("loading");
    setGmailSyncError("");

    try {
      let response: Response;

      try {
        response = await fetch("/api/gmail/sync", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            knownMessageIds: [
              ...new Set([
                ...state.processedGmailMessageIds,
                ...state.emails
                  .filter((email) => email.source === "gmail")
                  .map((email) => email.id),
              ]),
            ],
          }),
        });
      } catch {
        throw new Error(
          "Не удалось связаться с сервисом Gmail. Повторите попытку.",
        );
      }

      let payload: unknown;

      try {
        payload = await response.json();
      } catch {
        throw new Error(
          "Сервис Gmail вернул нечитаемый ответ. Повторите попытку.",
        );
      }

      if (!response.ok) {
        const apiError = gmailSyncApiErrorSchema.safeParse(payload);
        throw new Error(
          apiError.success
            ? apiError.data.error.message
            : "Не удалось проверить почту. Повторите попытку.",
        );
      }

      const syncResult = gmailSyncResultSchema.safeParse(payload);

      if (!syncResult.success) {
        throw new Error(
          "Сервис Gmail вернул некорректные данные. Повторите попытку.",
        );
      }

      dispatch({ type: "apply_gmail_sync", result: syncResult.data });

      setLastGmailCheckAt(syncResult.data.checkedAt);
      setGmailSyncPhase("success");
    } catch (error) {
      setGmailSyncError(
        error instanceof Error
          ? error.message
          : "Не удалось проверить почту. Повторите попытку.",
      );
      setLastGmailCheckAt(attemptedAt);
      setGmailSyncPhase("error");
    }
  }

  return (
    <div className="queue-page">
      <section className="page-heading" aria-labelledby="queue-title">
        <div>
          <p className="eyebrow">Продажи · Входящие RFQ</p>
          <h1 id="queue-title">Очередь запросов</h1>
          <p>Контроль входящих писем, ответственных и сроков ответа.</p>
        </div>
        <div className="page-heading-actions">
          <span className="data-scope-badge">Демо · память вкладки</span>
          <div className="gmail-sync-control">
            <button
              type="button"
              className="primary-button"
              onClick={checkGmail}
              disabled={gmailSyncPhase === "loading"}
            >
              {gmailSyncPhase === "loading"
                ? "Проверяем входящие…"
                : "Проверить входящие"}
            </button>
            <span>
              {lastGmailCheckAt === null
                ? "Почта ещё не проверялась"
                : `Последняя проверка: ${formatRussianDateTime(
                    lastGmailCheckAt,
                    {
                      timeZone: DEMO_TIME_ZONE,
                      month: "short",
                    },
                  )}`}
            </span>
          </div>
        </div>
      </section>

      {gmailSyncPhase === "success" && gmailCounters.lastSync !== null ? (
        <section className="gmail-sync-result" aria-live="polite">
          <strong>Проверка Gmail завершена</strong>
          <span>Проверено писем: {gmailCounters.lastSync.checked}</span>
          <span>Найдено RFQ: {gmailCounters.lastSync.rfq}</span>
          <span>Пропущено не-RFQ: {gmailCounters.lastSync.notRfq}</span>
          <span>Требуют проверки: {gmailCounters.lastSync.uncertain}</span>
          <span>Дубликаты: {gmailCounters.lastSync.duplicates}</span>
          <span>Ошибки: {gmailCounters.lastSync.errors}</span>
          {gmailCounters.lastSync.errors > 0 ? (
            <small>
              Письма с ошибкой не импортированы и будут доступны для повторной
              проверки; остальные письма обработаны независимо.
            </small>
          ) : null}
        </section>
      ) : null}

      {gmailSyncPhase === "error" ? (
        <p className="gmail-sync-error" role="alert">
          {gmailSyncError}
        </p>
      ) : null}

      {state.gmailReviewCandidates.length > 0 ? (
        <section className="gmail-review-panel" aria-labelledby="gmail-review-title">
          <div>
            <span className="section-kicker">Сомнительные письма</span>
            <h2 id="gmail-review-title">Нужно проверить</h2>
            <p>
              Карточки RFQ не созданы. Импортируйте письмо только после ручной
              проверки намерения клиента.
            </p>
          </div>
          <div className="gmail-review-list">
            {state.gmailReviewCandidates.map((candidate) => (
              <article className="gmail-review-card" key={candidate.messageId}>
                <div>
                  <strong>{candidate.email.subject}</strong>
                  <span>
                    {candidate.email.fromName} · {candidate.email.fromEmail}
                  </span>
                  <p>{candidate.reason}</p>
                </div>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() =>
                    dispatch({
                      type: "import_gmail_review",
                      messageId: candidate.messageId,
                    })
                  }
                >
                  Импортировать как RFQ
                </button>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <details className="demo-tools">
        <summary>Демо и отладка</summary>
        <div>
          <p>
            Вспомогательный fixture и ручная вставка письма не входят в основной
            Gmail-сценарий.
          </p>
          <button
            type="button"
            className="secondary-button"
            onClick={() => setImportOpen(true)}
          >
            Импортировать тестовое письмо
          </button>
        </div>
      </details>

      <section className="metric-grid" aria-label="Ключевые показатели очереди">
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

      <section className="queue-panel" aria-labelledby="requests-table-title">
        <div className="queue-panel-header">
          <div>
            <h2 id="requests-table-title">Все запросы</h2>
            <p aria-live="polite">
              Показано {filteredRequests.length} из {state.requests.length}
            </p>
          </div>
        </div>

        <div className="quick-filter-bar" aria-label="Операционные фильтры">
          {[
            ["all", "Все"],
            ["unassigned", "Без ответственного"],
            ["overdue", "Просрочено"],
            ["without_next_step", "Без следующего шага"],
          ].map(([value, label]) => (
            <button
              type="button"
              className={`quick-filter ${
                quickFilter === value ? "quick-filter-active" : ""
              }`}
              aria-pressed={quickFilter === value}
              onClick={() => setQuickFilter(value as QuickFilter)}
              key={value}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="queue-toolbar" aria-label="Фильтры очереди">
          <label className="search-field">
            <span>Поиск</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Компания, контакт или позиция"
            />
          </label>
          <label className="select-field">
            <span>Статус</span>
            <select
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as StatusFilter)
              }
            >
              <option value="all">Все статусы</option>
              {STATUS_OPTIONS.map((status) => (
                <option value={status} key={status}>
                  {rfqStatusLabels[status]}
                </option>
              ))}
            </select>
          </label>
          <label className="select-field">
            <span>Ответственный</span>
            <select
              value={managerFilter}
              onChange={(event) => setManagerFilter(event.target.value)}
            >
              <option value="all">Все менеджеры</option>
              <option value="unassigned">Не назначен</option>
              {state.managers.map((manager) => (
                <option value={manager.id} key={manager.id}>
                  {manager.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="reset-filters"
            onClick={resetFilters}
            disabled={!hasActiveFilters}
          >
            Сбросить
          </button>
        </div>

        <div
          className="table-scroll"
          tabIndex={0}
          aria-label="Таблица запросов, доступна горизонтальная прокрутка"
        >
          <table className="request-table">
            <thead>
              <tr>
                <th scope="col">Компания</th>
                <th scope="col">Тема</th>
                <th scope="col">Позиции</th>
                <th scope="col">Недостающие данные</th>
                <th scope="col">Статус</th>
                <th scope="col">Ответственный</th>
                <th scope="col">Получено</th>
                <th scope="col">SLA</th>
                <th scope="col">Следующий шаг</th>
              </tr>
            </thead>
            <tbody>
              {filteredRequests.map((request) => {
                const effectiveStatus = getEffectiveRequestStatus(request, now);
                const missingFields = getMissingFields(request);
                const manager = getManager(request, managerById);
                const unassigned = isRequestUnassigned(request);
                const overdue = isRequestOverdue(request, now);
                const sla = getSla(request, now);
                const sourceEmail: MockEmail | null =
                  request.sourceMessageId === null
                    ? null
                    : (emailByMessageId.get(request.sourceMessageId) ?? null);
                const requestSubject =
                  sourceEmail?.source === "gmail"
                    ? sourceEmail.subject
                    : getRequestSubject(request);

                return (
                  <tr
                    key={request.id}
                    className={[
                      overdue ? "request-row-overdue" : "",
                      unassigned ? "request-row-unassigned" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <td>
                      <div className="company-cell">
                        <Link
                          href={`/requests/${request.id}`}
                          className="request-detail-link"
                          title={
                            request.companyName ?? "Компания не определена"
                          }
                        >
                          {request.companyName ?? "Компания не определена"}
                        </Link>
                        {sourceEmail?.source === "gmail" ? (
                          <span className="email-source-badge">Email</span>
                        ) : null}
                        <span
                          title={
                            request.contactName ??
                            request.contactEmail ??
                            "Контакт не определён"
                          }
                        >
                          {request.contactName ??
                            request.contactEmail ??
                            "Контакт не определён"}
                        </span>
                      </div>
                    </td>
                    <td>
                      <span
                        className="subject-cell"
                        title={requestSubject}
                      >
                        {requestSubject}
                      </span>
                    </td>
                    <td>
                      <span className="item-count">
                        {formatItemCount(request.items.length)}
                      </span>
                    </td>
                    <td>
                      {request.status === "not_rfq" ? (
                        <span className="muted-cell">Не требуется</span>
                      ) : missingFields.length === 0 ? (
                        <span className="complete-data">Все данные</span>
                      ) : (
                        <div className="missing-fields">
                          {missingFields.map((field) => (
                            <span key={field.code}>{field.label}</span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>
                      <StatusBadge status={effectiveStatus} />
                    </td>
                    <td>
                      {manager !== null ? (
                        <span className="manager-cell">
                          <span aria-hidden="true">{manager.initials}</span>
                          <strong title={manager.name}>{manager.name}</strong>
                        </span>
                      ) : request.status === "not_rfq" ? (
                        <span className="muted-cell">Не требуется</span>
                      ) : (
                        <span className="unassigned-badge">Не назначен</span>
                      )}
                    </td>
                    <td>
                      <time className="received-at" dateTime={request.receivedAt}>
                        {formatRussianDateTime(request.receivedAt, {
                          timeZone: DEMO_TIME_ZONE,
                          month: "short",
                        })}
                      </time>
                    </td>
                    <td>
                      <SlaBadge state={sla.state} label={sla.label} />
                    </td>
                    <td>
                      {request.status === "not_rfq" ||
                      request.status === "completed" ? (
                        <span className="muted-cell">Не требуется</span>
                      ) : hasNextStep(request) ? (
                        <span className="next-step-cell">
                          <time dateTime={request.nextFollowUpAt ?? undefined}>
                            {formatRussianDateTime(
                              request.nextFollowUpAt ?? "",
                              {
                                timeZone: DEMO_TIME_ZONE,
                                month: "short",
                              },
                            )}
                          </time>
                          <span title={request.nextFollowUpNote ?? undefined}>
                            {request.nextFollowUpNote}
                          </span>
                        </span>
                      ) : (
                        <span className="no-next-step-badge">Не назначен</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {filteredRequests.length === 0 ? (
            <div className="empty-state">
              <strong>Запросы не найдены</strong>
              <span>Измените поиск или сбросьте фильтры.</span>
            </div>
          ) : null}
        </div>
      </section>

      {importOpen ? <ImportDialog onClose={() => setImportOpen(false)} /> : null}
    </div>
  );
}
