import { Buffer } from "node:buffer";

import { z } from "zod";

import { mockEmailSchema } from "./schemas";
import type { MockAttachment, MockEmail } from "./types";

const gmailHeaderSchema = z
  .object({
    name: z.string(),
    value: z.string(),
  })
  .passthrough();

const gmailMessagePartSchema = z
  .object({
    partId: z.string().optional(),
    mimeType: z.string().optional(),
    filename: z.string().optional(),
    headers: z.array(gmailHeaderSchema).optional(),
    body: z
      .object({
        data: z.string().optional(),
        attachmentId: z.string().optional(),
      })
      .passthrough()
      .optional(),
    parts: z.array(z.unknown()).optional(),
  })
  .passthrough();

export const gmailMessageResourceSchema = z
  .object({
    id: z.string().trim().min(1),
    internalDate: z.string().trim().min(1),
    payload: z.unknown(),
  })
  .passthrough();

type ParsedPartContent = {
  plainText: string[];
  htmlText: string[];
  attachments: MockAttachment[];
  attachmentIndex: number;
};

export class GmailMessageParseError extends Error {
  readonly code = "INVALID_GMAIL_MESSAGE";

  constructor(message: string) {
    super(message);
    this.name = "GmailMessageParseError";
  }
}

function decodeBase64Url(data: string): string {
  try {
    return Buffer.from(data, "base64url").toString("utf8");
  } catch {
    throw new GmailMessageParseError("Не удалось декодировать MIME-часть письма");
  }
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, codePoint: string) => {
      const numericCodePoint = Number(codePoint);
      return Number.isInteger(numericCodePoint) &&
        numericCodePoint >= 0 &&
        numericCodePoint <= 0x10ffff
        ? String.fromCodePoint(numericCodePoint)
        : "";
    });
}

function htmlToPlainText(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getAttachmentKind(
  name: string,
  mimeType: string,
): MockAttachment["kind"] {
  const normalizedName = name.toLocaleLowerCase("en-US");
  const normalizedMimeType = mimeType.toLocaleLowerCase("en-US");

  if (
    normalizedMimeType === "application/pdf" ||
    normalizedName.endsWith(".pdf")
  ) {
    return "pdf";
  }

  if (
    normalizedMimeType.includes("spreadsheet") ||
    normalizedMimeType.includes("excel") ||
    normalizedName.endsWith(".xlsx") ||
    normalizedName.endsWith(".xls") ||
    normalizedName.endsWith(".csv")
  ) {
    return "spreadsheet";
  }

  return "file";
}

function collectPartContent(
  rawPart: unknown,
  messageId: string,
  content: ParsedPartContent,
): void {
  const partResult = gmailMessagePartSchema.safeParse(rawPart);

  if (!partResult.success) {
    throw new GmailMessageParseError("Gmail вернул некорректную MIME-структуру");
  }

  const part = partResult.data;
  const mimeType = part.mimeType?.trim() || "application/octet-stream";
  const filename = part.filename?.trim() ?? "";

  if (filename.length > 0) {
    content.attachmentIndex += 1;
    content.attachments.push({
      id: `attachment-${messageId}-${part.partId || content.attachmentIndex}`,
      name: filename,
      kind: getAttachmentKind(filename, mimeType),
      mimeType,
    });
  } else if (part.body?.data !== undefined) {
    const decoded = decodeBase64Url(part.body.data).trim();

    if (decoded.length > 0 && mimeType.toLowerCase().startsWith("text/plain")) {
      content.plainText.push(decoded);
    } else if (
      decoded.length > 0 &&
      mimeType.toLowerCase().startsWith("text/html")
    ) {
      content.htmlText.push(decoded);
    }
  }

  for (const childPart of part.parts ?? []) {
    collectPartContent(childPart, messageId, content);
  }
}

function getHeader(
  headers: readonly z.infer<typeof gmailHeaderSchema>[],
  name: string,
): string {
  return (
    headers.find(
      (header) =>
        header.name.trim().toLocaleLowerCase("en-US") ===
        name.toLocaleLowerCase("en-US"),
    )?.value ?? ""
  ).trim();
}

function parseSender(value: string): {
  fromName: string;
  fromEmail: string;
} {
  const angleAddress = value.match(/^(.*)<([^<>]+)>$/);
  const rawEmail = angleAddress?.[2]?.trim() ?? value.trim();
  const parsedEmail = z.string().email().safeParse(rawEmail);

  if (!parsedEmail.success) {
    throw new GmailMessageParseError(
      "Не удалось определить email отправителя письма",
    );
  }

  const rawName = angleAddress?.[1]?.trim() ?? "";
  const unquotedName = rawName
    .replace(/^"(.*)"$/, "$1")
    .replace(/\\"/g, '"')
    .trim();

  return {
    fromName: unquotedName || parsedEmail.data,
    fromEmail: parsedEmail.data,
  };
}

function parseReceivedAt(internalDate: string): string {
  const milliseconds = Number(internalDate);

  if (!Number.isFinite(milliseconds) || milliseconds <= 0) {
    throw new GmailMessageParseError("Gmail вернул некорректную дату письма");
  }

  return new Date(milliseconds).toISOString();
}

export function parseGmailMessage(rawMessage: unknown): MockEmail {
  const messageResult = gmailMessageResourceSchema.safeParse(rawMessage);

  if (!messageResult.success) {
    throw new GmailMessageParseError("Gmail вернул некорректное письмо");
  }

  const message = messageResult.data;
  const rootPartResult = gmailMessagePartSchema.safeParse(message.payload);

  if (!rootPartResult.success) {
    throw new GmailMessageParseError("Gmail вернул письмо без MIME-payload");
  }

  const headers = rootPartResult.data.headers ?? [];
  const sender = parseSender(getHeader(headers, "From"));
  const subject = getHeader(headers, "Subject") || "Без темы";
  const content: ParsedPartContent = {
    plainText: [],
    htmlText: [],
    attachments: [],
    attachmentIndex: 0,
  };

  collectPartContent(message.payload, message.id, content);

  const plainBody = content.plainText.join("\n\n").trim();
  const htmlBody = htmlToPlainText(content.htmlText.join("\n\n"));

  return mockEmailSchema.parse({
    id: message.id,
    fixtureId: `gmail-${message.id}`,
    source: "gmail",
    subject,
    fromName: sender.fromName,
    fromEmail: sender.fromEmail,
    receivedAt: parseReceivedAt(message.internalDate),
    body: plainBody || htmlBody,
    attachments: content.attachments,
    isSynthetic: false,
  });
}
