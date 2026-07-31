import { z } from "zod";

const idSchema = z.string().trim().min(1);
const requiredTextSchema = z.string().trim().min(1);
const nullableTextSchema = requiredTextSchema.nullable();
const nullableDateTimeSchema = z.string().datetime({ offset: true }).nullable();
export const nullableContactEmailSchema = z.string().email().nullable();

export const rfqStatusSchema = z.enum([
  "new",
  "needs_review",
  "in_progress",
  "waiting_for_customer",
  "overdue",
  "completed",
  "not_rfq",
]);

export const rfqUnitSchema = z.enum([
  "piece",
  "roll",
  "package",
  "meter",
  "kilogram",
  "set",
]);

export const confidenceSchema = z.enum(["high", "medium", "low"]);
export const emailSourceSchema = z.enum(["fixture", "manual", "gmail"]);

export const rfqCategorySchema = z.enum([
  "corrugated_packaging",
  "film",
  "adhesive_tape",
  "protective_packaging",
  "general_packaging",
]);

export const activityTypeSchema = z.enum([
  "created",
  "parsed",
  "field_updated",
  "assigned",
  "deadline_set",
  "status_changed",
  "draft_created",
  "follow_up_scheduled",
]);

export const parsingIssueSchema = z
  .object({
    id: idSchema,
    fieldPath: requiredTextSchema,
    kind: z.enum(["missing", "uncertain"]),
    message: requiredTextSchema,
    resolved: z.boolean(),
  })
  .strict();

export const activityLogEntrySchema = z
  .object({
    id: idSchema,
    type: activityTypeSchema,
    createdAt: z.string().datetime({ offset: true }),
    description: requiredTextSchema,
    actorManagerId: idSchema.nullable(),
  })
  .strict();

export const rfqItemSchema = z
  .object({
    id: idSchema,
    name: nullableTextSchema,
    sku: nullableTextSchema,
    quantity: z.number().positive().nullable(),
    unit: rfqUnitSchema.nullable(),
    notes: nullableTextSchema,
    confidence: confidenceSchema,
  })
  .strict();

export const managerSchema = z
  .object({
    id: idSchema,
    name: requiredTextSchema,
    initials: z.string().trim().min(2).max(3),
    active: z.boolean(),
    categories: z.array(rfqCategorySchema).min(1),
    maxLoad: z.number().int().positive(),
  })
  .strict();

export const rfqRequestSchema = z
  .object({
    id: idSchema,
    sourceMessageId: idSchema.nullable(),
    companyName: nullableTextSchema,
    contactName: nullableTextSchema,
    contactEmail: nullableContactEmailSchema,
    contactPhone: nullableTextSchema,
    items: z.array(rfqItemSchema),
    overallConfidence: confidenceSchema.nullable(),
    deliveryDeadline: nullableTextSchema,
    deliveryAddress: nullableTextSchema,
    status: rfqStatusSchema,
    managerId: idSchema.nullable(),
    receivedAt: z.string().datetime({ offset: true }),
    responseDeadline: nullableDateTimeSchema,
    nextFollowUpAt: nullableDateTimeSchema,
    nextFollowUpNote: nullableTextSchema,
    issues: z.array(parsingIssueSchema),
    activities: z.array(activityLogEntrySchema),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict()
  .superRefine((request, context) => {
    const followUpDateMissing = request.nextFollowUpAt === null;
    const followUpNoteMissing = request.nextFollowUpNote === null;

    if (followUpDateMissing !== followUpNoteMissing) {
      context.addIssue({
        code: "custom",
        message: "Дата и описание follow-up должны быть заполнены вместе",
        path: ["nextFollowUpAt"],
      });
    }

    if (request.status === "overdue" && request.responseDeadline === null) {
      context.addIssue({
        code: "custom",
        message: "Просроченный запрос должен иметь deadline ответа",
        path: ["responseDeadline"],
      });
    }
  });

export const mockAttachmentSchema = z
  .object({
    id: idSchema,
    name: requiredTextSchema,
    kind: z.enum(["pdf", "spreadsheet", "file"]),
    mimeType: requiredTextSchema,
  })
  .strict();

export const mockEmailSchema = z
  .object({
    id: idSchema,
    fixtureId: idSchema,
    source: emailSourceSchema,
    subject: requiredTextSchema,
    fromName: requiredTextSchema,
    fromEmail: z.string().email(),
    receivedAt: z.string().datetime({ offset: true }),
    body: z.string(),
    attachments: z.array(mockAttachmentSchema),
    isSynthetic: z.boolean(),
  })
  .strict();

export const manualEmailInputSchema = z
  .object({
    senderName: z.string().trim().min(1).max(160),
    senderEmail: z.string().trim().email().max(320),
    subject: z.string().trim().min(1).max(300),
    body: z.string().trim().min(1).max(20_000),
  })
  .strict();

export const rfqExtractionMissingFieldSchema = z.enum([
  "companyName",
  "contactName",
  "contactEmail",
  "items",
  "items.name",
  "items.quantity",
  "items.unit",
  "items.article",
  "items.specification",
]);

export const rfqExtractionItemSchema = z
  .object({
    name: nullableTextSchema,
    quantity: z.number().positive().nullable(),
    unit: rfqUnitSchema.nullable(),
    article: nullableTextSchema,
    specification: nullableTextSchema,
    confidence: confidenceSchema,
  })
  .strict();

export const rfqExtractionSchema = z
  .object({
    companyName: nullableTextSchema,
    contactName: nullableTextSchema,
    contactEmail: nullableContactEmailSchema,
    subject: requiredTextSchema,
    items: z.array(rfqExtractionItemSchema),
    missingFields: z.array(rfqExtractionMissingFieldSchema),
    overallConfidence: confidenceSchema,
  })
  .strict();

export const gmailClassificationSchema = z.enum([
  "rfq",
  "not_rfq",
  "uncertain",
]);

const gmailClassificationReasonSchema = requiredTextSchema.max(300);

export const gmailEmailAnalysisSchema = z
  .object({
    classification: gmailClassificationSchema,
    reason: gmailClassificationReasonSchema,
    extraction: rfqExtractionSchema.nullable(),
  })
  .strict()
  .superRefine((analysis, context) => {
    const extractionMustBeNull = analysis.classification === "not_rfq";

    if (extractionMustBeNull !== (analysis.extraction === null)) {
      context.addIssue({
        code: "custom",
        message:
          "not_rfq требует null extraction, а rfq/uncertain требуют extraction",
        path: ["extraction"],
      });
    }
  });

export const missingFieldCodeSchema = z.enum([
  "company_name",
  "contact_name",
  "contact_email",
  "items",
  "delivery_deadline",
  "delivery_address",
  "manager",
  "response_deadline",
]);

export const missingFieldSchema = z
  .object({
    code: missingFieldCodeSchema,
    label: requiredTextSchema,
  })
  .strict();

export const rfqParseResultSchema = z
  .object({
    request: rfqRequestSchema,
  })
  .strict();

export const manualRfqImportResultSchema = z
  .object({
    email: mockEmailSchema,
    result: rfqParseResultSchema,
  })
  .strict();

export const rfqParseApiErrorCodeSchema = z.enum([
  "INVALID_INPUT",
  "MISSING_CONFIGURATION",
  "PROVIDER_ERROR",
  "INVALID_PROVIDER_RESPONSE",
  "TIMEOUT",
  "INTERNAL_ERROR",
]);

export const rfqParseApiErrorSchema = z
  .object({
    error: z
      .object({
        code: rfqParseApiErrorCodeSchema,
        message: requiredTextSchema,
      })
      .strict(),
  })
  .strict();

export const gmailSyncInputSchema = z
  .object({
    knownMessageIds: z.array(idSchema).max(500),
  })
  .strict();

export const gmailSyncStatsSchema = z
  .object({
    checked: z.number().int().nonnegative(),
    rfq: z.number().int().nonnegative(),
    notRfq: z.number().int().nonnegative(),
    uncertain: z.number().int().nonnegative(),
    duplicates: z.number().int().nonnegative(),
    errors: z.number().int().nonnegative(),
  })
  .strict();

export const gmailReviewCandidateSchema = z
  .object({
    messageId: idSchema,
    reason: gmailClassificationReasonSchema,
    email: mockEmailSchema,
    proposedImport: manualRfqImportResultSchema,
  })
  .strict()
  .superRefine((candidate, context) => {
    const ids = [
      candidate.email.id,
      candidate.proposedImport.email.id,
      candidate.proposedImport.result.request.sourceMessageId,
    ];

    if (ids.some((id) => id !== candidate.messageId)) {
      context.addIssue({
        code: "custom",
        message: "Все uncertain-ссылки должны использовать один Gmail message ID",
        path: ["messageId"],
      });
    }
  });

export const gmailSyncResultSchema = z
  .object({
    checkedAt: z.string().datetime({ offset: true }),
    stats: gmailSyncStatsSchema,
    imports: z.array(manualRfqImportResultSchema),
    reviewCandidates: z.array(gmailReviewCandidateSchema),
    processedMessageIds: z.array(idSchema),
  })
  .strict();

export const gmailSyncApiErrorCodeSchema = z.enum([
  "INVALID_INPUT",
  "MISSING_CONFIGURATION",
  "AUTHENTICATION_FAILED",
  "GMAIL_UNAVAILABLE",
  "INTERNAL_ERROR",
]);

export const gmailSyncApiErrorSchema = z
  .object({
    error: z
      .object({
        code: gmailSyncApiErrorCodeSchema,
        message: requiredTextSchema,
      })
      .strict(),
  })
  .strict();

export const slaStateSchema = z.enum([
  "on_track",
  "due_today",
  "overdue",
  "completed",
  "not_set",
  "not_applicable",
]);

export const slaResultSchema = z
  .object({
    state: slaStateSchema,
    label: requiredTextSchema,
  })
  .strict();

export const clarificationDraftSchema = z
  .object({
    requestId: idSchema,
    text: requiredTextSchema,
    generatedAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const demoStateSchema = z
  .object({
    requests: z.array(rfqRequestSchema),
    emails: z.array(mockEmailSchema),
    managers: z.array(managerSchema),
    drafts: z.array(clarificationDraftSchema),
    gmailReviewCandidates: z.array(gmailReviewCandidateSchema),
    processedGmailMessageIds: z.array(idSchema),
    lastGmailSyncStats: gmailSyncStatsSchema.nullable(),
  })
  .strict();
