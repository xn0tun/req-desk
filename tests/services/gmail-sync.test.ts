import { describe, expect, it, vi } from "vitest";

import {
  createInitialDemoState,
  demoReducer,
} from "../../lib/demo-state";
import { GmailSyncError, syncGmailRfq } from "../../lib/gmail-sync";
import { getRequestCategory } from "../../lib/manager-assignment";
import type {
  GmailEmailAnalysis,
  ManualEmailInput,
  RFQExtraction,
} from "../../lib/types";

type EmailFixture = Readonly<{
  id: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  body: string;
  fetchError?: boolean;
}>;

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function messageResource(fixture: EmailFixture) {
  return {
    id: fixture.id,
    internalDate: "1785391200000",
    payload: {
      mimeType: "text/plain",
      headers: [
        {
          name: "From",
          value: `"${fixture.senderName}" <${fixture.senderEmail}>`,
        },
        { name: "Subject", value: fixture.subject },
      ],
      body: {
        data: Buffer.from(fixture.body, "utf8").toString("base64url"),
      },
    },
  };
}

function gmailFetch(
  fixtures: readonly EmailFixture[],
): ReturnType<typeof vi.fn<typeof fetch>> {
  return vi.fn<typeof fetch>(async (resource) => {
    const url = String(resource);

    if (url === "https://oauth2.googleapis.com/token") {
      return jsonResponse({ access_token: "access-token" });
    }
    if (url.includes("/messages?")) {
      return jsonResponse({
        messages: fixtures.map(({ id }) => ({ id })),
      });
    }

    const fixture = fixtures.find(({ id }) =>
      url.includes(`/messages/${id}?`),
    );

    if (fixture?.fetchError) {
      return jsonResponse({ error: "unavailable" }, 503);
    }

    return fixture === undefined
      ? jsonResponse({}, 404)
      : jsonResponse(messageResource(fixture));
  });
}

function extractionFor(
  input: ManualEmailInput,
  overrides: Partial<RFQExtraction> = {},
): RFQExtraction {
  return {
    companyName: "ООО «ТестПак»",
    contactName: input.senderName,
    contactEmail: input.senderEmail,
    subject: input.subject,
    items: [
      {
        name: "Клейкая лента упаковочная",
        quantity: 20,
        unit: "roll",
        article: "KT-50",
        specification: "50 мм × 66 м",
        confidence: "high",
      },
    ],
    missingFields: [],
    overallConfidence: "high",
    ...overrides,
  };
}

function rfqAnalysis(input: ManualEmailInput): GmailEmailAnalysis {
  return {
    classification: "rfq",
    reason: "Есть явный запрос цены, товар, количество и артикул.",
    extraction: extractionFor(input),
  };
}

const configuration = {
  clientId: "client-id",
  clientSecret: "client-secret",
  refreshToken: "refresh-token",
  userEmail: "sales@example.by",
} as const;

const russianRfq: EmailFixture = {
  id: "gmail-rfq-ru",
  senderName: "Анна Смирнова",
  senderEmail: "anna@customer.by",
  subject: "Запрос цены на клейкую ленту",
  body: "Просим КП на 20 рулонов ленты 50 мм, артикул KT-50.",
};

const englishRfq: EmailFixture = {
  id: "gmail-rfq-en",
  senderName: "John Smith",
  senderEmail: "john@buyer.example",
  subject: "Request for quotation KT-50",
  body: "Please quote 40 rolls of packaging tape, SKU KT-50.",
};

describe("Gmail automatic RFQ detection", () => {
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

  it("detects a clear Russian RFQ and requests 20 recent or unread Inbox messages", async () => {
    const knownMessage: EmailFixture = {
      ...russianRfq,
      id: "gmail-known",
    };
    const fetcher = gmailFetch([knownMessage, russianRfq]);
    const analyze = vi.fn(async (input: ManualEmailInput) => rfqAnalysis(input));
    const result = await syncGmailRfq([knownMessage.id], {
      ...configuration,
      fetcher,
      analyze,
      now: () => new Date("2026-07-31T12:00:00.000Z"),
    });

    expect(result.stats).toEqual({
      checked: 1,
      rfq: 1,
      notRfq: 0,
      uncertain: 0,
      duplicates: 1,
      errors: 0,
    });
    expect(result.processedMessageIds).toEqual([russianRfq.id]);
    expect(result.imports[0]).toMatchObject({
      email: { id: russianRfq.id, source: "gmail" },
      result: {
        request: {
          id: `rfq-gmail-${russianRfq.id}`,
          sourceMessageId: russianRfq.id,
          companyName: "ООО «ТестПак»",
        },
      },
    });
    expect(analyze).toHaveBeenCalledWith(
      expect.objectContaining({ subject: russianRfq.subject }),
      configuration.userEmail,
    );

    const listCall = fetcher.mock.calls.find(([resource]) =>
      String(resource).includes("/messages?"),
    );
    const listUrl = new URL(String(listCall?.[0]));

    expect(listUrl.searchParams.get("maxResults")).toBe("20");
    expect(listUrl.searchParams.get("labelIds")).toBe("INBOX");
    expect(listUrl.searchParams.get("q")).toBe("{is:unread newer_than:7d}");
    expect(listUrl.searchParams.get("includeSpamTrash")).toBe("false");
    expect(fetcher.mock.calls.some(([resource]) => String(resource).endsWith("/labels"))).toBe(false);
    expect(
      fetcher.mock.calls
        .filter(([resource]) =>
          String(resource).startsWith("https://gmail.googleapis.com/"),
        )
        .every(([, init]) => init?.method === undefined || init.method === "GET"),
    ).toBe(true);
  });

  it("detects a clear English RFQ", async () => {
    const analyze = vi.fn(async (input: ManualEmailInput): Promise<GmailEmailAnalysis> => ({
      classification: "rfq",
      reason: "The sender explicitly asks for a quote with quantity and SKU.",
      extraction: extractionFor(input, {
        companyName: "Buyer Ltd",
        items: [
          {
            name: "Packaging tape",
            quantity: 40,
            unit: "roll",
            article: "KT-50",
            specification: null,
            confidence: "high",
          },
        ],
      }),
    }));
    const result = await syncGmailRfq([], {
      ...configuration,
      fetcher: gmailFetch([englishRfq]),
      analyze,
    });

    expect(result.stats.rfq).toBe(1);
    expect(result.imports[0]?.result.request.items[0]).toMatchObject({
      name: "Packaging tape",
      quantity: 40,
      sku: "KT-50",
    });
  });

  it("skips an advertising newsletter without creating a card", async () => {
    const newsletter: EmailFixture = {
      id: "gmail-newsletter",
      senderName: "Packaging Weekly",
      senderEmail: "news@media.example",
      subject: "Скидки июля и новости отрасли",
      body: "Читайте новый выпуск и подпишитесь на наш вебинар.",
    };
    const result = await syncGmailRfq([], {
      ...configuration,
      fetcher: gmailFetch([newsletter]),
      analyze: vi.fn(async (): Promise<GmailEmailAnalysis> => ({
        classification: "not_rfq",
        reason: "Рекламная рассылка без намерения приобрести товар.",
        extraction: null,
      })),
    });

    expect(result.stats.notRfq).toBe(1);
    expect(result.imports).toEqual([]);
    expect(result.reviewCandidates).toEqual([]);
    expect(result.processedMessageIds).toEqual([newsletter.id]);
  });

  it("skips ordinary internal correspondence", async () => {
    const internalReply: EmailFixture = {
      id: "gmail-internal",
      senderName: "Ирина Соколова",
      senderEmail: "irina@example.by",
      subject: "Re: планёрка",
      body: "Принято, обсудим распределение задач завтра.",
    };
    const result = await syncGmailRfq([], {
      ...configuration,
      fetcher: gmailFetch([internalReply]),
      analyze: vi.fn(async (): Promise<GmailEmailAnalysis> => ({
        classification: "not_rfq",
        reason: "Внутренний ответ сотрудника без запроса на закупку.",
        extraction: null,
      })),
    });

    expect(result.stats.notRfq).toBe(1);
    expect(result.imports).toHaveLength(0);
  });

  it("keeps an uncertain message outside the RFQ queue until a user imports it", async () => {
    const uncertainEmail: EmailFixture = {
      id: "gmail-uncertain",
      senderName: "Олег Петров",
      senderEmail: "oleg@prospect.by",
      subject: "По упаковке",
      body: "Интересует ваша лента KT-50. Можно подробнее по условиям?",
    };
    const result = await syncGmailRfq([], {
      ...configuration,
      fetcher: gmailFetch([uncertainEmail]),
      analyze: vi.fn(async (input: ManualEmailInput): Promise<GmailEmailAnalysis> => ({
        classification: "uncertain",
        reason: "Есть интерес к товару, но нет явной просьбы о цене или покупке.",
        extraction: extractionFor(input, {
          companyName: null,
          items: [
            {
              name: "Клейкая лента KT-50",
              quantity: null,
              unit: null,
              article: "KT-50",
              specification: null,
              confidence: "medium",
            },
          ],
          missingFields: ["companyName", "items.quantity", "items.unit"],
          overallConfidence: "medium",
        }),
      })),
    });
    const syncedState = demoReducer(createInitialDemoState(), {
      type: "apply_gmail_sync",
      result,
    });

    expect(result.stats.uncertain).toBe(1);
    expect(result.imports).toHaveLength(0);
    expect(syncedState.requests.some(({ sourceMessageId }) => sourceMessageId === uncertainEmail.id)).toBe(false);
    expect(syncedState.gmailReviewCandidates[0]).toMatchObject({
      messageId: uncertainEmail.id,
      reason: expect.stringContaining("нет явной просьбы"),
    });

    const importedState = demoReducer(syncedState, {
      type: "import_gmail_review",
      messageId: uncertainEmail.id,
    });

    expect(importedState.gmailReviewCandidates).toHaveLength(0);
    expect(importedState.requests.some(({ sourceMessageId }) => sourceMessageId === uncertainEmail.id)).toBe(true);
  });

  it("does not analyze processed Gmail IDs during a repeated sync", async () => {
    const analyze = vi.fn(async (input: ManualEmailInput) => rfqAnalysis(input));
    const first = await syncGmailRfq([], {
      ...configuration,
      fetcher: gmailFetch([russianRfq]),
      analyze,
    });
    const second = await syncGmailRfq(first.processedMessageIds, {
      ...configuration,
      fetcher: gmailFetch([russianRfq]),
      analyze,
    });

    expect(analyze).toHaveBeenCalledOnce();
    expect(second.stats).toEqual({
      checked: 0,
      rfq: 0,
      notRfq: 0,
      uncertain: 0,
      duplicates: 1,
      errors: 0,
    });
  });

  it("isolates one message error and continues classifying the rest", async () => {
    const failingEmail: EmailFixture = {
      id: "gmail-ai-error",
      senderName: "Unknown",
      senderEmail: "unknown@example.org",
      subject: "Potential request",
      body: "Could you help with packaging?",
    };
    const newsletter: EmailFixture = {
      id: "gmail-service-notice",
      senderName: "Service",
      senderEmail: "notify@service.example",
      subject: "Security notification",
      body: "A new device signed in.",
    };
    const analyze = vi.fn(async (input: ManualEmailInput): Promise<GmailEmailAnalysis> => {
      if (input.subject === failingEmail.subject) {
        throw new Error("provider error that must remain server-side");
      }
      if (input.subject === newsletter.subject) {
        return {
          classification: "not_rfq",
          reason: "Service notification.",
          extraction: null,
        };
      }
      return rfqAnalysis(input);
    });
    const result = await syncGmailRfq([], {
      ...configuration,
      fetcher: gmailFetch([russianRfq, failingEmail, newsletter]),
      analyze,
    });

    expect(result.stats).toEqual({
      checked: 3,
      rfq: 1,
      notRfq: 1,
      uncertain: 0,
      duplicates: 0,
      errors: 1,
    });
    expect(result.processedMessageIds).toEqual([
      russianRfq.id,
      newsletter.id,
    ]);
    expect(result.imports[0]?.email.id).toBe(russianRfq.id);
  });

  it("auto-assigns a detected Gmail RFQ through the existing manager rule", async () => {
    const result = await syncGmailRfq([], {
      ...configuration,
      fetcher: gmailFetch([russianRfq]),
      analyze: vi.fn(async (input: ManualEmailInput) => rfqAnalysis(input)),
    });
    const syncedState = demoReducer(createInitialDemoState(), {
      type: "apply_gmail_sync",
      result,
    });
    const syncedRequest = syncedState.requests.find(
      ({ sourceMessageId }) => sourceMessageId === russianRfq.id,
    );

    expect(syncedRequest).toBeDefined();
    expect(syncedRequest === undefined ? null : getRequestCategory(syncedRequest)).toBe("adhesive_tape");
    expect(syncedRequest?.managerId).toBe("manager-irina-sokolova");
    expect(syncedRequest?.activities).toContainEqual(
      expect.objectContaining({
        type: "assigned",
        actorManagerId: "manager-irina-sokolova",
        description: expect.stringContaining("Категория «Клейкие ленты»"),
      }),
    );
  });
});
