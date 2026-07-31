import { describe, expect, it } from "vitest";

import { buildEmailRfqImport } from "../../lib/ai-rfq-parser";
import {
  createInitialDemoState,
  demoReducer,
} from "../../lib/demo-state";
import { getGmailFlowCounters } from "../../lib/gmail-selectors";
import {
  gmailSyncResultSchema,
  manualEmailInputSchema,
  rfqExtractionSchema,
} from "../../lib/schemas";
import type {
  GmailReviewCandidate,
  GmailSyncResult,
  ManualRfqImportResult,
} from "../../lib/types";

const RECEIVED_AT = "2026-08-01T08:00:00.000Z";
const SAME_EMAIL_BODY =
  "Просим сообщить условия по клейкой ленте KT-50. Количество уточним позднее.";

function makeGmailImport(
  messageId: string,
  body = SAME_EMAIL_BODY,
): ManualRfqImportResult {
  const input = manualEmailInputSchema.parse({
    senderName: "Анна Смирнова",
    senderEmail: "anna@customer.example",
    subject: "Вопрос по ленте KT-50",
    body,
  });
  const extraction = rfqExtractionSchema.parse({
    companyName: "ООО «ТестПак»",
    contactName: input.senderName,
    contactEmail: input.senderEmail,
    subject: input.subject,
    items: [
      {
        name: "Клейкая лента KT-50",
        quantity: null,
        unit: null,
        article: "KT-50",
        specification: null,
        confidence: "medium",
      },
    ],
    missingFields: ["items.quantity", "items.unit"],
    overallConfidence: "medium",
  });

  return buildEmailRfqImport(input, extraction, {
    messageId,
    requestId: `rfq-gmail-${messageId}`,
    fixtureId: `gmail-${messageId}`,
    source: "gmail",
    receivedAt: RECEIVED_AT,
    subject: input.subject,
    fromName: input.senderName,
    fromEmail: input.senderEmail,
    body: input.body,
    attachments: [],
    isSynthetic: false,
    createdDescription: "RFQ автоматически найдено во входящих Gmail",
    parsedDescription: "Данные проверены Zod",
  });
}

function makeReviewCandidate(messageId: string): GmailReviewCandidate {
  const proposedImport = makeGmailImport(messageId);

  return {
    messageId,
    reason: "Есть интерес к товару, но нет явной просьбы о цене.",
    email: proposedImport.email,
    proposedImport,
  };
}

function makeUncertainResult(messageIds: readonly string[]): GmailSyncResult {
  return gmailSyncResultSchema.parse({
    checkedAt: RECEIVED_AT,
    stats: {
      checked: messageIds.length,
      rfq: 0,
      notRfq: 0,
      uncertain: messageIds.length,
      duplicates: 0,
      errors: 0,
    },
    imports: [],
    reviewCandidates: messageIds.map(makeReviewCandidate),
    processedMessageIds: messageIds,
  });
}

function countRequestsByMessageId(
  state: ReturnType<typeof createInitialDemoState>,
  messageId: string,
): number {
  return state.requests.filter(
    (request) => request.sourceMessageId === messageId,
  ).length;
}

describe("Gmail flow reducer regressions", () => {
  it("keeps the same uncertain sync result idempotent across two dispatches", () => {
    const result = makeUncertainResult(["gmail-uncertain-once"]);
    const first = demoReducer(createInitialDemoState(), {
      type: "apply_gmail_sync",
      result,
    });
    const second = demoReducer(first, { type: "apply_gmail_sync", result });

    expect(second.gmailReviewCandidates).toHaveLength(1);
    expect(second.processedGmailMessageIds).toEqual(["gmail-uncertain-once"]);
    expect(countRequestsByMessageId(second, "gmail-uncertain-once")).toBe(0);
  });

  it("keeps different Gmail IDs even when their normalized text is identical", () => {
    const result = makeUncertainResult([
      "gmail-same-text-a",
      "gmail-same-text-b",
    ]);
    const state = demoReducer(createInitialDemoState(), {
      type: "apply_gmail_sync",
      result,
    });

    expect(state.gmailReviewCandidates.map(({ messageId }) => messageId)).toEqual([
      "gmail-same-text-a",
      "gmail-same-text-b",
    ]);
    expect(state.gmailReviewCandidates[0]?.email.body).toBe(
      state.gmailReviewCandidates[1]?.email.body,
    );
  });

  it("imports uncertain exactly once and a stale repeated result cannot restore it", () => {
    const messageId = "gmail-uncertain-import";
    const result = makeUncertainResult([messageId]);
    const synced = demoReducer(createInitialDemoState(), {
      type: "apply_gmail_sync",
      result,
    });
    const imported = demoReducer(synced, {
      type: "import_gmail_review",
      messageId,
    });
    const repeatedClick = demoReducer(imported, {
      type: "import_gmail_review",
      messageId,
    });
    const staleDispatch = demoReducer(repeatedClick, {
      type: "apply_gmail_sync",
      result,
    });

    expect(imported.gmailReviewCandidates).toHaveLength(0);
    expect(countRequestsByMessageId(imported, messageId)).toBe(1);
    expect(repeatedClick).toBe(imported);
    expect(staleDispatch.gmailReviewCandidates).toHaveLength(0);
    expect(countRequestsByMessageId(staleDispatch, messageId)).toBe(1);
  });

  it("deduplicates RFQ and not_rfq IDs while leaving error IDs retryable", () => {
    const rfqImport = makeGmailImport("gmail-rfq-once");
    const rfqResult = gmailSyncResultSchema.parse({
      checkedAt: RECEIVED_AT,
      stats: {
        checked: 1,
        rfq: 1,
        notRfq: 0,
        uncertain: 0,
        duplicates: 0,
        errors: 0,
      },
      imports: [rfqImport],
      reviewCandidates: [],
      processedMessageIds: [rfqImport.email.id],
    });
    const notRfqResult = gmailSyncResultSchema.parse({
      checkedAt: RECEIVED_AT,
      stats: {
        checked: 1,
        rfq: 0,
        notRfq: 1,
        uncertain: 0,
        duplicates: 0,
        errors: 0,
      },
      imports: [],
      reviewCandidates: [],
      processedMessageIds: ["gmail-not-rfq-once"],
    });
    const errorResult = gmailSyncResultSchema.parse({
      checkedAt: RECEIVED_AT,
      stats: {
        checked: 1,
        rfq: 0,
        notRfq: 0,
        uncertain: 0,
        duplicates: 0,
        errors: 1,
      },
      imports: [],
      reviewCandidates: [],
      processedMessageIds: [],
    });
    let state = createInitialDemoState();

    state = demoReducer(state, { type: "apply_gmail_sync", result: rfqResult });
    state = demoReducer(state, { type: "apply_gmail_sync", result: rfqResult });
    state = demoReducer(state, { type: "apply_gmail_sync", result: notRfqResult });
    state = demoReducer(state, { type: "apply_gmail_sync", result: notRfqResult });
    const processedBeforeError = state.processedGmailMessageIds;
    state = demoReducer(state, { type: "apply_gmail_sync", result: errorResult });

    expect(countRequestsByMessageId(state, rfqImport.email.id)).toBe(1);
    expect(
      state.processedGmailMessageIds.filter((id) => id === rfqImport.email.id),
    ).toHaveLength(1);
    expect(
      state.processedGmailMessageIds.filter(
        (id) => id === "gmail-not-rfq-once",
      ),
    ).toHaveLength(1);
    expect(state.processedGmailMessageIds).toEqual(processedBeforeError);
    expect(state.lastGmailSyncStats?.errors).toBe(1);
  });

  it("keeps summary and dashboard review counters aligned after import", () => {
    const result = makeUncertainResult([
      "gmail-counter-a",
      "gmail-counter-b",
    ]);
    const synced = demoReducer(createInitialDemoState(), {
      type: "apply_gmail_sync",
      result,
    });
    const beforeImport = getGmailFlowCounters(synced);
    const imported = demoReducer(synced, {
      type: "import_gmail_review",
      messageId: "gmail-counter-a",
    });
    const afterImport = getGmailFlowCounters(imported);

    expect(beforeImport.requiresReview).toBe(2);
    expect(beforeImport.lastSync?.uncertain).toBe(2);
    expect(afterImport.requiresReview).toBe(1);
    expect(afterImport.lastSync?.uncertain).toBe(1);
  });
});
