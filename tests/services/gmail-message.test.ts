import { describe, expect, it } from "vitest";

import { parseGmailMessage } from "../../lib/gmail-message";

function encode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

describe("Gmail MIME parser", () => {
  it("extracts nested plain text, sender, subject and attachment metadata", () => {
    const email = parseGmailMessage({
      id: "gmail-message-001",
      internalDate: "1785391200000",
      payload: {
        mimeType: "multipart/mixed",
        headers: [
          { name: "From", value: '"Анна Смирнова" <anna@example.by>' },
          { name: "Subject", value: "Запрос на упаковку" },
        ],
        parts: [
          {
            partId: "0",
            mimeType: "multipart/alternative",
            parts: [
              {
                partId: "0.0",
                mimeType: "text/plain; charset=UTF-8",
                body: { data: encode("Нужно 20 рулонов стрейч-плёнки.") },
              },
              {
                partId: "0.1",
                mimeType: "text/html; charset=UTF-8",
                body: { data: encode("<p>HTML-копия письма</p>") },
              },
            ],
          },
          {
            partId: "1",
            mimeType:
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            filename: "Заявка.xlsx",
            body: { attachmentId: "attachment-api-id" },
          },
          {
            partId: "2",
            mimeType: "image/png",
            filename: "Схема.png",
            body: { attachmentId: "image-api-id" },
          },
        ],
      },
    });

    expect(email).toMatchObject({
      id: "gmail-message-001",
      source: "gmail",
      subject: "Запрос на упаковку",
      fromName: "Анна Смирнова",
      fromEmail: "anna@example.by",
      body: "Нужно 20 рулонов стрейч-плёнки.",
      isSynthetic: false,
    });
    expect(email.attachments).toEqual([
      {
        id: "attachment-gmail-message-001-1",
        name: "Заявка.xlsx",
        kind: "spreadsheet",
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
      {
        id: "attachment-gmail-message-001-2",
        name: "Схема.png",
        kind: "file",
        mimeType: "image/png",
      },
    ]);
  });

  it("falls back to readable HTML text when text/plain is absent", () => {
    const email = parseGmailMessage({
      id: "gmail-message-002",
      internalDate: "1785391200000",
      payload: {
        mimeType: "text/html",
        headers: [
          { name: "From", value: "sales@example.by" },
          { name: "Subject", value: "HTML RFQ" },
        ],
        body: {
          data: encode(
            "<style>p{color:red}</style><p>Добрый день!<br>Нужно 50 коробов &amp; скотч.</p>",
          ),
        },
      },
    });

    expect(email.fromName).toBe("sales@example.by");
    expect(email.body).toBe("Добрый день!\nНужно 50 коробов & скотч.");
    expect(email.attachments).toEqual([]);
  });
});
