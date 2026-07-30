import { describe, expect, it, vi } from "vitest";

import { GmailSyncError, syncGmailRfq } from "../../lib/gmail-sync";
import type { RFQExtraction } from "../../lib/types";

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function messageResource(id: string) {
  return {
    id,
    internalDate: "1785391200000",
    payload: {
      mimeType: "text/plain",
      headers: [
        { name: "From", value: '"Анна Смирнова" <anna@example.by>' },
        { name: "Subject", value: "Запрос на плёнку" },
      ],
      body: {
        data: Buffer.from(
          "ООО «ТестПак» просит 20 рулонов стрейч-плёнки.",
          "utf8",
        ).toString("base64url"),
      },
    },
  };
}

const extraction: RFQExtraction = {
  companyName: "ООО «ТестПак»",
  contactName: "Анна Смирнова",
  contactEmail: "anna@example.by",
  subject: "Запрос на плёнку",
  items: [
    {
      name: "Стрейч-плёнка",
      quantity: 20,
      unit: "roll",
      article: null,
      specification: null,
      confidence: "high",
    },
  ],
  missingFields: ["items.article", "items.specification"],
  overallConfidence: "high",
};

function gmailFetch(messageIds: string[]): ReturnType<typeof vi.fn<typeof fetch>> {
  return vi.fn<typeof fetch>(async (resource) => {
    const url = String(resource);

    if (url === "https://oauth2.googleapis.com/token") {
      return jsonResponse({ access_token: "access-token" });
    }
    if (url.endsWith("/labels")) {
      return jsonResponse({
        labels: [{ id: "Label_123", name: "RFQ" }],
      });
    }
    if (url.includes("/messages?")) {
      return jsonResponse({
        messages: messageIds.map((id) => ({ id })),
      });
    }

    const messageId = messageIds.find((id) =>
      url.includes(`/messages/${id}?`),
    );
    return messageId === undefined
      ? jsonResponse({}, 404)
      : jsonResponse(messageResource(messageId));
  });
}

const configuration = {
  clientId: "client-id",
  clientSecret: "client-secret",
  refreshToken: "refresh-token",
  userEmail: "rfq@example.by",
} as const;

describe("Gmail RFQ sync", () => {
  it("returns a safe configuration error before making network calls", async () => {
    const fetcher = vi.fn<typeof fetch>();

    await expect(
      syncGmailRfq([], {
        clientId: "",
        clientSecret: "",
        refreshToken: "",
        userEmail: "",
        fetcher,
      }),
    ).rejects.toBeInstanceOf(GmailSyncError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("skips known Gmail IDs and imports a new message through the AI contract", async () => {
    const fetcher = gmailFetch(["gmail-known", "gmail-new"]);
    const analyze = vi.fn(async () => extraction);
    const result = await syncGmailRfq(["gmail-known"], {
      ...configuration,
      fetcher,
      analyze,
      now: () => new Date("2026-07-30T12:00:00.000Z"),
    });

    expect(result.stats).toEqual({
      found: 2,
      imported: 1,
      skipped: 1,
      errors: 0,
    });
    expect(result.checkedAt).toBe("2026-07-30T12:00:00.000Z");
    expect(result.imports[0]).toMatchObject({
      email: {
        id: "gmail-new",
        source: "gmail",
        subject: "Запрос на плёнку",
      },
      result: {
        request: {
          id: "rfq-gmail-gmail-new",
          sourceMessageId: "gmail-new",
          companyName: "ООО «ТестПак»",
        },
      },
    });
    expect(analyze).toHaveBeenCalledOnce();
  });

  it("keeps the original email as manual review when AI analysis fails", async () => {
    const result = await syncGmailRfq([], {
      ...configuration,
      fetcher: gmailFetch(["gmail-fallback"]),
      analyze: vi.fn(async () => {
        throw new Error("provider detail that must stay on the server");
      }),
    });

    expect(result.stats).toEqual({
      found: 1,
      imported: 1,
      skipped: 0,
      errors: 1,
    });
    expect(result.imports[0]?.email.body).toContain("20 рулонов");
    expect(result.imports[0]?.result.request).toMatchObject({
      status: "needs_review",
      companyName: null,
      items: [],
      overallConfidence: "low",
    });
    expect(result.imports[0]?.result.request.issues).toContainEqual(
      expect.objectContaining({
        fieldPath: "aiAnalysis",
        message: "AI-анализ не выполнен — требуется ручной разбор",
      }),
    );
  });
});
