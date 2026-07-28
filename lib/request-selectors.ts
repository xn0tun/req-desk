import { isRequestOverdue } from "./sla";
import { canConfirmRequest } from "./request-rules";
import type { RFQRequest, RFQStatus } from "./types";

export function getEffectiveRequestStatus(
  request: RFQRequest,
  now: Date,
): RFQStatus {
  if (isRequestOverdue(request, now)) {
    return "overdue";
  }

  if (
    request.status === "needs_review" &&
    canConfirmRequest(request)
  ) {
    return "new";
  }

  return request.status;
}

export function isRequestUnassigned(request: RFQRequest): boolean {
  return (
    request.managerId === null &&
    request.status !== "completed" &&
    request.status !== "not_rfq"
  );
}

export function getRequestSubject(request: RFQRequest): string {
  const itemNames = request.items.flatMap((item) =>
    item.name === null ? [] : [item.name],
  );

  if (itemNames.length === 0) {
    return request.activities[0]?.description ?? "Без темы";
  }

  if (itemNames.length === 1) {
    return itemNames[0];
  }

  return `${itemNames[0]} и ещё ${itemNames.length - 1}`;
}

export function matchesRequestSearch(
  request: RFQRequest,
  query: string,
): boolean {
  const normalizedQuery = query.trim().toLocaleLowerCase("ru-RU");

  if (normalizedQuery.length === 0) {
    return true;
  }

  const searchableValues = [
    request.companyName,
    request.contactName,
    request.contactEmail,
    getRequestSubject(request),
    ...request.items.flatMap((item) => [
      item.name,
      item.sku,
      item.notes,
    ]),
  ];

  return searchableValues.some((value) =>
    value?.toLocaleLowerCase("ru-RU").includes(normalizedQuery),
  );
}
