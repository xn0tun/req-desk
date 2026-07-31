import { describe, expect, it, vi } from "vitest";

import {
  analyzeGmailEmailWithOpenRouter,
  buildManualRfqImport,
  parseManualEmailWithOpenRouter,
} from "../../lib/ai-rfq-parser";
import { primaryMockEmail } from "../../lib/fixtures/emails";
import { parseMockEmail } from "../../lib/mock-parser";
import type {
  ManualEmailInput,
  RFQExtraction,
} from "../../lib/types";

const input: ManualEmailInput = {
  senderName: "Ирина Волкова",
  senderEmail: "i.volkova@example.by",
  subject: "Запрос на стрейч-плёнку",
  body: "ООО «ТестПак» просит 12 рулонов стрейч-плёнки 500 мм, артикул SP-500.",
};

const validExtraction: RFQExtraction = {
  companyName: "ООО «ТестПак»",
  contactName: "Ирина Волкова",
  contactEmail: "i.volkova@example.by",
  subject: "Запрос на стрейч-плёнку",
  items: [
    {
      name: "Стрейч-плёнка 500 мм",
      quantity: 12,
      unit: "roll",
      article: "SP-500",
      specification: null,
      confidence: "high",
    },
  ],
  missingFields: ["items.specification"],
  overallConfidence: "high",
};

function providerFetch(
  content: string,
  status = 200,
): ReturnType<typeof vi.fn<typeof fetch>> {
  return vi.fn<typeof fetch>(async () => {
    if (status >= 400) {
      return new Response(
        JSON.stringify({
          error: {
            code: status,
            message: "Provider error",
          },
        }),
        { status },
      );
    }

    return new Response(
      JSON.stringify({
        choices: [
          {
            message: { content },
            finish_reason: "stop",
          },
        ],
      }),
      { status },
    );
  });
}

describe("AI RFQ parser", () => {
  it("accepts a valid structured response and builds the existing RFQ contract", async () => {
    const fetcher = providerFetch(JSON.stringify(validExtraction));
    const imported = await parseManualEmailWithOpenRouter(input, {
      apiKey: "test-key",
      fetcher,
    });

    expect(imported.email).toMatchObject({
      source: "manual",
      subject: input.subject,
      fromEmail: input.senderEmail,
      body: input.body,
      isSynthetic: false,
    });
    expect(imported.result.request).toMatchObject({
      companyName: "ООО «ТестПак»",
      contactName: "Ирина Волкова",
      contactEmail: "i.volkova@example.by",
      overallConfidence: "high",
      managerId: null,
      status: "needs_review",
    });
    expect(imported.result.request.items[0]).toMatchObject({
      name: "Стрейч-плёнка 500 мм",
      quantity: 12,
      unit: "roll",
      sku: "SP-500",
      confidence: "high",
    });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("classifies and extracts a Gmail RFQ in one structured-output request", async () => {
    const fetcher = providerFetch(
      JSON.stringify({
        classification: "rfq",
        reason: "Есть явный запрос цены, товар, количество и артикул.",
        extraction: validExtraction,
      }),
    );
    const analysis = await analyzeGmailEmailWithOpenRouter(
      input,
      "sales@example.by",
      { apiKey: "test-key", fetcher },
    );

    expect(analysis).toMatchObject({
      classification: "rfq",
      extraction: {
        companyName: "ООО «ТестПак»",
        subject: input.subject,
      },
    });

    const requestBody = JSON.parse(
      String(fetcher.mock.calls[0]?.[1]?.body),
    ) as {
      messages: Array<{ role: string; content: string }>;
      response_format: {
        type: string;
        json_schema: { name: string; strict: boolean; schema: object };
      };
    };

    expect(requestBody.response_format).toMatchObject({
      type: "json_schema",
      json_schema: {
        name: "gmail_rfq_analysis",
        strict: true,
      },
    });
    expect(requestBody.response_format.json_schema.schema).toMatchObject({
      type: "object",
    });
    expect(JSON.parse(requestBody.messages[1]?.content ?? "{}")).toEqual({
      mailboxEmail: "sales@example.by",
      email: input,
    });
  });

  it("rejects a Gmail classification that violates the Zod decision contract", async () => {
    await expect(
      analyzeGmailEmailWithOpenRouter(input, "sales@example.by", {
        apiKey: "test-key",
        fetcher: providerFetch(
          JSON.stringify({
            classification: "not_rfq",
            reason: "Реклама.",
            extraction: validExtraction,
          }),
        ),
      }),
    ).rejects.toMatchObject({
      code: "INVALID_PROVIDER_RESPONSE",
    });
  });

  it("rejects invalid JSON returned by the model", async () => {
    await expect(
      parseManualEmailWithOpenRouter(input, {
        apiKey: "test-key",
        fetcher: providerFetch("{not-json"),
      }),
    ).rejects.toMatchObject({
      code: "INVALID_PROVIDER_RESPONSE",
    });
  });

  it("rejects JSON that does not pass the extraction Zod schema", async () => {
    const invalidExtraction: Record<string, unknown> = {
      ...validExtraction,
    };
    delete invalidExtraction.overallConfidence;

    await expect(
      parseManualEmailWithOpenRouter(input, {
        apiKey: "test-key",
        fetcher: providerFetch(JSON.stringify(invalidExtraction)),
      }),
    ).rejects.toMatchObject({
      code: "INVALID_PROVIDER_RESPONSE",
    });
  });

  it("keeps an empty item list as a reviewable card", () => {
    const imported = buildManualRfqImport(input, {
      ...validExtraction,
      items: [],
      missingFields: ["items"],
      overallConfidence: "low",
    });

    expect(imported.result.request.items).toEqual([]);
    expect(imported.result.request.issues).toContainEqual(
      expect.objectContaining({
        fieldPath: "items",
        kind: "missing",
        resolved: false,
      }),
    );
  });

  it("represents an unknown unit as null and creates a field-level issue", () => {
    const imported = buildManualRfqImport(input, {
      ...validExtraction,
      items: [
        {
          ...validExtraction.items[0],
          unit: null,
          confidence: "low",
        },
      ],
      missingFields: ["items.unit"],
      overallConfidence: "low",
    });

    expect(imported.result.request.items[0]?.unit).toBeNull();
    expect(imported.result.request.issues).toContainEqual(
      expect.objectContaining({
        fieldPath: "items.0.unit",
        kind: "missing",
        resolved: false,
      }),
    );
  });

  it("rejects an unsupported unit value from the provider", async () => {
    const invalidExtraction = {
      ...validExtraction,
      items: [
        {
          ...validExtraction.items[0],
          unit: "pallet",
        },
      ],
    };

    await expect(
      parseManualEmailWithOpenRouter(input, {
        apiKey: "test-key",
        fetcher: providerFetch(JSON.stringify(invalidExtraction)),
      }),
    ).rejects.toMatchObject({
      code: "INVALID_PROVIDER_RESPONSE",
    });
  });

  it("normalizes provider failures", async () => {
    await expect(
      parseManualEmailWithOpenRouter(input, {
        apiKey: "test-key",
        fetcher: providerFetch("", 503),
      }),
    ).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
    });
  });

  it("aborts a provider request after the configured timeout", async () => {
    const timeoutFetcher = vi.fn<typeof fetch>(
      (_resource, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        }),
    );

    await expect(
      parseManualEmailWithOpenRouter(input, {
        apiKey: "test-key",
        fetcher: timeoutFetcher,
        timeoutMs: 5,
      }),
    ).rejects.toMatchObject({
      code: "TIMEOUT",
    });
  });

  it("keeps the old deterministic demo parser available", async () => {
    const first = await parseMockEmail(primaryMockEmail);
    const second = await parseMockEmail(primaryMockEmail);

    expect(first).toEqual(second);
    expect(first.request.id).toBe("rfq-import-stroypak");
    expect(first.request.items[1]?.unit).toBe("package");
  });
});
