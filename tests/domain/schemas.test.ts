import { describe, expect, it } from "vitest";

import {
  managerSchema,
  mockEmailSchema,
  rfqItemSchema,
  rfqRequestSchema,
} from "../../lib/schemas";
import { rfqStatusLabels } from "../../lib/labels";
import {
  primaryMockEmail,
  seedRequestEmails,
} from "../../lib/fixtures/emails";
import { demoManagers } from "../../lib/fixtures/managers";
import { initialRequests } from "../../lib/fixtures/requests";

describe("domain schemas", () => {
  it("validates every synthetic fixture", () => {
    expect(rfqRequestSchema.array().parse(initialRequests)).toHaveLength(4);
    expect(managerSchema.array().parse(demoManagers)).toHaveLength(3);
    expect(mockEmailSchema.parse(primaryMockEmail)).toEqual(primaryMockEmail);
    expect(mockEmailSchema.array().parse(seedRequestEmails)).toHaveLength(4);
  });

  it("keeps all unknown request fields explicit as null", () => {
    const request = initialRequests[0];

    expect(request.sourceMessageId).toBe("message-seed-001");
    expect(request.contactPhone).toBeNull();
    expect(request.nextFollowUpAt).toBeNull();

    const withoutNullableField: Record<string, unknown> = { ...request };
    delete withoutNullableField.contactPhone;

    expect(rfqRequestSchema.safeParse(withoutNullableField).success).toBe(
      false,
    );
  });

  it("rejects invalid quantities and emails", () => {
    const invalidItem = {
      ...initialRequests[0].items[0],
      quantity: -1,
    };
    const invalidRequest = {
      ...initialRequests[0],
      contactEmail: "not-an-email",
    };

    expect(rfqItemSchema.safeParse(invalidItem).success).toBe(false);
    expect(rfqRequestSchema.safeParse(invalidRequest).success).toBe(false);
  });

  it("rejects price and availability fields outside the domain contract", () => {
    const itemWithCommercialData = {
      ...initialRequests[0].items[0],
      price: 12.5,
      available: true,
    };

    expect(rfqItemSchema.safeParse(itemWithCommercialData).success).toBe(
      false,
    );
  });

  it("provides a Russian label for every supported status", () => {
    expect(rfqStatusLabels).toEqual({
      new: "Новый",
      needs_review: "Требует ручного разбора",
      in_progress: "В работе",
      waiting_for_customer: "Ждём ответа клиента",
      overdue: "Просрочен",
      completed: "Завершён",
      not_rfq: "Не RFQ",
    });
  });
});
