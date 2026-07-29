import { describe, expect, it } from "vitest";

import {
  assignManager,
  getRequestCategory,
} from "../../lib/manager-assignment";
import {
  managerSchema,
  rfqRequestSchema,
} from "../../lib/schemas";
import type {
  Manager,
  RFQCategory,
  RFQRequest,
  RFQStatus,
} from "../../lib/types";
import { initialRequests } from "../../lib/fixtures/requests";

function makeManager(
  id: string,
  categories: readonly RFQCategory[],
  options?: Readonly<{
    active?: boolean;
    maxLoad?: number;
  }>,
): Manager {
  return managerSchema.parse({
    id,
    name: `Менеджер ${id}`,
    initials: id.slice(-2).toUpperCase(),
    active: options?.active ?? true,
    categories,
    maxLoad: options?.maxLoad ?? 3,
  });
}

function makeRequest(
  overrides?: Partial<RFQRequest>,
): RFQRequest {
  return rfqRequestSchema.parse({
    ...initialRequests[0],
    id: "rfq-assignment-target",
    sourceMessageId: "message-assignment-target",
    companyName: "ООО «Тестовый клиент»",
    managerId: null,
    status: "needs_review",
    items: [
      {
        ...initialRequests[0]?.items[0],
        id: "rfq-assignment-target-item",
        name: "Гофрокороб 400×300×200",
      },
    ],
    activities: [],
    ...overrides,
  });
}

function makeAssignedRequest(
  id: string,
  managerId: string,
  options?: Readonly<{
    companyName?: string;
    status?: RFQStatus;
    updatedAt?: string;
  }>,
): RFQRequest {
  return makeRequest({
    id,
    companyName: options?.companyName ?? `ООО «Клиент ${id}»`,
    managerId,
    status: options?.status ?? "in_progress",
    updatedAt: options?.updatedAt ?? "2026-07-27T08:30:00+03:00",
  });
}

describe("assignManager", () => {
  it("выбирает закреплённого менеджера клиента первым", () => {
    const managers = [
      makeManager("manager-a", ["corrugated_packaging"]),
      makeManager("manager-b", ["film"]),
    ];
    const request = makeRequest();
    const previous = makeAssignedRequest("rfq-client-history", "manager-b", {
      companyName: request.companyName ?? undefined,
    });

    expect(assignManager(request, [previous], managers)).toMatchObject({
      managerId: "manager-b",
      matchedRule: "client_manager",
    });
  });

  it("подбирает активного менеджера по категории", () => {
    const request = makeRequest({
      items: [
        {
          ...makeRequest().items[0],
          name: "Стрейч-плёнка 500 мм",
        },
      ],
    });
    const managers = [
      makeManager("manager-boxes", ["corrugated_packaging"]),
      makeManager("manager-film", ["film"]),
    ];

    expect(getRequestCategory(request)).toBe("film");
    expect(assignManager(request, [], managers)).toMatchObject({
      managerId: "manager-film",
      matchedRule: "category_least_loaded",
    });
  });

  it("исключает неактивного менеджера", () => {
    const managers = [
      makeManager("manager-a", ["corrugated_packaging"], { active: false }),
      makeManager("manager-b", ["corrugated_packaging"]),
    ];

    expect(assignManager(makeRequest(), [], managers)).toMatchObject({
      managerId: "manager-b",
      matchedRule: "category_least_loaded",
    });
  });

  it("исключает менеджера с загрузкой на лимите", () => {
    const managers = [
      makeManager("manager-a", ["corrugated_packaging"], { maxLoad: 1 }),
      makeManager("manager-b", ["corrugated_packaging"]),
    ];
    const requests = [makeAssignedRequest("rfq-loaded", "manager-a")];

    expect(assignManager(makeRequest(), requests, managers)).toMatchObject({
      managerId: "manager-b",
      matchedRule: "category_least_loaded",
    });
  });

  it("выбирает менеджера с минимальной текущей загрузкой", () => {
    const managers = [
      makeManager("manager-a", ["corrugated_packaging"]),
      makeManager("manager-b", ["corrugated_packaging"]),
    ];
    const requests = [makeAssignedRequest("rfq-loaded", "manager-a")];

    expect(assignManager(makeRequest(), requests, managers)).toMatchObject({
      managerId: "manager-b",
      matchedRule: "category_least_loaded",
    });
  });

  it("использует стабильный tie-break по id", () => {
    const managers = [
      makeManager("manager-b", ["corrugated_packaging"]),
      makeManager("manager-a", ["corrugated_packaging"]),
    ];

    expect(assignManager(makeRequest(), [], managers)).toMatchObject({
      managerId: "manager-a",
      matchedRule: "category_least_loaded",
    });
  });

  it("возвращает null, когда подходящего менеджера нет", () => {
    const managers = [
      makeManager("manager-film", ["film"]),
      makeManager("manager-inactive", ["corrugated_packaging"], {
        active: false,
      }),
    ];

    expect(assignManager(makeRequest(), [], managers)).toMatchObject({
      managerId: null,
      matchedRule: "no_match",
    });
  });

  it("сохраняет выбранного вручную менеджера", () => {
    const managers = [
      makeManager("manager-manual", ["film"], {
        active: false,
        maxLoad: 1,
      }),
    ];
    const request = makeRequest({ managerId: "manager-manual" });

    expect(assignManager(request, [], managers)).toMatchObject({
      managerId: "manager-manual",
      matchedRule: "manual_assignment_preserved",
    });
  });
});
