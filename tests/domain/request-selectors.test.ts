import { describe, expect, it } from "vitest";

import {
  getEffectiveRequestStatus,
  getRequestSubject,
  isRequestUnassigned,
  matchesRequestSearch,
} from "../../lib/request-selectors";
import { getDemoNow } from "../../lib/demo-clock";
import { primaryMockEmail } from "../../lib/fixtures/emails";
import { initialRequests } from "../../lib/fixtures/requests";
import { parseMockEmail } from "../../lib/mock-parser";
import { rfqRequestSchema } from "../../lib/schemas";

describe("request queue selectors", () => {
  const now = getDemoNow();

  it("derives overdue from the deadline without mutating source status", () => {
    const overdueRequest = initialRequests[2];

    expect(overdueRequest.status).toBe("in_progress");
    expect(getEffectiveRequestStatus(overdueRequest, now)).toBe("overdue");
  });

  it("shows a fully reviewed request as new without mutating its status", async () => {
    const { request } = await parseMockEmail(primaryMockEmail);
    const reviewed = rfqRequestSchema.parse({
      ...request,
      deliveryDeadline: "до 5 августа 2026",
      deliveryAddress: "Минск, ул. Монтажников, 12",
      managerId: "manager-irina-sokolova",
      responseDeadline: "2026-07-27T16:00:00+03:00",
      issues: request.issues.map((issue) => ({
        ...issue,
        resolved: true,
      })),
    });

    expect(getEffectiveRequestStatus(reviewed, now)).toBe("new");
    expect(reviewed.status).toBe("needs_review");
  });

  it("marks only actionable requests without a manager as unassigned", () => {
    expect(isRequestUnassigned(initialRequests[0])).toBe(true);
    expect(isRequestUnassigned(initialRequests[3])).toBe(false);
  });

  it("derives queue subjects from existing item and activity data", () => {
    expect(getRequestSubject(initialRequests[0])).toBe(
      "Короб архивный 480×320×300",
    );
    expect(getRequestSubject(initialRequests[2])).toBe(
      "Стрейч-плёнка машинная 500 мм, 23 мкм и ещё 1",
    );
    expect(getRequestSubject(initialRequests[3])).toBe(
      "Письмо классифицировано как не RFQ",
    );
  });

  it("searches company, contact and item text case-insensitively", () => {
    const request = initialRequests[2];

    expect(matchesRequestSearch(request, "логистик")).toBe(true);
    expect(matchesRequestSearch(request, "ОЛЬГА")).toBe(true);
    expect(matchesRequestSearch(request, "уголок защитный")).toBe(true);
    expect(matchesRequestSearch(request, "несуществующий запрос")).toBe(
      false,
    );
  });
});
