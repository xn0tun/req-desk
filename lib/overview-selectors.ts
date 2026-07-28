import { getEffectiveRequestStatus, isRequestUnassigned } from "./request-selectors";
import { getMissingFields, hasNextStep } from "./request-rules";
import { isRequestOverdue } from "./sla";
import type { RFQRequest, RFQStatus } from "./types";

const WEEK_DURATION_MS = 7 * 24 * 60 * 60 * 1_000;
const SOURCE_FIELD_COUNT = 6;

const STATUS_ORDER: readonly RFQStatus[] = [
  "new",
  "needs_review",
  "in_progress",
  "waiting_for_customer",
  "overdue",
  "completed",
  "not_rfq",
];

function isActive(request: RFQRequest): boolean {
  return request.status !== "completed" && request.status !== "not_rfq";
}

function isRfq(request: RFQRequest): boolean {
  return request.status !== "not_rfq";
}

function getFirstAssignmentTime(request: RFQRequest): number | null {
  const receivedAt = new Date(request.receivedAt).getTime();
  const assignment = request.activities
    .filter(
      (activity) =>
        activity.type === "assigned" && activity.actorManagerId !== null,
    )
    .map((activity) => new Date(activity.createdAt).getTime())
    .filter((createdAt) => createdAt >= receivedAt)
    .toSorted((left, right) => left - right)[0];

  return assignment === undefined ? null : assignment - receivedAt;
}

export function getRequestCompletenessPercent(
  request: RFQRequest,
): number {
  if (!isRfq(request)) {
    return 0;
  }

  const missingCount = getMissingFields(request).length;
  return Math.round(
    ((SOURCE_FIELD_COUNT - missingCount) / SOURCE_FIELD_COUNT) * 100,
  );
}

export type StatusDistributionEntry = Readonly<{
  status: RFQStatus;
  count: number;
}>;

export type OverviewData = Readonly<{
  unassigned: readonly RFQRequest[];
  overdue: readonly RFQRequest[];
  withoutNextStep: readonly RFQRequest[];
  distribution: readonly StatusDistributionEntry[];
}>;

export type OverdueRequestEntry = Readonly<{
  request: RFQRequest;
  overdueMs: number;
}>;

export type CompletenessEntry = Readonly<{
  request: RFQRequest;
  percent: number;
}>;

export type AnalyticsData = Readonly<{
  requestsThisWeek: number;
  averageAssignmentMinutes: number | null;
  unassigned: number;
  overdue: number;
  withoutFollowUp: number;
  averageCompletenessPercent: number;
  completeness: readonly CompletenessEntry[];
}>;

export function getOverviewData(
  requests: readonly RFQRequest[],
  now: Date,
): OverviewData {
  const active = requests.filter(isActive);

  return {
    unassigned: active.filter(isRequestUnassigned),
    overdue: active.filter((request) => isRequestOverdue(request, now)),
    withoutNextStep: active.filter((request) => !hasNextStep(request)),
    distribution: STATUS_ORDER.map((status) => ({
      status,
      count: requests.filter(
        (request) => getEffectiveRequestStatus(request, now) === status,
      ).length,
    })).filter((entry) => entry.count > 0),
  };
}

export function getOverdueRequests(
  requests: readonly RFQRequest[],
  now: Date,
): readonly OverdueRequestEntry[] {
  const nowMs = now.getTime();

  return requests
    .filter((request) => isActive(request) && isRequestOverdue(request, now))
    .map((request) => ({
      request,
      overdueMs:
        nowMs - new Date(request.responseDeadline ?? request.receivedAt).getTime(),
    }))
    .toSorted((left, right) => right.overdueMs - left.overdueMs);
}

export function getAnalyticsData(
  requests: readonly RFQRequest[],
  now: Date,
): AnalyticsData {
  const nowMs = now.getTime();
  const weekStartedAt = nowMs - WEEK_DURATION_MS;
  const active = requests.filter(isActive);
  const rfqRequests = requests.filter(isRfq);
  const assignmentDurations = rfqRequests
    .map(getFirstAssignmentTime)
    .filter((duration): duration is number => duration !== null);
  const completeness = active
    .map((request) => ({
      request,
      percent: getRequestCompletenessPercent(request),
    }))
    .toSorted(
      (left, right) =>
        new Date(right.request.receivedAt).getTime() -
        new Date(left.request.receivedAt).getTime(),
    );
  const averageCompletenessPercent =
    completeness.length === 0
      ? 0
      : Math.round(
          completeness.reduce((total, entry) => total + entry.percent, 0) /
            completeness.length,
        );

  return {
    requestsThisWeek: rfqRequests.filter((request) => {
      const receivedAt = new Date(request.receivedAt).getTime();
      return receivedAt >= weekStartedAt && receivedAt <= nowMs;
    }).length,
    averageAssignmentMinutes:
      assignmentDurations.length === 0
        ? null
        : Math.round(
            assignmentDurations.reduce(
              (total, duration) => total + duration,
              0,
            ) /
              assignmentDurations.length /
              60_000,
          ),
    unassigned: active.filter(isRequestUnassigned).length,
    overdue: active.filter((request) => isRequestOverdue(request, now)).length,
    withoutFollowUp: active.filter((request) => !hasNextStep(request)).length,
    averageCompletenessPercent,
    completeness,
  };
}
