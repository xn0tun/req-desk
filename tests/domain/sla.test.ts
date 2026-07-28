import { describe, expect, it } from "vitest";

import { rfqRequestSchema } from "../../lib/schemas";
import { getSla, isRequestOverdue } from "../../lib/sla";
import type { RFQRequest } from "../../lib/types";
import { getDemoNow } from "../../lib/demo-clock";
import { initialRequests } from "../../lib/fixtures/requests";

function makeRequest(overrides: Partial<RFQRequest>): RFQRequest {
  return rfqRequestSchema.parse({
    ...initialRequests[0],
    ...overrides,
  });
}

describe("SLA", () => {
  const now = getDemoNow();

  it("detects an overdue active request", () => {
    const request = makeRequest({
      status: "in_progress",
      responseDeadline: "2026-07-27T08:00:00+03:00",
    });

    expect(isRequestOverdue(request, now)).toBe(true);
    expect(getSla(request, now)).toEqual({
      state: "overdue",
      label: "Просрочено",
    });
  });

  it("marks a future deadline on the same Minsk day as due today", () => {
    const request = makeRequest({
      responseDeadline: "2026-07-27T12:00:00+03:00",
    });

    expect(getSla(request, now)).toEqual({
      state: "due_today",
      label: "Сегодня",
    });
  });

  it("marks a later calendar day as on track", () => {
    const request = makeRequest({
      responseDeadline: "2026-07-28T12:00:00+03:00",
    });

    expect(getSla(request, now)).toEqual({
      state: "on_track",
      label: "В срок",
    });
  });

  it("does not treat completed or non-RFQ requests as overdue", () => {
    const completed = makeRequest({
      status: "completed",
      responseDeadline: "2026-07-26T12:00:00+03:00",
    });
    const notRfq = makeRequest({
      status: "not_rfq",
      responseDeadline: null,
    });

    expect(isRequestOverdue(completed, now)).toBe(false);
    expect(getSla(completed, now).state).toBe("completed");
    expect(getSla(notRfq, now).state).toBe("not_applicable");
  });

  it("reports an unset response deadline", () => {
    const request = makeRequest({ responseDeadline: null });

    expect(getSla(request, now)).toEqual({
      state: "not_set",
      label: "Срок не назначен",
    });
  });
});
