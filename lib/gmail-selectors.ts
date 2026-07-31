import type { DemoState, GmailSyncStats } from "./types";

export type GmailFlowCounters = Readonly<{
  requiresReview: number;
  lastSync: GmailSyncStats | null;
}>;

export function getGmailFlowCounters(state: DemoState): GmailFlowCounters {
  const requiresReview = state.gmailReviewCandidates.length;

  return {
    requiresReview,
    lastSync:
      state.lastGmailSyncStats === null
        ? null
        : {
            ...state.lastGmailSyncStats,
            uncertain: requiresReview,
          },
  };
}
