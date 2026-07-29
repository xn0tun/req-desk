import { getCalendarDateKey } from "./date-format";
import { slaStateLabels } from "./labels";
import { slaResultSchema } from "./schemas";
import type { RFQRequest, SlaResult } from "./types";

export const DEFAULT_SLA_TIME_ZONE = "Europe/Minsk";

function assertValidDate(value: Date, name: string): void {
  if (Number.isNaN(value.getTime())) {
    throw new RangeError(`${name} must be a valid Date`);
  }
}

export function isRequestOverdue(
  request: RFQRequest,
  now: Date,
): boolean {
  assertValidDate(now, "now");

  if (
    request.status === "completed" ||
    request.status === "not_rfq" ||
    request.responseDeadline === null
  ) {
    return false;
  }

  const deadline = new Date(request.responseDeadline);
  assertValidDate(deadline, "responseDeadline");

  return deadline.getTime() < now.getTime();
}

export function getSla(
  request: RFQRequest,
  now: Date,
  timeZone = DEFAULT_SLA_TIME_ZONE,
): SlaResult {
  assertValidDate(now, "now");

  if (request.status === "not_rfq") {
    return slaResultSchema.parse({
      state: "not_applicable",
      label: slaStateLabels.not_applicable,
    });
  }

  if (request.status === "completed") {
    return slaResultSchema.parse({
      state: "completed",
      label: slaStateLabels.completed,
    });
  }

  if (request.responseDeadline === null) {
    return slaResultSchema.parse({
      state: "not_set",
      label: slaStateLabels.not_set,
    });
  }

  const deadline = new Date(request.responseDeadline);
  assertValidDate(deadline, "responseDeadline");

  if (isRequestOverdue(request, now)) {
    return slaResultSchema.parse({
      state: "overdue",
      label: slaStateLabels.overdue,
    });
  }

  const isDueToday =
    getCalendarDateKey(deadline, timeZone) ===
    getCalendarDateKey(now, timeZone);

  const state = isDueToday ? "due_today" : "on_track";

  return slaResultSchema.parse({
    state,
    label: slaStateLabels[state],
  });
}
