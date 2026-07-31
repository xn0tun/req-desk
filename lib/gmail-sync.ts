import { z } from "zod";

import {
  analyzeGmailEmailWithOpenRouter,
  buildEmailRfqImport,
} from "./ai-rfq-parser";
import { parseGmailMessage } from "./gmail-message";
import {
  gmailEmailAnalysisSchema,
  gmailSyncResultSchema,
  manualEmailInputSchema,
} from "./schemas";
import type {
  GmailEmailAnalysis,
  GmailSyncApiErrorCode,
  GmailSyncResult,
  ManualEmailInput,
  ManualRfqImportResult,
  MockEmail,
  RFQExtraction,
} from "./types";

const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GMAIL_API_BASE_URL = "https://gmail.googleapis.com/gmail/v1";
const GMAIL_MESSAGE_LIMIT = 20;
const GMAIL_RECENT_WINDOW_DAYS = 7;
const AI_BODY_LIMIT = 20_000;

const oauthTokenResponseSchema = z
  .object({
    access_token: z.string().trim().min(1),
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

type GmailAnalyzer = (
  input: ManualEmailInput,
  mailboxEmail: string,
) => Promise<GmailEmailAnalysis>;

type GmailSyncOptions = Readonly<{
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
  userEmail?: string;
  fetcher?: typeof fetch;
  analyze?: GmailAnalyzer;
  now?: () => Date;
}>;

type MessageAnalysisOutcome =
  | Readonly<{
      kind: "rfq";
      messageId: string;
      imported: ManualRfqImportResult;
    }>
  | Readonly<{
      kind: "not_rfq";
      messageId: string;
    }>
  | Readonly<{
      kind: "uncertain";
      messageId: string;
      reason: string;
      email: MockEmail;
      proposedImport: ManualRfqImportResult;
    }>
  | Readonly<{
      kind: "error";
      messageId: string;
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

async function listInboxMessageIds(
  userPath: string,
  accessToken: string,
  fetcher: typeof fetch,
): Promise<string[]> {
  const query = new URLSearchParams({
    maxResults: String(GMAIL_MESSAGE_LIMIT),
    labelIds: "INBOX",
    q: `{is:unread newer_than:${GMAIL_RECENT_WINDOW_DAYS}d}`,
    includeSpamTrash: "false",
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

  return [...new Set((messageList.data.messages ?? []).map(({ id }) => id))];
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

function buildGmailImport(
  email: MockEmail,
  input: ManualEmailInput,
  extraction: RFQExtraction,
): ManualRfqImportResult {
  return buildEmailRfqImport(input, extraction, {
    messageId: email.id,
    requestId: `rfq-gmail-${email.id}`,
    fixtureId: email.fixtureId,
    source: "gmail",
    receivedAt: email.receivedAt,
    subject: email.subject,
    fromName: email.fromName,
    fromEmail: email.fromEmail,
    body: email.body,
    attachments: email.attachments,
    isSynthetic: false,
    createdDescription: "RFQ автоматически найдено во входящих Gmail",
    parsedDescription:
      "Классификация и данные получены одним AI-запросом и проверены Zod",
  });
}

async function analyzeMessage(
  email: MockEmail,
  mailboxEmail: string,
  analyze: GmailAnalyzer,
): Promise<MessageAnalysisOutcome> {
  const input = toAiInput(email);
  const analysis = gmailEmailAnalysisSchema.parse(
    await analyze(input, mailboxEmail),
  );

  if (analysis.classification === "not_rfq") {
    return { kind: "not_rfq", messageId: email.id };
  }

  if (analysis.extraction === null) {
    throw new Error("RFQ analysis did not include extraction");
  }

  const proposedImport = buildGmailImport(email, input, analysis.extraction);

  if (analysis.classification === "rfq") {
    return {
      kind: "rfq",
      messageId: email.id,
      imported: proposedImport,
    };
  }

  return {
    kind: "uncertain",
    messageId: email.id,
    reason: analysis.reason,
    email,
    proposedImport,
  };
}

export async function syncGmailRfq(
  knownMessageIds: readonly string[],
  options: GmailSyncOptions = {},
): Promise<GmailSyncResult> {
  const configuration = getGmailConfiguration(options);
  const fetcher = options.fetcher ?? fetch;
  const analyze = options.analyze ?? analyzeGmailEmailWithOpenRouter;
  const now = options.now ?? (() => new Date());
  const accessToken = await getAccessToken(configuration, fetcher);
  const userPath = encodeURIComponent(configuration.userEmail);
  const messageIds = await listInboxMessageIds(userPath, accessToken, fetcher);
  const knownIds = new Set(knownMessageIds);
  const newMessageIds = messageIds.filter((messageId) => !knownIds.has(messageId));
  const outcomes = await Promise.all(
    newMessageIds.map(async (messageId): Promise<MessageAnalysisOutcome> => {
      try {
        const email = await getMessage(
          userPath,
          messageId,
          accessToken,
          fetcher,
        );
        return await analyzeMessage(email, configuration.userEmail, analyze);
      } catch {
        return { kind: "error", messageId };
      }
    }),
  );
  const imports = outcomes.flatMap((outcome) =>
    outcome.kind === "rfq" ? [outcome.imported] : [],
  );
  const reviewCandidates = outcomes.flatMap((outcome) =>
    outcome.kind === "uncertain"
      ? [
          {
            messageId: outcome.messageId,
            reason: outcome.reason,
            email: outcome.email,
            proposedImport: outcome.proposedImport,
          },
        ]
      : [],
  );

  return gmailSyncResultSchema.parse({
    checkedAt: now().toISOString(),
    stats: {
      checked: newMessageIds.length,
      rfq: imports.length,
      notRfq: outcomes.filter(({ kind }) => kind === "not_rfq").length,
      uncertain: reviewCandidates.length,
      duplicates: messageIds.length - newMessageIds.length,
      errors: outcomes.filter(({ kind }) => kind === "error").length,
    },
    imports,
    reviewCandidates,
    processedMessageIds: outcomes.flatMap((outcome) =>
      outcome.kind === "error" ? [] : [outcome.messageId],
    ),
  });
}
