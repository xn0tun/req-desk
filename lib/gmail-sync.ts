import { z } from "zod";

import {
  buildEmailRfqImport,
  extractRfqWithOpenRouter,
} from "./ai-rfq-parser";
import { parseGmailMessage } from "./gmail-message";
import {
  gmailSyncResultSchema,
  manualEmailInputSchema,
  manualRfqImportResultSchema,
  rfqExtractionSchema,
  rfqRequestSchema,
} from "./schemas";
import type {
  GmailSyncApiErrorCode,
  GmailSyncResult,
  ManualEmailInput,
  ManualRfqImportResult,
  MockEmail,
  RFQExtraction,
} from "./types";

const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GMAIL_API_BASE_URL = "https://gmail.googleapis.com/gmail/v1";
const RFQ_LABEL_NAME = "RFQ";
const GMAIL_MESSAGE_LIMIT = 10;
const AI_BODY_LIMIT = 20_000;

const oauthTokenResponseSchema = z
  .object({
    access_token: z.string().trim().min(1),
  })
  .passthrough();

const gmailLabelsResponseSchema = z
  .object({
    labels: z
      .array(
        z
          .object({
            id: z.string().trim().min(1),
            name: z.string().trim().min(1),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough();

const gmailMessageListResponseSchema = z
  .object({
    messages: z
      .array(
        z
          .object({
            id: z.string().trim().min(1),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough();

type GmailConfiguration = Readonly<{
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  userEmail: string;
}>;

type GmailSyncOptions = Readonly<{
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
  userEmail?: string;
  fetcher?: typeof fetch;
  analyze?: (input: ManualEmailInput) => Promise<RFQExtraction>;
  now?: () => Date;
}>;

type MessageImportOutcome =
  | Readonly<{
      imported: ManualRfqImportResult;
      errorCount: number;
    }>
  | Readonly<{
      imported: null;
      errorCount: 1;
    }>;

export class GmailSyncError extends Error {
  readonly code: GmailSyncApiErrorCode;

  constructor(code: GmailSyncApiErrorCode, message: string) {
    super(message);
    this.name = "GmailSyncError";
    this.code = code;
  }
}

function getConfiguredValue(
  optionValue: string | undefined,
  environmentValue: string | undefined,
): string {
  return (optionValue ?? environmentValue)?.trim() ?? "";
}

function getGmailConfiguration(options: GmailSyncOptions): GmailConfiguration {
  const configuration = {
    clientId: getConfiguredValue(
      options.clientId,
      process.env.GMAIL_CLIENT_ID,
    ),
    clientSecret: getConfiguredValue(
      options.clientSecret,
      process.env.GMAIL_CLIENT_SECRET,
    ),
    refreshToken: getConfiguredValue(
      options.refreshToken,
      process.env.GMAIL_REFRESH_TOKEN,
    ),
    userEmail: getConfiguredValue(
      options.userEmail,
      process.env.GMAIL_USER_EMAIL,
    ),
  };

  if (Object.values(configuration).some((value) => value.length === 0)) {
    throw new GmailSyncError(
      "MISSING_CONFIGURATION",
      "Gmail integration is not configured",
    );
  }

  return configuration;
}

async function parseJsonResponse(response: Response): Promise<unknown> {
  try {
    return JSON.parse(await response.text());
  } catch {
    throw new GmailSyncError(
      "GMAIL_UNAVAILABLE",
      "Gmail returned an unreadable response",
    );
  }
}

async function getAccessToken(
  configuration: GmailConfiguration,
  fetcher: typeof fetch,
): Promise<string> {
  let response: Response;

  try {
    response = await fetcher(GOOGLE_OAUTH_TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: configuration.clientId,
        client_secret: configuration.clientSecret,
        refresh_token: configuration.refreshToken,
        grant_type: "refresh_token",
      }),
      cache: "no-store",
    });
  } catch {
    throw new GmailSyncError(
      "AUTHENTICATION_FAILED",
      "Could not reach Google OAuth",
    );
  }

  if (!response.ok) {
    throw new GmailSyncError(
      "AUTHENTICATION_FAILED",
      "Google OAuth rejected the refresh token",
    );
  }

  let payload: unknown;

  try {
    payload = JSON.parse(await response.text());
  } catch {
    throw new GmailSyncError(
      "AUTHENTICATION_FAILED",
      "Google OAuth returned an unreadable response",
    );
  }

  const token = oauthTokenResponseSchema.safeParse(payload);

  if (!token.success) {
    throw new GmailSyncError(
      "AUTHENTICATION_FAILED",
      "Google OAuth did not return an access token",
    );
  }

  return token.data.access_token;
}

async function gmailGet(
  path: string,
  accessToken: string,
  fetcher: typeof fetch,
): Promise<unknown> {
  let response: Response;

  try {
    response = await fetcher(`${GMAIL_API_BASE_URL}${path}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    });
  } catch {
    throw new GmailSyncError(
      "GMAIL_UNAVAILABLE",
      "Could not reach the Gmail API",
    );
  }

  if (!response.ok) {
    throw new GmailSyncError(
      response.status === 401 || response.status === 403
        ? "AUTHENTICATION_FAILED"
        : "GMAIL_UNAVAILABLE",
      "Gmail API rejected the request",
    );
  }

  return parseJsonResponse(response);
}

async function getRfqLabelId(
  userPath: string,
  accessToken: string,
  fetcher: typeof fetch,
): Promise<string> {
  const payload = await gmailGet(
    `/users/${userPath}/labels`,
    accessToken,
    fetcher,
  );
  const labels = gmailLabelsResponseSchema.safeParse(payload);

  if (!labels.success) {
    throw new GmailSyncError(
      "GMAIL_UNAVAILABLE",
      "Gmail returned an invalid label list",
    );
  }

  const rfqLabel = labels.data.labels?.find(
    (label) => label.name === RFQ_LABEL_NAME,
  );

  if (rfqLabel === undefined) {
    throw new GmailSyncError(
      "LABEL_NOT_FOUND",
      "The RFQ label was not found",
    );
  }

  return rfqLabel.id;
}

async function listRfqMessageIds(
  userPath: string,
  labelId: string,
  accessToken: string,
  fetcher: typeof fetch,
): Promise<string[]> {
  const query = new URLSearchParams({
    maxResults: String(GMAIL_MESSAGE_LIMIT),
    labelIds: labelId,
  });
  const payload = await gmailGet(
    `/users/${userPath}/messages?${query.toString()}`,
    accessToken,
    fetcher,
  );
  const messageList = gmailMessageListResponseSchema.safeParse(payload);

  if (!messageList.success) {
    throw new GmailSyncError(
      "GMAIL_UNAVAILABLE",
      "Gmail returned an invalid message list",
    );
  }

  return (messageList.data.messages ?? []).map((message) => message.id);
}

async function getMessage(
  userPath: string,
  messageId: string,
  accessToken: string,
  fetcher: typeof fetch,
): Promise<MockEmail> {
  const query = new URLSearchParams({ format: "full" });
  const payload = await gmailGet(
    `/users/${userPath}/messages/${encodeURIComponent(messageId)}?${query.toString()}`,
    accessToken,
    fetcher,
  );

  return parseGmailMessage(payload);
}

function toAiInput(email: MockEmail): ManualEmailInput {
  return manualEmailInputSchema.parse({
    senderName: email.fromName.slice(0, 160),
    senderEmail: email.fromEmail,
    subject: email.subject.slice(0, 300),
    body:
      email.body.trim().length === 0
        ? "Текстовая MIME-часть письма отсутствует."
        : email.body.slice(0, AI_BODY_LIMIT),
  });
}

function getImportMetadata(
  email: MockEmail,
  input: ManualEmailInput,
  parsedDescription: string,
) {
  return {
    messageId: email.id,
    requestId: `rfq-gmail-${email.id}`,
    fixtureId: email.fixtureId,
    source: "gmail" as const,
    receivedAt: email.receivedAt,
    subject: email.subject,
    fromName: email.fromName,
    fromEmail: email.fromEmail,
    body: email.body,
    attachments: email.attachments,
    isSynthetic: false,
    createdDescription: "Запрос создан из письма Gmail с label RFQ",
    parsedDescription,
  };
}

function buildManualReviewImport(
  email: MockEmail,
  input: ManualEmailInput,
): ManualRfqImportResult {
  const extraction = rfqExtractionSchema.parse({
    companyName: null,
    contactName: email.fromName,
    contactEmail: email.fromEmail,
    subject: input.subject,
    items: [],
    missingFields: ["companyName", "items"],
    overallConfidence: "low",
  });
  const imported = buildEmailRfqImport(
    input,
    extraction,
    getImportMetadata(
      email,
      input,
      "AI-анализ не выполнен; письмо требует ручного разбора",
    ),
  );
  const request = rfqRequestSchema.parse({
    ...imported.result.request,
    issues: [
      {
        id: `issue-${imported.result.request.id}-ai-analysis`,
        fieldPath: "aiAnalysis",
        kind: "missing",
        message: "AI-анализ не выполнен — требуется ручной разбор",
        resolved: false,
      },
      ...imported.result.request.issues,
    ],
  });

  return manualRfqImportResultSchema.parse({
    ...imported,
    result: { request },
  });
}

async function importMessage(
  email: MockEmail,
  analyze: (input: ManualEmailInput) => Promise<RFQExtraction>,
): Promise<MessageImportOutcome> {
  const input = toAiInput(email);

  if (email.body.trim().length === 0) {
    return {
      imported: buildManualReviewImport(email, input),
      errorCount: 1,
    };
  }

  try {
    const extraction = await analyze(input);
    return {
      imported: buildEmailRfqImport(
        input,
        extraction,
        getImportMetadata(
          email,
          input,
          "Данные извлечены AI-парсером и проверены Zod",
        ),
      ),
      errorCount: 0,
    };
  } catch {
    return {
      imported: buildManualReviewImport(email, input),
      errorCount: 1,
    };
  }
}

export async function syncGmailRfq(
  knownMessageIds: readonly string[],
  options: GmailSyncOptions = {},
): Promise<GmailSyncResult> {
  const configuration = getGmailConfiguration(options);
  const fetcher = options.fetcher ?? fetch;
  const analyze = options.analyze ?? extractRfqWithOpenRouter;
  const now = options.now ?? (() => new Date());
  const accessToken = await getAccessToken(configuration, fetcher);
  const userPath = encodeURIComponent(configuration.userEmail);
  const labelId = await getRfqLabelId(userPath, accessToken, fetcher);
  const messageIds = await listRfqMessageIds(
    userPath,
    labelId,
    accessToken,
    fetcher,
  );
  const knownIds = new Set(knownMessageIds);
  const newMessageIds = messageIds.filter((messageId) => !knownIds.has(messageId));
  const outcomes = await Promise.all(
    newMessageIds.map(async (messageId): Promise<MessageImportOutcome> => {
      try {
        const email = await getMessage(
          userPath,
          messageId,
          accessToken,
          fetcher,
        );
        return importMessage(email, analyze);
      } catch {
        return {
          imported: null,
          errorCount: 1,
        };
      }
    }),
  );
  const imports = outcomes.flatMap((outcome) =>
    outcome.imported === null ? [] : [outcome.imported],
  );

  return gmailSyncResultSchema.parse({
    checkedAt: now().toISOString(),
    stats: {
      found: messageIds.length,
      imported: imports.length,
      skipped: messageIds.length - newMessageIds.length,
      errors: outcomes.reduce(
        (total, outcome) => total + outcome.errorCount,
        0,
      ),
    },
    imports,
  });
}
