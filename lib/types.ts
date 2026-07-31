import { z } from "zod";

import {
  activityLogEntrySchema,
  activityTypeSchema,
  clarificationDraftSchema,
  confidenceSchema,
  demoStateSchema,
  emailSourceSchema,
  gmailClassificationSchema,
  gmailEmailAnalysisSchema,
  gmailReviewCandidateSchema,
  gmailSyncApiErrorCodeSchema,
  gmailSyncApiErrorSchema,
  gmailSyncInputSchema,
  gmailSyncResultSchema,
  gmailSyncStatsSchema,
  managerSchema,
  manualEmailInputSchema,
  manualRfqImportResultSchema,
  missingFieldCodeSchema,
  missingFieldSchema,
  mockAttachmentSchema,
  mockEmailSchema,
  parsingIssueSchema,
  rfqCategorySchema,
  rfqItemSchema,
  rfqExtractionItemSchema,
  rfqExtractionMissingFieldSchema,
  rfqExtractionSchema,
  rfqParseApiErrorCodeSchema,
  rfqParseApiErrorSchema,
  rfqParseResultSchema,
  rfqRequestSchema,
  rfqStatusSchema,
  rfqUnitSchema,
  slaResultSchema,
  slaStateSchema,
} from "./schemas";

export type RFQStatus = z.infer<typeof rfqStatusSchema>;
export type RFQUnit = z.infer<typeof rfqUnitSchema>;
export type Confidence = z.infer<typeof confidenceSchema>;
export type EmailSource = z.infer<typeof emailSourceSchema>;
export type RFQCategory = z.infer<typeof rfqCategorySchema>;
export type ActivityType = z.infer<typeof activityTypeSchema>;
export type ParsingIssue = z.infer<typeof parsingIssueSchema>;
export type ActivityLogEntry = z.infer<typeof activityLogEntrySchema>;
export type RFQItem = z.infer<typeof rfqItemSchema>;
export type Manager = z.infer<typeof managerSchema>;
export type RFQRequest = z.infer<typeof rfqRequestSchema>;
export type MockAttachment = z.infer<typeof mockAttachmentSchema>;
export type MockEmail = z.infer<typeof mockEmailSchema>;
export type ManualEmailInput = z.infer<typeof manualEmailInputSchema>;
export type RFQExtractionMissingField = z.infer<
  typeof rfqExtractionMissingFieldSchema
>;
export type RFQExtractionItem = z.infer<typeof rfqExtractionItemSchema>;
export type RFQExtraction = z.infer<typeof rfqExtractionSchema>;
export type MissingFieldCode = z.infer<typeof missingFieldCodeSchema>;
export type MissingField = z.infer<typeof missingFieldSchema>;
export type RFQParseResult = z.infer<typeof rfqParseResultSchema>;
export type ManualRfqImportResult = z.infer<
  typeof manualRfqImportResultSchema
>;
export type GmailClassification = z.infer<typeof gmailClassificationSchema>;
export type GmailEmailAnalysis = z.infer<typeof gmailEmailAnalysisSchema>;
export type GmailReviewCandidate = z.infer<
  typeof gmailReviewCandidateSchema
>;
export type RfqParseApiErrorCode = z.infer<
  typeof rfqParseApiErrorCodeSchema
>;
export type RfqParseApiError = z.infer<typeof rfqParseApiErrorSchema>;
export type GmailSyncInput = z.infer<typeof gmailSyncInputSchema>;
export type GmailSyncStats = z.infer<typeof gmailSyncStatsSchema>;
export type GmailSyncResult = z.infer<typeof gmailSyncResultSchema>;
export type GmailSyncApiErrorCode = z.infer<
  typeof gmailSyncApiErrorCodeSchema
>;
export type GmailSyncApiError = z.infer<typeof gmailSyncApiErrorSchema>;
export type SlaState = z.infer<typeof slaStateSchema>;
export type SlaResult = z.infer<typeof slaResultSchema>;
export type ClarificationDraft = z.infer<typeof clarificationDraftSchema>;
export type DemoState = z.infer<typeof demoStateSchema>;
