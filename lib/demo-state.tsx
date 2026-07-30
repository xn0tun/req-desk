"use client";

import {
  createContext,
  useContext,
  useMemo,
  useReducer,
  type Dispatch,
  type ReactNode,
} from "react";

import { DEMO_NOW } from "./demo-clock";
import { seedRequestEmails } from "./fixtures/emails";
import { demoManagers } from "./fixtures/managers";
import { initialRequests } from "./fixtures/requests";
import {
  assignManager,
  AUTO_ASSIGNMENT_ACTIVITY_PREFIX,
  type ManagerAssignmentResult,
} from "./manager-assignment";
import { canConfirmRequest } from "./request-rules";
import {
  clarificationDraftSchema,
  demoStateSchema,
  mockEmailSchema,
  rfqRequestSchema,
} from "./schemas";
import type {
  ActivityType,
  ClarificationDraft,
  DemoState,
  MockEmail,
  RFQRequest,
} from "./types";

type ActivityInput = Readonly<{
  type: ActivityType;
  description: string;
  actorManagerId: string | null;
}>;

export type DemoAction =
  | Readonly<{
      type: "import_request";
      request: RFQRequest;
      email: MockEmail;
    }>
  | Readonly<{
      type: "save_request";
      request: RFQRequest;
      activity?: ActivityInput;
    }>
  | Readonly<{
      type: "confirm_request";
      request: RFQRequest;
      assignmentResult?: ManagerAssignmentResult;
    }>
  | Readonly<{
      type: "save_draft";
      draft: ClarificationDraft;
    }>
  | Readonly<{
      type: "schedule_follow_up";
      requestId: string;
      followUpAt: string;
      note: string;
    }>
  | Readonly<{ type: "reset" }>;

type DemoContextValue = Readonly<{
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
}>;

const DemoContext = createContext<DemoContextValue | null>(null);

export function createInitialDemoState(): DemoState {
  return demoStateSchema.parse({
    requests: initialRequests,
    emails: seedRequestEmails,
    managers: demoManagers,
    drafts: [],
  });
}

function appendActivity(
  request: RFQRequest,
  activity: ActivityInput,
): RFQRequest {
  return rfqRequestSchema.parse({
    ...request,
    updatedAt: DEMO_NOW,
    activities: [
      ...request.activities,
      {
        id: `activity-${request.id}-${request.activities.length + 1}`,
        type: activity.type,
        createdAt: DEMO_NOW,
        description: activity.description,
        actorManagerId: activity.actorManagerId,
      },
    ],
  });
}

function replaceRequest(
  state: DemoState,
  request: RFQRequest,
): DemoState {
  const parsedRequest = rfqRequestSchema.parse(request);

  return demoStateSchema.parse({
    ...state,
    requests: state.requests.map((candidate) =>
      candidate.id === parsedRequest.id ? parsedRequest : candidate,
    ),
  });
}

function upsertRequest(
  state: DemoState,
  request: RFQRequest,
): DemoState {
  const parsedRequest = rfqRequestSchema.parse(request);
  const requestExists = state.requests.some(
    (candidate) => candidate.id === parsedRequest.id,
  );

  return demoStateSchema.parse({
    ...state,
    requests: requestExists
      ? state.requests.map((candidate) =>
          candidate.id === parsedRequest.id ? parsedRequest : candidate,
        )
      : [parsedRequest, ...state.requests],
  });
}

function isConfirmedRequest(request: RFQRequest): boolean {
  return (
    request.status === "in_progress" ||
    request.status === "waiting_for_customer" ||
    request.status === "completed"
  );
}

export function demoReducer(
  state: DemoState,
  action: DemoAction,
): DemoState {
  switch (action.type) {
    case "import_request": {
      const request = rfqRequestSchema.parse(action.request);
      const email = mockEmailSchema.parse(action.email);
      const hasRequest = state.requests.some(
        (candidate) =>
          candidate.id === request.id ||
          (request.sourceMessageId !== null &&
            candidate.sourceMessageId === request.sourceMessageId),
      );
      const hasEmail = state.emails.some(
        (candidate) => candidate.id === email.id,
      );

      if (hasRequest || hasEmail) {
        return state;
      }

      return demoStateSchema.parse({
        ...state,
        requests: [request, ...state.requests],
        emails: [email, ...state.emails],
      });
    }

    case "save_request": {
      const request = rfqRequestSchema.parse(action.request);
      return replaceRequest(
        state,
        action.activity === undefined
          ? request
          : appendActivity(request, action.activity),
      );
    }

    case "confirm_request": {
      const request = rfqRequestSchema.parse(action.request);
      const existingRequest = state.requests.find(
        (candidate) => candidate.id === request.id,
      );

      if (
        existingRequest !== undefined &&
        isConfirmedRequest(existingRequest)
      ) {
        return state;
      }

      const assignment =
        action.assignmentResult ??
        assignManager(request, state.requests, state.managers);
      let requestToConfirm = rfqRequestSchema.parse({
        ...request,
        managerId: request.managerId ?? assignment.managerId,
      });

      if (!canConfirmRequest(requestToConfirm)) {
        return state;
      }

      if (
        assignment.matchedRule !== "manual_assignment_preserved"
      ) {
        requestToConfirm = appendActivity(requestToConfirm, {
          type: "assigned",
          description: `${AUTO_ASSIGNMENT_ACTIVITY_PREFIX}${assignment.reason}`,
          actorManagerId: assignment.managerId,
        });
      }

      return upsertRequest(
        state,
        appendActivity(
          rfqRequestSchema.parse({
            ...requestToConfirm,
            status: "in_progress",
            updatedAt: DEMO_NOW,
          }),
          {
            type: "status_changed",
            description: "Запрос подтверждён и принят в работу",
            actorManagerId: requestToConfirm.managerId,
          },
        ),
      );
    }

    case "save_draft": {
      const draft = clarificationDraftSchema.parse(action.draft);
      const existing = state.drafts.find(
        (candidate) => candidate.requestId === draft.requestId,
      );
      let nextState = demoStateSchema.parse({
        ...state,
        drafts: existing
          ? state.drafts.map((candidate) =>
              candidate.requestId === draft.requestId ? draft : candidate,
            )
          : [...state.drafts, draft],
      });

      if (existing === undefined) {
        const request = nextState.requests.find(
          (candidate) => candidate.id === draft.requestId,
        );

        if (request !== undefined) {
          nextState = replaceRequest(
            nextState,
            appendActivity(request, {
              type: "draft_created",
              description: "Создан локальный черновик уточнения",
              actorManagerId: request.managerId,
            }),
          );
        }
      }

      return nextState;
    }

    case "schedule_follow_up": {
      const request = state.requests.find(
        (candidate) => candidate.id === action.requestId,
      );
      const note = action.note.trim();

      if (request === undefined || note.length === 0) {
        return state;
      }

      const nextRequest = rfqRequestSchema.safeParse({
        ...request,
        nextFollowUpAt: action.followUpAt,
        nextFollowUpNote: note,
        updatedAt: DEMO_NOW,
      });

      if (!nextRequest.success) {
        return state;
      }

      return replaceRequest(
        state,
        appendActivity(nextRequest.data, {
          type: "follow_up_scheduled",
          description: "Запланирован следующий контакт с клиентом",
          actorManagerId: request.managerId,
        }),
      );
    }

    case "reset":
      return createInitialDemoState();
  }
}

export function DemoProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [state, dispatch] = useReducer(
    demoReducer,
    undefined,
    createInitialDemoState,
  );
  const value = useMemo(() => ({ state, dispatch }), [state]);

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemoState(): DemoContextValue {
  const context = useContext(DemoContext);

  if (context === null) {
    throw new Error("useDemoState must be used inside DemoProvider");
  }

  return context;
}
