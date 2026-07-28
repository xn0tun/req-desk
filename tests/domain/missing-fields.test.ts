import { describe, expect, it } from "vitest";

import {
  canConfirmRequest,
  getBlockingParsingIssues,
  getConfirmationMissingFields,
  getMissingFields,
  hasNextStep,
  isRequestComplete,
} from "../../lib/request-rules";
import { rfqRequestSchema } from "../../lib/schemas";
import { primaryMockEmail } from "../../lib/fixtures/emails";
import { parseMockEmail } from "../../lib/mock-parser";

describe("missing fields", () => {
  it("lists the two source fields absent from the СтройПак email", async () => {
    const { request } = await parseMockEmail(primaryMockEmail);

    expect(getMissingFields(request)).toEqual([
      {
        code: "delivery_deadline",
        label: "Срок поставки",
      },
      {
        code: "delivery_address",
        label: "Адрес доставки",
      },
    ]);
    expect(isRequestComplete(request)).toBe(false);
  });

  it("returns no source missing fields after both values are filled", async () => {
    const { request } = await parseMockEmail(primaryMockEmail);
    const completedSourceData = rfqRequestSchema.parse({
      ...request,
      deliveryDeadline: "до 5 августа 2026",
      deliveryAddress: "Минск, ул. Монтажников, 12",
    });

    expect(getMissingFields(completedSourceData)).toEqual([]);
    expect(isRequestComplete(completedSourceData)).toBe(true);
  });

  it("keeps internal assignment requirements separate", async () => {
    const { request } = await parseMockEmail(primaryMockEmail);
    const completedSourceData = rfqRequestSchema.parse({
      ...request,
      deliveryDeadline: "до 5 августа 2026",
      deliveryAddress: "Минск, ул. Монтажников, 12",
    });

    expect(getConfirmationMissingFields(completedSourceData)).toEqual([
      {
        code: "manager",
        label: "Ответственный менеджер",
      },
      {
        code: "response_deadline",
        label: "Срок ответа",
      },
    ]);
  });

  it("does not make delivery questions blockers for confirmation", async () => {
    const { request } = await parseMockEmail(primaryMockEmail);
    const assigned = rfqRequestSchema.parse({
      ...request,
      managerId: "manager-irina-sokolova",
      responseDeadline: "2026-07-27T16:00:00+03:00",
      issues: request.issues.map((issue) =>
        issue.kind === "uncertain" ? { ...issue, resolved: true } : issue,
      ),
    });

    expect(getMissingFields(assigned)).toHaveLength(2);
    expect(getConfirmationMissingFields(assigned)).toEqual([]);
    expect(canConfirmRequest(assigned)).toBe(true);
  });

  it("recognizes a complete next step only when date and note exist", async () => {
    const { request } = await parseMockEmail(primaryMockEmail);
    const withFollowUp = rfqRequestSchema.parse({
      ...request,
      nextFollowUpAt: "2026-07-28T10:00:00+03:00",
      nextFollowUpNote: "Уточнить срок и адрес доставки",
    });

    expect(hasNextStep(request)).toBe(false);
    expect(hasNextStep(withFollowUp)).toBe(true);
  });

  it("blocks confirmation on required data and unresolved uncertainty", async () => {
    const { request } = await parseMockEmail(primaryMockEmail);
    const readyRequest = rfqRequestSchema.parse({
      ...request,
      managerId: "manager-irina-sokolova",
      responseDeadline: "2026-07-27T16:00:00+03:00",
      issues: request.issues.map((issue) =>
        issue.kind === "uncertain"
          ? {
              ...issue,
              resolved: true,
            }
          : issue,
      ),
    });

    expect(getBlockingParsingIssues(request)).toHaveLength(1);
    expect(canConfirmRequest(request)).toBe(false);
    expect(getBlockingParsingIssues(readyRequest)).toEqual([]);
    expect(canConfirmRequest(readyRequest)).toBe(true);
  });
});
