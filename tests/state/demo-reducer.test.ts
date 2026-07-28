import { describe, expect, it } from "vitest";

import { DEMO_NOW } from "../../lib/demo-clock";
import {
  createInitialDemoState,
  demoReducer,
} from "../../lib/demo-state";
import { generateClarificationDraft } from "../../lib/draft-generator";
import { primaryMockEmail } from "../../lib/fixtures/emails";
import { parseMockEmail } from "../../lib/mock-parser";
import { rfqRequestSchema } from "../../lib/schemas";

describe("demoReducer", () => {
  it("проходит happy path от импорта до follow-up и сброса", async () => {
    const parsed = await parseMockEmail(primaryMockEmail);
    let state = createInitialDemoState();

    state = demoReducer(state, {
      type: "import_request",
      request: parsed.request,
      email: primaryMockEmail,
    });
    expect(state.requests).toHaveLength(5);

    const corrected = rfqRequestSchema.parse({
      ...parsed.request,
      items: parsed.request.items.map((item, index) =>
        index === 1 ? { ...item, unit: "roll" } : item,
      ),
      managerId: "manager-irina-sokolova",
      responseDeadline: "2026-07-27T15:00:00+03:00",
      issues: parsed.request.issues.map((issue) =>
        issue.fieldPath === "items.1.unit"
          ? { ...issue, resolved: true }
          : issue,
      ),
    });
    state = demoReducer(state, {
      type: "save_request",
      request: corrected,
    });
    state = demoReducer(state, {
      type: "confirm_request",
      request: corrected,
    });

    const confirmed = state.requests.find(
      (request) => request.id === corrected.id,
    );
    expect(confirmed?.status).toBe("in_progress");

    const draft = generateClarificationDraft(confirmed ?? corrected, DEMO_NOW);
    state = demoReducer(state, { type: "save_draft", draft });
    expect(state.drafts).toHaveLength(1);

    state = demoReducer(state, {
      type: "schedule_follow_up",
      requestId: corrected.id,
      followUpAt: "2026-07-28T10:00:00+03:00",
      note: "Проверить ответ по адресу и сроку поставки",
    });
    const withFollowUp = state.requests.find(
      (request) => request.id === corrected.id,
    );
    expect(withFollowUp?.nextFollowUpNote).toContain("Проверить ответ");
    expect(
      withFollowUp?.activities.some(
        (activity) => activity.type === "follow_up_scheduled",
      ),
    ).toBe(true);

    state = demoReducer(state, { type: "reset" });
    expect(state.requests).toHaveLength(4);
    expect(state.drafts).toHaveLength(0);
    expect(
      state.requests.some((request) => request.id === corrected.id),
    ).toBe(false);
  });

  it("не подтверждает неполный запрос", async () => {
    const parsed = await parseMockEmail(primaryMockEmail);
    const initial = createInitialDemoState();
    const imported = demoReducer(initial, {
      type: "import_request",
      request: parsed.request,
      email: primaryMockEmail,
    });
    const result = demoReducer(imported, {
      type: "confirm_request",
      request: parsed.request,
    });

    expect(result).toBe(imported);
  });

  it("игнорирует неполный follow-up", () => {
    const initial = createInitialDemoState();
    const result = demoReducer(initial, {
      type: "schedule_follow_up",
      requestId: "rfq-seed-001",
      followUpAt: "2026-07-28T10:00:00+03:00",
      note: "   ",
    });

    expect(result).toBe(initial);
  });
});
