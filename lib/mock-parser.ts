import {
  mockEmailSchema,
  rfqParseResultSchema,
} from "./schemas";
import type {
  MockEmail,
  RFQParseResult,
} from "./types";
import { PRIMARY_MOCK_EMAIL_FIXTURE_ID } from "./fixtures/emails";

export interface RfqParser {
  parse(email: MockEmail): Promise<RFQParseResult>;
}

const STROYPAK_PARSE_RESULT = {
  request: {
    id: "rfq-import-stroypak",
    sourceMessageId: "message-stroypak-001",
    companyName: "ООО «СтройПак»",
    contactName: "Алексей Петров",
    contactEmail: "a.petrov@stroypak-demo.ru",
    contactPhone: null,
    items: [
      {
        id: "rfq-import-stroypak-item-001",
        name: "Гофрокороб 400×300×200",
        sku: null,
        quantity: 500,
        unit: "piece",
        notes: null,
        confidence: "high",
      },
      {
        id: "rfq-import-stroypak-item-002",
        name: "Стрейч-плёнка 500 мм, 20 мкм",
        sku: null,
        quantity: 20,
        unit: "package",
        notes: null,
        confidence: "low",
      },
      {
        id: "rfq-import-stroypak-item-003",
        name: "Скотч прозрачный 48 мм × 100 м",
        sku: null,
        quantity: 100,
        unit: "piece",
        notes: null,
        confidence: "high",
      },
    ],
    overallConfidence: "medium",
    deliveryDeadline: null,
    deliveryAddress: null,
    status: "needs_review",
    managerId: null,
    receivedAt: "2026-07-27T08:42:00+03:00",
    responseDeadline: null,
    nextFollowUpAt: null,
    nextFollowUpNote: null,
    issues: [
      {
        id: "issue-stroypak-item-002-unit",
        fieldPath: "items.1.unit",
        kind: "uncertain",
        message:
          "Единица второй позиции распознана как «упаковок» и требует проверки",
        resolved: false,
      },
      {
        id: "issue-stroypak-delivery-deadline",
        fieldPath: "deliveryDeadline",
        kind: "missing",
        message: "Не указан срок поставки",
        resolved: false,
      },
      {
        id: "issue-stroypak-delivery-address",
        fieldPath: "deliveryAddress",
        kind: "missing",
        message: "Не указан адрес доставки",
        resolved: false,
      },
    ],
    activities: [
      {
        id: "activity-stroypak-created",
        type: "created",
        createdAt: "2026-07-27T08:42:00+03:00",
        description: "Запрос создан из тестового письма",
        actorManagerId: null,
      },
      {
        id: "activity-stroypak-parsed",
        type: "parsed",
        createdAt: "2026-07-27T08:42:00+03:00",
        description: "Данные извлечены детерминированным mock parser",
        actorManagerId: null,
      },
    ],
    createdAt: "2026-07-27T08:42:00+03:00",
    updatedAt: "2026-07-27T08:42:00+03:00",
  },
} as const;

export class UnknownMockEmailError extends Error {
  readonly code = "UNKNOWN_MOCK_EMAIL";

  constructor(fixtureId: string) {
    super(`Unknown mock email fixture: ${fixtureId}`);
    this.name = "UnknownMockEmailError";
  }
}

export async function parseMockEmail(
  input: MockEmail,
): Promise<RFQParseResult> {
  const email = mockEmailSchema.parse(input);

  if (email.fixtureId !== PRIMARY_MOCK_EMAIL_FIXTURE_ID) {
    throw new UnknownMockEmailError(email.fixtureId);
  }

  return rfqParseResultSchema.parse(STROYPAK_PARSE_RESULT);
}

export const mockRfqParser: RfqParser = {
  parse: parseMockEmail,
};
