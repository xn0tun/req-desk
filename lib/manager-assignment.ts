import type {
  Manager,
  RFQCategory,
  RFQRequest,
} from "./types";

export const AUTO_ASSIGNMENT_ACTIVITY_PREFIX = "Автоназначение: ";

export type AssignmentMatchedRule =
  | "manual_assignment_preserved"
  | "client_manager"
  | "category_least_loaded"
  | "no_match";

export type ManagerAssignmentResult = Readonly<{
  managerId: string | null;
  reason: string;
  matchedRule: AssignmentMatchedRule;
}>;

const categoryLabels = {
  corrugated_packaging: "Гофроупаковка",
  film: "Плёнка",
  adhesive_tape: "Клейкие ленты",
  protective_packaging: "Защитная упаковка",
  general_packaging: "Упаковочные материалы",
} satisfies Record<RFQCategory, string>;

const categoryMatchers: ReadonlyArray<
  Readonly<{
    category: RFQCategory;
    patterns: readonly string[];
  }>
> = [
  {
    category: "corrugated_packaging",
    patterns: ["короб", "гофро", "картон"],
  },
  {
    category: "film",
    patterns: ["плён", "плен"],
  },
  {
    category: "adhesive_tape",
    patterns: ["скотч", "клейк", "лента"],
  },
  {
    category: "protective_packaging",
    patterns: ["уголок", "защитн"],
  },
];

function isActiveRequest(request: RFQRequest): boolean {
  return request.status !== "completed" && request.status !== "not_rfq";
}

function compareIds(left: string, right: string): number {
  if (left === right) {
    return 0;
  }

  return left < right ? -1 : 1;
}

function getManagerLoad(
  managerId: string,
  requests: readonly RFQRequest[],
  excludedRequestId: string,
): number {
  return requests.filter(
    (request) =>
      request.id !== excludedRequestId &&
      request.managerId === managerId &&
      isActiveRequest(request),
  ).length;
}

function getClientManagerId(
  request: RFQRequest,
  requests: readonly RFQRequest[],
): string | null {
  if (request.companyName === null) {
    return null;
  }

  const previousRequest = requests
    .filter(
      (candidate) =>
        candidate.id !== request.id &&
        candidate.companyName === request.companyName &&
        candidate.managerId !== null,
    )
    .sort((left, right) => {
      const updatedDifference =
        new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime();

      return updatedDifference === 0
        ? compareIds(left.id, right.id)
        : updatedDifference;
    })[0];

  return previousRequest?.managerId ?? null;
}

export function getRequestCategory(request: RFQRequest): RFQCategory {
  const itemText = request.items
    .flatMap((item) => (item.name === null ? [] : [item.name]))
    .join(" ")
    .toLocaleLowerCase("ru-RU");
  const match = categoryMatchers.find(({ patterns }) =>
    patterns.some((pattern) => itemText.includes(pattern)),
  );

  return match?.category ?? "general_packaging";
}

export function assignManager(
  request: RFQRequest,
  requests: readonly RFQRequest[],
  managers: readonly Manager[],
): ManagerAssignmentResult {
  if (request.managerId !== null) {
    const manager = managers.find(
      (candidate) => candidate.id === request.managerId,
    );

    return {
      managerId: request.managerId,
      matchedRule: "manual_assignment_preserved",
      reason:
        manager === undefined
          ? "Сохранён выбранный вручную ответственный"
          : `Сохранён выбранный вручную менеджер «${manager.name}»`,
    };
  }

  const managerLoads = new Map(
    managers.map((manager) => [
      manager.id,
      getManagerLoad(manager.id, requests, request.id),
    ]),
  );
  const clientManagerId = getClientManagerId(request, requests);
  const clientManager = managers.find(
    (manager) => manager.id === clientManagerId,
  );

  if (
    clientManager !== undefined &&
    clientManager.active &&
    (managerLoads.get(clientManager.id) ?? 0) < clientManager.maxLoad
  ) {
    const currentLoad = managerLoads.get(clientManager.id) ?? 0;

    return {
      managerId: clientManager.id,
      matchedRule: "client_manager",
      reason: `Закреплён за клиентом, загрузка ${currentLoad} из ${clientManager.maxLoad}`,
    };
  }

  const category = getRequestCategory(request);
  const candidates = managers
    .filter(
      (manager) =>
        manager.active &&
        (managerLoads.get(manager.id) ?? 0) < manager.maxLoad &&
        manager.categories.includes(category),
    )
    .sort((left, right) => {
      const loadDifference =
        (managerLoads.get(left.id) ?? 0) - (managerLoads.get(right.id) ?? 0);

      return loadDifference === 0
        ? compareIds(left.id, right.id)
        : loadDifference;
    });
  const selected = candidates[0];

  if (selected === undefined) {
    return {
      managerId: null,
      matchedRule: "no_match",
      reason: `Нет доступного менеджера для категории «${categoryLabels[category]}»`,
    };
  }

  const currentLoad = managerLoads.get(selected.id) ?? 0;

  return {
    managerId: selected.id,
    matchedRule: "category_least_loaded",
    reason: `Категория «${categoryLabels[category]}», минимальная загрузка ${currentLoad} из ${selected.maxLoad}`,
  };
}
