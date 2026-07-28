import { describe, expect, it } from "vitest";

import {
  createInitialDemoState,
  demoReducer,
} from "../../lib/demo-state";
import { getDemoNow } from "../../lib/demo-clock";
import { primaryMockEmail } from "../../lib/fixtures/emails";
import { initialRequests } from "../../lib/fixtures/requests";
import { parseMockEmail } from "../../lib/mock-parser";
import {
  getAnalyticsData,
  getOverdueRequests,
  getOverviewData,
} from "../../lib/overview-selectors";
import { rfqRequestSchema } from "../../lib/schemas";

describe("getOverviewData", () => {
  it("использует единые правила unassigned, overdue и next step", () => {
    const overview = getOverviewData(initialRequests, getDemoNow());

    expect(overview.unassigned.map((request) => request.id)).toEqual([
      "rfq-seed-001",
    ]);
    expect(overview.overdue.map((request) => request.id)).toEqual([
      "rfq-seed-003",
    ]);
    expect(
      overview.withoutNextStep.map((request) => request.id).toSorted(),
    ).toEqual(["rfq-seed-001", "rfq-seed-003"]);
    expect(
      overview.distribution.reduce((total, entry) => total + entry.count, 0),
    ).toBe(initialRequests.length);
  });

  it("сразу отражает назначенный follow-up", () => {
    const updated = initialRequests.map((request) =>
      request.id === "rfq-seed-001"
        ? {
            ...request,
            managerId: "manager-irina-sokolova",
            nextFollowUpAt: "2026-07-28T10:00:00+03:00",
            nextFollowUpNote: "Проверить уточнения",
          }
        : request,
    );
    const overview = getOverviewData(updated, getDemoNow());

    expect(overview.unassigned.some((request) => request.id === "rfq-seed-001"))
      .toBe(false);
    expect(
      overview.withoutNextStep.some(
        (request) => request.id === "rfq-seed-001",
      ),
    ).toBe(false);
  });

  it("вычисляет показатели аналитики и длительность просрочки", () => {
    const now = getDemoNow();
    const analytics = getAnalyticsData(initialRequests, now);
    const overdue = getOverdueRequests(initialRequests, now);

    expect(analytics).toMatchObject({
      requestsThisWeek: 3,
      averageAssignmentMinutes: 23,
      unassigned: 1,
      overdue: 1,
      withoutFollowUp: 2,
      averageCompletenessPercent: 94,
    });
    expect(
      analytics.completeness.map(({ request, percent }) => [
        request.id,
        percent,
      ]),
    ).toEqual([
      ["rfq-seed-001", 100],
      ["rfq-seed-002", 83],
      ["rfq-seed-003", 100],
    ]);
    expect(overdue).toHaveLength(1);
    expect(overdue[0]?.request.id).toBe("rfq-seed-003");
    expect(overdue[0]?.overdueMs).toBe(17 * 60 * 60 * 1_000);
  });

  it("обновляет аналитику после основного demo flow", async () => {
    const parsed = await parseMockEmail(primaryMockEmail);
    let state = createInitialDemoState();

    state = demoReducer(state, {
      type: "import_request",
      request: parsed.request,
      email: primaryMockEmail,
    });

    const corrected = rfqRequestSchema.parse({
      ...parsed.request,
      items: parsed.request.items.map((item, index) =>
        index === 1 ? { ...item, unit: "roll" } : item,
      ),
      managerId: "manager-irina-sokolova",
      responseDeadline: "2026-07-27T13:00:00+03:00",
      issues: parsed.request.issues.map((issue) =>
        issue.fieldPath === "items.1.unit"
          ? { ...issue, resolved: true }
          : issue,
      ),
    });
    state = demoReducer(state, {
      type: "save_request",
      request: corrected,
      activity: {
        type: "assigned",
        description: "Назначена Ирина Соколова",
        actorManagerId: "manager-irina-sokolova",
      },
    });

    const assigned = state.requests.find(
      (request) => request.id === corrected.id,
    );
    if (assigned === undefined) {
      throw new Error("Imported request was not saved");
    }

    state = demoReducer(state, {
      type: "confirm_request",
      request: assigned,
    });
    state = demoReducer(state, {
      type: "schedule_follow_up",
      requestId: corrected.id,
      followUpAt: "2026-07-28T10:00:00+03:00",
      note: "Проверить ответ по адресу и сроку поставки",
    });

    expect(getAnalyticsData(state.requests, getDemoNow())).toMatchObject({
      requestsThisWeek: 4,
      averageAssignmentMinutes: 21,
      unassigned: 1,
      overdue: 1,
      withoutFollowUp: 2,
      averageCompletenessPercent: 88,
    });
  });
});
