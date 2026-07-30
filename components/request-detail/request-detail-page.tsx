"use client";

import Link from "next/link";
import { useState } from "react";

import { DEMO_NOW, DEMO_TIME_ZONE, getDemoNow } from "../../lib/demo-clock";
import { useDemoState } from "../../lib/demo-state";
import { formatRussianDateTime } from "../../lib/date-format";
import { generateClarificationDraft } from "../../lib/draft-generator";
import { rfqUnitLabels } from "../../lib/labels";
import {
  assignManager,
  AUTO_ASSIGNMENT_ACTIVITY_PREFIX,
} from "../../lib/manager-assignment";
import {
  canConfirmRequest,
  getBlockingParsingIssues,
  getConfirmationMissingFields,
  getMissingFields,
} from "../../lib/request-rules";
import { getEffectiveRequestStatus } from "../../lib/request-selectors";
import {
  clarificationDraftSchema,
  nullableContactEmailSchema,
  rfqRequestSchema,
} from "../../lib/schemas";
import { getSla } from "../../lib/sla";
import type {
  ActivityType,
  Confidence,
  MockEmail,
  RFQItem,
  RFQRequest,
  RFQUnit,
} from "../../lib/types";
import { StatusBadge } from "../shared/status-badge";

type RequestDetailPageProps = Readonly<{
  requestId: string;
}>;

type ItemDraft = {
  id: string;
  name: string;
  sku: string;
  quantity: string;
  unit: RFQUnit | "";
  specification: string;
  confidence: Confidence;
};

type FormFields = {
  companyName: string;
  contactName: string;
  contactEmail: string;
  managerId: string;
  responseDeadline: string;
};

type ActivityInput = Readonly<{
  type: ActivityType;
  description: string;
  actorManagerId: string | null;
}>;

type SlaPreset = "" | "2h" | "4h" | "today";

const UNIT_OPTIONS = Object.entries(rfqUnitLabels) as [RFQUnit, string][];
const SLA_PRESETS = [
  { value: "2h", label: "2 часа", deadline: "2026-07-27T11:00" },
  { value: "4h", label: "4 часа", deadline: "2026-07-27T13:00" },
  { value: "today", label: "До конца дня", deadline: "2026-07-27T17:00" },
] satisfies ReadonlyArray<{
  value: Exclude<SlaPreset, "">;
  label: string;
  deadline: string;
}>;

const confidenceLabels = {
  high: "Высокая",
  medium: "Средняя",
  low: "Низкая",
} satisfies Record<Confidence, string>;

function toItemDraft(item: RFQItem): ItemDraft {
  return {
    id: item.id,
    name: item.name ?? "",
    sku: item.sku ?? "",
    quantity: item.quantity?.toString() ?? "",
    unit: item.unit ?? "",
    specification: item.notes ?? "",
    confidence: item.confidence,
  };
}

function normalizeText(value: string): string | null {
  const normalized = value.trim();
  return normalized.length === 0 ? null : normalized;
}

function toDateTimeLocal(value: string | null): string {
  return value?.slice(0, 16) ?? "";
}

function fromDateTimeLocal(value: string): string | null {
  return value.length === 0 ? null : `${value}:00+03:00`;
}

function toRuleRequest(
  request: RFQRequest,
  fields: FormFields,
  items: readonly ItemDraft[],
): RFQRequest {
  const parsedEmail = nullableContactEmailSchema.safeParse(
    normalizeText(fields.contactEmail),
  );

  return rfqRequestSchema.parse({
    ...request,
    companyName: normalizeText(fields.companyName),
    contactName: normalizeText(fields.contactName),
    contactEmail: parsedEmail.success ? parsedEmail.data : null,
    managerId: fields.managerId.length === 0 ? null : fields.managerId,
    responseDeadline: fromDateTimeLocal(fields.responseDeadline),
    items: items.map((item) => {
      const quantity =
        item.quantity.trim().length === 0 ? null : Number(item.quantity);

      return {
        id: item.id,
        name: normalizeText(item.name),
        sku: normalizeText(item.sku),
        quantity:
          quantity !== null && Number.isFinite(quantity) && quantity > 0
            ? quantity
            : null,
        unit: item.unit === "" ? null : item.unit,
        notes: normalizeText(item.specification),
        confidence: item.confidence,
      };
    }),
    updatedAt: DEMO_NOW,
  });
}

function resolveIssue(
  request: RFQRequest,
  fieldPath: string | undefined,
): RFQRequest {
  if (fieldPath === undefined) {
    return request;
  }

  return rfqRequestSchema.parse({
    ...request,
    issues: request.issues.map((issue) =>
      issue.fieldPath === fieldPath ? { ...issue, resolved: true } : issue,
    ),
  });
}

function AttachmentPreview({
  email,
  items,
}: Readonly<{
  email: MockEmail;
  items: readonly ItemDraft[];
}>) {
  const attachment = email.attachments[0];

  if (attachment === undefined) {
    return (
      <section className="attachment-preview" aria-label="Макет вложения">
        <div className="attachment-preview-empty">—</div>
        <p className="preview-disclaimer">В письме нет вложений.</p>
      </section>
    );
  }

  if (email.source === "gmail") {
    return (
      <section className="attachment-preview" aria-label="Вложения Gmail">
        <div className="attachment-preview-empty">Email</div>
        <p className="preview-disclaimer">
          Импортированы только названия и MIME-типы. Содержимое файлов не
          загружается и не анализируется.
        </p>
      </section>
    );
  }

  return (
    <section
      className="attachment-preview"
      aria-labelledby="attachment-preview-title"
    >
      <div className="attachment-preview-heading">
        <div>
          <span>Макет вложения</span>
          <strong id="attachment-preview-title">{attachment.name}</strong>
        </div>
        <span className="preview-file-kind">
          {attachment.kind === "pdf" ? "PDF" : "XLS"}
        </span>
      </div>

      {attachment.kind === "spreadsheet" ? (
        <div className="preview-sheet" aria-hidden="true">
          <div className="preview-row preview-row-heading">
            <span>Позиция</span>
            <span>Кол-во</span>
            <span>Ед.</span>
          </div>
          {items.slice(0, 3).map((item) => (
            <div className="preview-row" key={item.id}>
              <span>{item.name || "—"}</span>
              <span>{item.quantity || "—"}</span>
              <span>
                {item.unit === "" ? "—" : rfqUnitLabels[item.unit]}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="preview-pdf" aria-hidden="true">
          <span />
          <span />
          <span />
          <p>{items[0]?.name || email.subject}</p>
          <span />
          <span />
        </div>
      )}

      <p className="preview-disclaimer">
        Визуальная имитация. Реальный файл не читается и не загружается.
      </p>
    </section>
  );
}

function SourceColumn({
  email,
  items,
}: Readonly<{
  email: MockEmail;
  items: readonly ItemDraft[];
}>) {
  const [previewItems] = useState(items);

  return (
    <aside className="source-column" aria-labelledby="source-email-title">
      <section className="detail-card source-workspace">
        <div className="detail-card-heading">
          <div>
            <span className="section-kicker">Оригинал</span>
            <h2 id="source-email-title">Исходное письмо</h2>
          </div>
          <span className="data-scope-badge">
            {email.source === "gmail"
              ? "Email"
              : email.source === "manual"
                ? "Вставлено вручную"
                : "Демо-данные"}
          </span>
        </div>

        <dl className="source-workspace-meta">
          <div>
            <dt>Отправитель</dt>
            <dd>
              {email.fromName}
              <span>{email.fromEmail}</span>
            </dd>
          </div>
          <div>
            <dt>Тема</dt>
            <dd>{email.subject}</dd>
          </div>
          <div>
            <dt>Дата</dt>
            <dd>
              <time dateTime={email.receivedAt}>
                {formatRussianDateTime(email.receivedAt, {
                  timeZone: DEMO_TIME_ZONE,
                  month: "long",
                  year: true,
                })}
              </time>
            </dd>
          </div>
        </dl>

        <div className="original-message">
          <span>Текст письма</span>
          <pre>{email.body || "Текстовая часть письма отсутствует."}</pre>
        </div>

        <div className="attachment-list" aria-label="Вложения письма">
          {email.attachments.map((attachment) => (
            <span className="attachment-chip" key={attachment.id}>
              <span className="attachment-kind" aria-hidden="true">
                {attachment.kind === "pdf"
                  ? "PDF"
                  : attachment.kind === "spreadsheet"
                    ? "XLS"
                    : "FILE"}
              </span>
              <strong>{attachment.name}</strong>
              <small>{attachment.mimeType}</small>
            </span>
          ))}
        </div>

        <AttachmentPreview email={email} items={previewItems} />
      </section>
    </aside>
  );
}

function ExtractionColumn({
  request,
  email,
}: Readonly<{
  request: RFQRequest;
  email: MockEmail;
}>) {
  const { state, dispatch } = useDemoState();
  const existingDraft = state.drafts.find(
    (candidate) => candidate.requestId === request.id,
  );
  const [companyName, setCompanyName] = useState(request.companyName ?? "");
  const [contactName, setContactName] = useState(request.contactName ?? "");
  const [contactEmail, setContactEmail] = useState(request.contactEmail ?? "");
  const [managerId, setManagerId] = useState(request.managerId ?? "");
  const [responseDeadline, setResponseDeadline] = useState(
    toDateTimeLocal(request.responseDeadline),
  );
  const [items, setItems] = useState<ItemDraft[]>(() =>
    request.items.map(toItemDraft),
  );
  const [nextItemNumber, setNextItemNumber] = useState(request.items.length + 1);
  const [draftText, setDraftText] = useState(existingDraft?.text ?? "");
  const [copyFeedback, setCopyFeedback] = useState("");
  const [demoSendFeedback, setDemoSendFeedback] = useState("");
  const [slaPreset, setSlaPreset] = useState<SlaPreset>("");
  const [followUpAt, setFollowUpAt] = useState(
    toDateTimeLocal(request.nextFollowUpAt),
  );
  const [followUpNote, setFollowUpNote] = useState(
    request.nextFollowUpNote ?? "",
  );
  const [followUpSaved, setFollowUpSaved] = useState(false);

  const fields: FormFields = {
    companyName,
    contactName,
    contactEmail,
    managerId,
    responseDeadline,
  };
  const localRequest = toRuleRequest(request, fields, items);
  const missingFields = getMissingFields(localRequest);
  const confirmationMissing = getConfirmationMissingFields(localRequest);
  const blockingIssues = getBlockingParsingIssues(localRequest);
  const emailIsValid = nullableContactEmailSchema.safeParse(
    normalizeText(contactEmail),
  ).success;
  const sla = getSla(localRequest, getDemoNow());
  const readyToConfirm = canConfirmRequest(localRequest);
  const confirmed =
    localRequest.status === "in_progress" ||
    localRequest.status === "waiting_for_customer";
  const followUpDate = fromDateTimeLocal(followUpAt);
  const followUpValid =
    followUpDate !== null && followUpNote.trim().length > 0;
  const latestAssignmentActivity = [...request.activities]
    .reverse()
    .find((activity) => activity.type === "assigned");
  const autoAssignmentReason =
    latestAssignmentActivity?.description.startsWith(
      AUTO_ASSIGNMENT_ACTIVITY_PREFIX,
    ) === true
      ? latestAssignmentActivity.description.slice(
          AUTO_ASSIGNMENT_ACTIVITY_PREFIX.length,
        )
      : null;

  function saveCandidate(
    nextFields: FormFields,
    nextItems: readonly ItemDraft[],
    options?: Readonly<{
      resolvePath?: string;
      activity?: ActivityInput;
    }>,
  ) {
    const candidate = resolveIssue(
      toRuleRequest(request, nextFields, nextItems),
      options?.resolvePath,
    );
    dispatch({
      type: "save_request",
      request: candidate,
      activity: options?.activity,
    });
  }

  function updateItem(
    itemId: string,
    field: keyof Omit<ItemDraft, "id" | "confidence">,
    value: string,
  ) {
    const nextItems = items.map((item) =>
      item.id === itemId ? { ...item, [field]: value } : item,
    );
    const index = items.findIndex((item) => item.id === itemId);
    setItems(nextItems);
    saveCandidate(fields, nextItems, {
      resolvePath: index < 0 ? undefined : `items.${index}.${field}`,
    });
  }

  function addItem() {
    const nextItems = [
      ...items,
      {
        id: `${request.id}-local-${nextItemNumber}`,
        name: "",
        sku: "",
        quantity: "",
        unit: "" as const,
        specification: "",
        confidence: "medium" as const,
      },
    ];
    setItems(nextItems);
    setNextItemNumber((current) => current + 1);
    saveCandidate(fields, nextItems);
  }

  function removeItem(itemId: string) {
    const nextItems = items.filter((item) => item.id !== itemId);
    setItems(nextItems);
    saveCandidate(fields, nextItems);
  }

  function createDraft() {
    const draft = generateClarificationDraft(localRequest, DEMO_NOW);
    setDraftText(draft.text);
    setDemoSendFeedback("");
    dispatch({ type: "save_draft", draft });
  }

  function confirmRequest() {
    if (!readyToConfirm) {
      return;
    }

    const assignmentResult = assignManager(
      localRequest,
      state.requests,
      state.managers,
    );
    const savedManagerId =
      localRequest.managerId ?? assignmentResult.managerId;
    const requestToConfirm = rfqRequestSchema.parse({
      ...localRequest,
      managerId: savedManagerId,
    });

    if (managerId.length === 0 && savedManagerId !== null) {
      setManagerId(savedManagerId);
    }

    console.log({
      requestId: localRequest.id,
      previousManagerId: localRequest.managerId,
      assignmentResult,
      savedManagerId,
    });

    dispatch({
      type: "confirm_request",
      request: requestToConfirm,
      assignmentResult,
    });
  }

  function updateDraft(value: string) {
    setDraftText(value);
    setCopyFeedback("");
    setDemoSendFeedback("");

    if (value.trim().length === 0) {
      return;
    }

    const draft = clarificationDraftSchema.parse({
      requestId: request.id,
      text: value,
      generatedAt: existingDraft?.generatedAt ?? DEMO_NOW,
      updatedAt: DEMO_NOW,
    });
    dispatch({ type: "save_draft", draft });
  }

  async function copyDraft() {
    let copied = false;

    try {
      await navigator.clipboard.writeText(draftText);
      copied = true;
    } catch {
      const temporaryField = document.createElement("textarea");
      temporaryField.value = draftText;
      temporaryField.setAttribute("readonly", "");
      temporaryField.style.position = "fixed";
      temporaryField.style.opacity = "0";
      document.body.append(temporaryField);
      temporaryField.select();
      copied = document.execCommand("copy");
      temporaryField.remove();
    }

    setCopyFeedback(
      copied
        ? "Скопировано. Ничего не отправлено."
        : "Не удалось скопировать в этом браузере.",
    );
  }

  function scheduleFollowUp() {
    if (!followUpValid || followUpDate === null) {
      return;
    }

    dispatch({
      type: "schedule_follow_up",
      requestId: request.id,
      followUpAt: followUpDate,
      note: followUpNote,
    });
    setFollowUpSaved(true);
  }

  return (
    <div className="extraction-column">
      <section className="detail-card extraction-card">
        <div className="detail-card-heading">
          <div>
            <span className="section-kicker">Результат извлечения</span>
            <h2>Компания и контакт</h2>
          </div>
          {request.overallConfidence === null ? (
            <span className="local-save-note">Состояние демо-сессии</span>
          ) : (
            <span
              className={`confidence-chip confidence-${request.overallConfidence}`}
            >
              Общая уверенность:{" "}
              {confidenceLabels[request.overallConfidence].toLocaleLowerCase(
                "ru-RU",
              )}
            </span>
          )}
        </div>

        <div className="local-form-note" role="note">
          Изменения сохраняются только в памяти вкладки до сброса или обновления.
        </div>

        <div className="detail-form-grid">
          <label className="detail-field">
            <span>Компания</span>
            <input
              value={companyName}
              onChange={(event) => {
                const value = event.target.value;
                setCompanyName(value);
                saveCandidate({ ...fields, companyName: value }, items);
              }}
              aria-invalid={companyName.trim().length === 0}
            />
            {companyName.trim().length === 0 ? (
              <small className="field-error">Укажите компанию</small>
            ) : null}
          </label>
          <label className="detail-field">
            <span>Контакт</span>
            <input
              value={contactName}
              onChange={(event) => {
                const value = event.target.value;
                setContactName(value);
                saveCandidate({ ...fields, contactName: value }, items);
              }}
            />
          </label>
          <label className="detail-field extraction-email-field">
            <span>Email</span>
            <input
              type="email"
              value={contactEmail}
              onChange={(event) => {
                const value = event.target.value;
                setContactEmail(value);
                saveCandidate({ ...fields, contactEmail: value }, items);
              }}
              aria-invalid={!emailIsValid}
            />
            {!emailIsValid ? (
              <small className="field-error">Введите корректный email</small>
            ) : null}
          </label>
        </div>
      </section>

      <section className="detail-card extraction-card">
        <div className="detail-card-heading">
          <div>
            <span className="section-kicker">Позиции</span>
            <h2>Извлечено · {items.length}</h2>
          </div>
          <button type="button" className="secondary-button" onClick={addItem}>
            + Добавить позицию
          </button>
        </div>

        <div className="extracted-item-list">
          {items.length === 0 ? (
            <div className="inline-empty">
              <strong>Позиции отсутствуют</strong>
              <span>Добавьте хотя бы одну строку результата.</span>
            </div>
          ) : (
            items.map((item, index) => {
              const quantity = Number(item.quantity);
              const quantityInvalid =
                item.quantity.trim().length === 0 ||
                !Number.isFinite(quantity) ||
                quantity <= 0;
              const itemIssues = localRequest.issues.filter(
                (issue) =>
                  !issue.resolved &&
                  issue.fieldPath.startsWith(`items.${index}.`),
              );

              return (
                <article className="extracted-item" key={item.id}>
                  <div className="extracted-item-heading">
                    <div>
                      <strong>Позиция {index + 1}</strong>
                      <span
                        className={`confidence-chip confidence-${item.confidence}`}
                      >
                        Уверенность: {confidenceLabels[item.confidence]}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="text-danger-button"
                      onClick={() => removeItem(item.id)}
                    >
                      Удалить
                    </button>
                  </div>

                  <div className="extracted-item-grid">
                    <label className="detail-field extracted-name-field">
                      <span>Наименование</span>
                      <input
                        value={item.name}
                        onChange={(event) =>
                          updateItem(item.id, "name", event.target.value)
                        }
                        aria-invalid={item.name.trim().length === 0}
                      />
                      {item.name.trim().length === 0 ? (
                        <small className="field-error">
                          Укажите наименование
                        </small>
                      ) : null}
                    </label>
                    <label className="detail-field">
                      <span>Количество</span>
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        value={item.quantity}
                        onChange={(event) =>
                          updateItem(item.id, "quantity", event.target.value)
                        }
                        aria-invalid={quantityInvalid}
                      />
                      {quantityInvalid ? (
                        <small className="field-error">
                          Количество должно быть больше нуля
                        </small>
                      ) : null}
                    </label>
                    <label className="detail-field">
                      <span>Ед. изм.</span>
                      <select
                        value={item.unit}
                        onChange={(event) =>
                          updateItem(item.id, "unit", event.target.value)
                        }
                        aria-invalid={item.unit === ""}
                      >
                        <option value="">Не указана</option>
                        {UNIT_OPTIONS.map(([value, label]) => (
                          <option value={value} key={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                      {item.unit === "" ? (
                        <small className="field-error">
                          Укажите единицу измерения
                        </small>
                      ) : null}
                    </label>
                    <label className="detail-field">
                      <span>Артикул</span>
                      <input
                        value={item.sku}
                        onChange={(event) =>
                          updateItem(item.id, "sku", event.target.value)
                        }
                        placeholder="Не указан"
                      />
                    </label>
                    <label className="detail-field specification-field">
                      <span>Спецификация</span>
                      <textarea
                        value={item.specification}
                        onChange={(event) =>
                          updateItem(
                            item.id,
                            "specification",
                            event.target.value,
                          )
                        }
                        placeholder="Технические требования или примечание"
                        rows={2}
                      />
                    </label>
                  </div>

                  {itemIssues.length > 0 ? (
                    <div className="item-warning">
                      <strong>Нужна проверка</strong>
                      {itemIssues.map((issue) => (
                        <span key={issue.id}>{issue.message}</span>
                      ))}
                    </div>
                  ) : null}
                </article>
              );
            })
          )}
        </div>
      </section>

      <section className="detail-card extraction-card">
        <div className="detail-card-heading">
          <div>
            <span className="section-kicker">Контроль</span>
            <h2>Ответственный и первое действие</h2>
          </div>
          <span className={`sla-badge sla-${sla.state}`}>{sla.label}</span>
        </div>

        <div className="detail-form-grid">
          <label className="detail-field">
            <span>Менеджер</span>
            <select
              value={managerId}
              onChange={(event) => {
                const value = event.target.value;
                const manager = state.managers.find(
                  (candidate) => candidate.id === value,
                );
                setManagerId(value);
                saveCandidate({ ...fields, managerId: value }, items, {
                  activity: {
                    type: "assigned",
                    description:
                      manager === undefined
                        ? "Ответственный снят"
                        : `Назначена ${manager.name}`,
                    actorManagerId: value.length === 0 ? null : value,
                  },
                });
              }}
            >
              <option value="">Не назначен</option>
              {state.managers.map((manager) => (
                <option value={manager.id} key={manager.id}>
                  {manager.name}
                </option>
              ))}
            </select>
            {autoAssignmentReason !== null ? (
              <small className="stage-note">
                Автоназначение: {autoAssignmentReason}
              </small>
            ) : !confirmed && managerId.length === 0 ? (
              <small className="stage-note">
                При подтверждении назначится автоматически
              </small>
            ) : null}
          </label>
          <label className="detail-field">
            <span>SLA</span>
            <select
              value={slaPreset}
              onChange={(event) => {
                const value = event.target.value as SlaPreset;
                const preset = SLA_PRESETS.find(
                  (candidate) => candidate.value === value,
                );
                const deadline = preset?.deadline ?? "";
                setSlaPreset(value);
                setResponseDeadline(deadline);
                saveCandidate(
                  { ...fields, responseDeadline: deadline },
                  items,
                  preset === undefined
                    ? undefined
                    : {
                        activity: {
                          type: "deadline_set",
                          description: `Выбран SLA: ${preset.label}`,
                          actorManagerId:
                            managerId.length === 0 ? null : managerId,
                        },
                      },
                );
              }}
            >
              <option value="">Выберите SLA</option>
              {SLA_PRESETS.map((preset) => (
                <option value={preset.value} key={preset.value}>
                  {preset.label}
                </option>
              ))}
            </select>
          </label>
          <label className="detail-field">
            <span>Срок первого действия</span>
            <input
              type="datetime-local"
              value={responseDeadline}
              aria-invalid={!confirmed && responseDeadline.length === 0}
              onChange={(event) => {
                const value = event.target.value;
                setSlaPreset("");
                setResponseDeadline(value);
                saveCandidate({ ...fields, responseDeadline: value }, items, {
                  activity: {
                    type: "deadline_set",
                    description: "Установлен срок первого действия",
                    actorManagerId:
                      managerId.length === 0 ? null : managerId,
                  },
                });
              }}
            />
            {!confirmed && responseDeadline.length === 0 ? (
              <small className="field-error">
                Укажите срок первого действия
              </small>
            ) : null}
          </label>
        </div>
      </section>

      <section
        className={`detail-card readiness-card ${
          readyToConfirm ? "readiness-ready" : ""
        }`}
      >
        <div className="detail-card-heading">
          <div>
            <span className="section-kicker">Готовность</span>
            <h2>
              {confirmed
                ? "Запрос принят в работу"
                : readyToConfirm
                  ? "Готов к подтверждению"
                  : "Нужно завершить проверку"}
            </h2>
          </div>
        </div>

        {!confirmed && !readyToConfirm ? (
          <>
            <p>Перед подтверждением устраните обязательные блокеры.</p>
            <ul className="readiness-list">
              {confirmationMissing.map((field) => (
                <li key={field.code}>{field.label}</li>
              ))}
              {blockingIssues.map((issue) => (
                <li key={issue.id}>{issue.message}</li>
              ))}
            </ul>
          </>
        ) : null}

        {confirmed ? (
          <span className="confirmed-mark">✓ Подтверждено локально</span>
        ) : (
          <button
            type="button"
            className="primary-button readiness-action"
            disabled={!readyToConfirm}
            onClick={confirmRequest}
          >
            Подтвердить карточку
          </button>
        )}
      </section>

      <section className="detail-card extraction-card">
        <div className="detail-card-heading">
          <div>
            <span className="section-kicker">Пробелы</span>
            <h2>Недостающие данные</h2>
          </div>
          <span className="missing-count">{missingFields.length}</span>
        </div>
        {missingFields.length === 0 ? (
          <div className="local-complete">
            <span aria-hidden="true">✓</span>
            <strong>Данные источника заполнены</strong>
          </div>
        ) : (
          <div className="missing-fields extraction-missing-fields">
            {missingFields.map((field) => (
              <span key={field.code}>{field.label}</span>
            ))}
          </div>
        )}
      </section>

      <section className="detail-card extraction-card">
        <div className="detail-card-heading">
          <div>
            <span className="section-kicker">Уточнение</span>
            <h2>Черновик ответа</h2>
          </div>
          <span className="stage-note">Без отправки</span>
        </div>

        {draftText.length === 0 ? (
          <div className="draft-start">
            <p>
              Локальный шаблон соберёт вопросы из пропусков карточки. Письмо
              отправлено не будет.
            </p>
            <button
              type="button"
              className="primary-button"
              disabled={!confirmed}
              onClick={createDraft}
            >
              Создать черновик
            </button>
          </div>
        ) : (
          <div className="draft-editor">
            <label>
              <span>Текст черновика</span>
              <textarea
                value={draftText}
                onChange={(event) => updateDraft(event.target.value)}
                aria-invalid={draftText.trim().length === 0}
              />
            </label>
            <div className="draft-actions">
              <p>Копирование — только имитация передачи текста в почту.</p>
              <div className="draft-action-buttons">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={copyDraft}
                  disabled={draftText.trim().length === 0}
                >
                  Скопировать черновик
                </button>
                <button
                  type="button"
                  className="primary-button"
                  onClick={() =>
                    setDemoSendFeedback("В демо письмо не отправляется")
                  }
                  disabled={draftText.trim().length === 0}
                >
                  Подтвердить черновик
                </button>
              </div>
            </div>
            {copyFeedback.length > 0 ? (
              <p className="copy-feedback" role="status">
                {copyFeedback}
              </p>
            ) : null}
            {demoSendFeedback.length > 0 ? (
              <p className="copy-feedback" role="status">
                {demoSendFeedback}
              </p>
            ) : null}
          </div>
        )}
      </section>

      <section className="detail-card extraction-card">
        <div className="detail-card-heading">
          <div>
            <span className="section-kicker">Следующий шаг</span>
            <h2>Follow-up</h2>
          </div>
        </div>

        <div className="follow-up-form">
          <label className="detail-field">
            <span>Дата контакта</span>
            <input
              type="datetime-local"
              value={followUpAt}
              onChange={(event) => {
                setFollowUpAt(event.target.value);
                setFollowUpSaved(false);
              }}
            />
          </label>
          <label className="detail-field">
            <span>Что сделать</span>
            <input
              value={followUpNote}
              onChange={(event) => {
                setFollowUpNote(event.target.value);
                setFollowUpSaved(false);
              }}
              placeholder="Например: уточнить адрес доставки"
            />
          </label>
          <button
            type="button"
            className="primary-button"
            disabled={!confirmed || !followUpValid}
            onClick={scheduleFollowUp}
          >
            Запланировать follow-up
          </button>
          {followUpSaved || localRequest.nextFollowUpAt !== null ? (
            <div className="follow-up-current" role="status">
              <strong>Следующий шаг назначен</strong>
              <span>{followUpNote}</span>
            </div>
          ) : null}
        </div>
      </section>

      <section className="detail-card extraction-card activity-card">
        <div className="detail-card-heading">
          <div>
            <span className="section-kicker">Сессия</span>
            <h2>Журнал действий</h2>
          </div>
        </div>
        <ol className="activity-list">
          {[...localRequest.activities].reverse().map((activity) => (
            <li key={activity.id}>
              <span className="activity-dot" aria-hidden="true" />
              <div>
                <strong>{activity.description}</strong>
                <time dateTime={activity.createdAt}>
                  {formatRussianDateTime(activity.createdAt, {
                    timeZone: DEMO_TIME_ZONE,
                    month: "short",
                  })}
                </time>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <p className="local-state-footer">
        Источник: {email.subject}. Изменения существуют только в этой
        демо-сессии.
      </p>
    </div>
  );
}

export function RequestDetailPage({ requestId }: RequestDetailPageProps) {
  const { state } = useDemoState();
  const request = state.requests.find((candidate) => candidate.id === requestId);

  if (request === undefined) {
    return (
      <div className="detail-page">
        <div className="route-state" role="status">
          <div>
            <strong>Запрос не найден</strong>
            <p>После обновления импортированная карточка могла сброситься.</p>
            <Link href="/requests" className="secondary-button">
              Вернуться в очередь
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const email = state.emails.find(
    (candidate) => candidate.id === request.sourceMessageId,
  );

  if (email === undefined) {
    return (
      <div className="detail-page">
        <div className="route-state route-state-error" role="alert">
          <div>
            <strong>Исходное письмо не найдено</strong>
            <p>Fixture карточки неполон. Вернитесь в очередь.</p>
            <Link href="/requests" className="secondary-button">
              Вернуться в очередь
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const effectiveStatus = getEffectiveRequestStatus(request, getDemoNow());

  return (
    <div className="detail-page request-detail-view">
      <header className="detail-page-heading">
        <div>
          <Link href="/requests" className="back-link">
            ← К очереди запросов
          </Link>
          <p className="eyebrow">Карточка RFQ · {request.id}</p>
          <h1>{request.companyName ?? "Компания не определена"}</h1>
          <p>Оригинал письма и извлечённые поля показаны рядом для сверки.</p>
        </div>
        <div className="detail-heading-badges">
          <StatusBadge status={effectiveStatus} />
          <span className="data-scope-badge">
            {email.source === "gmail"
              ? "Email"
              : email.isSynthetic
                ? "Синтетические данные"
                : "Вставлено вручную"}
          </span>
        </div>
      </header>

      <div className="request-split-layout">
        <SourceColumn email={email} items={request.items.map(toItemDraft)} />
        <ExtractionColumn request={request} email={email} />
      </div>
    </div>
  );
}
