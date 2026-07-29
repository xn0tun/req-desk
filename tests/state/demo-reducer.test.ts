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
import type { DemoState, RFQRequest } from "../../lib/types";

async function makeConfirmableRequest(): Promise<RFQRequest> {
  const parsed = await parseMockEmail(primaryMockEmail);

  return rfqRequestSchema.parse({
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
}

function importRequest(
  state: DemoState,
  request: RFQRequest,
): DemoState {
  return demoReducer(state, {
    type: "import_request",
    request,
    email: primaryMockEmail,
  });
}

describe("demoReducer", () => {
  it("проходит happy path от импорта до follow-up и сброса", async () => {
    const corrected = await makeConfirmableRequest();
    let state = importRequest(createInitialDemoState(), corrected);
    expect(state.requests).toHaveLength(5);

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

  it("успешно подтверждает импортированный RFQ в общей коллекции", async () => {
    const request = await makeConfirmableRequest();
    const imported = importRequest(createInitialDemoState(), request);
    const result = demoReducer(imported, {
      type: "confirm_request",
      request,
    });
    const confirmed = result.requests.find(
      (candidate) => candidate.id === request.id,
    );

    expect(result.requests).toHaveLength(5);
    expect(confirmed?.status).toBe("in_progress");
  });

  it("создаёт подтверждённый RFQ, если записи ещё нет", async () => {
    const request = await makeConfirmableRequest();
    const result = demoReducer(createInitialDemoState(), {
      type: "confirm_request",
      request,
    });

    expect(result.requests).toHaveLength(5);
    expect(
      result.requests.find((candidate) => candidate.id === request.id)?.status,
    ).toBe("in_progress");
  });

  it("блокирует подтверждение при ошибках в обязательных полях", async () => {
    const request = await makeConfirmableRequest();
    const invalidRequests = [
      rfqRequestSchema.parse({ ...request, companyName: null }),
      rfqRequestSchema.parse({ ...request, contactEmail: null }),
      rfqRequestSchema.parse({
        ...request,
        items: request.items.map((item, index) =>
          index === 0 ? { ...item, quantity: null } : item,
        ),
      }),
      rfqRequestSchema.parse({ ...request, managerId: null }),
      rfqRequestSchema.parse({ ...request, responseDeadline: null }),
    ];

    for (const invalidRequest of invalidRequests) {
      const imported = importRequest(
        createInitialDemoState(),
        invalidRequest,
      );
      const result = demoReducer(imported, {
        type: "confirm_request",
        request: invalidRequest,
      });

      expect(result).toBe(imported);
    }
  });

  it("сохраняет исправленные позиции при подтверждении", async () => {
    const request = await makeConfirmableRequest();
    let state = importRequest(createInitialDemoState(), request);
    state = demoReducer(state, { type: "save_request", request });

    const saved = state.requests.find(
      (candidate) => candidate.id === request.id,
    );
    if (saved === undefined) {
      throw new Error("Imported request was not saved");
    }

    state = demoReducer(state, {
      type: "confirm_request",
      request: saved,
    });
    const confirmed = state.requests.find(
      (candidate) => candidate.id === request.id,
    );

    expect(confirmed?.items[1]?.unit).toBe("roll");
    expect(
      confirmed?.issues.find(
        (issue) => issue.fieldPath === "items.1.unit",
      )?.resolved,
    ).toBe(true);
  });

  it("сохраняет менеджера и deadline выбранного SLA", async () => {
    const request = await makeConfirmableRequest();
    const imported = importRequest(createInitialDemoState(), request);
    const result = demoReducer(imported, {
      type: "confirm_request",
      request,
    });
    const confirmed = result.requests.find(
      (candidate) => candidate.id === request.id,
    );

    expect(confirmed).toMatchObject({
      managerId: "manager-irina-sokolova",
      responseDeadline: "2026-07-27T15:00:00+03:00",
    });
  });

  it("добавляет одно событие подтверждения в историю", async () => {
    const request = await makeConfirmableRequest();
    const imported = importRequest(createInitialDemoState(), request);
    const result = demoReducer(imported, {
      type: "confirm_request",
      request,
    });
    const confirmed = result.requests.find(
      (candidate) => candidate.id === request.id,
    );
    const confirmationEvents = confirmed?.activities.filter(
      (activity) =>
        activity.type === "status_changed" &&
        activity.description === "Запрос подтверждён и принят в работу",
    );

    expect(confirmationEvents).toHaveLength(1);
    expect(confirmationEvents?.[0]?.actorManagerId).toBe(
      "manager-irina-sokolova",
    );
  });

  it("не создаёт RFQ и событие повторно при повторном подтверждении", async () => {
    const request = await makeConfirmableRequest();
    let state = importRequest(createInitialDemoState(), request);
    state = demoReducer(state, { type: "confirm_request", request });

    const afterFirstConfirmation = state;
    state = demoReducer(state, { type: "confirm_request", request });
    const matchingRequests = state.requests.filter(
      (candidate) => candidate.id === request.id,
    );
    const confirmationEvents = matchingRequests[0]?.activities.filter(
      (activity) =>
        activity.type === "status_changed" &&
        activity.description === "Запрос подтверждён и принят в работу",
    );

    expect(state).toBe(afterFirstConfirmation);
    expect(matchingRequests).toHaveLength(1);
    expect(confirmationEvents).toHaveLength(1);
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
