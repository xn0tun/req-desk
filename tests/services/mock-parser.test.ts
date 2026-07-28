import { describe, expect, it } from "vitest";

import { mockEmailSchema } from "../../lib/schemas";
import { rfqUnitLabels } from "../../lib/labels";
import { primaryMockEmail } from "../../lib/fixtures/emails";
import {
  parseMockEmail,
  UnknownMockEmailError,
} from "../../lib/mock-parser";

describe("mock parser", () => {
  it("extracts the СтройПак request deterministically", async () => {
    const first = await parseMockEmail(primaryMockEmail);
    const second = await parseMockEmail(primaryMockEmail);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.request.companyName).toBe("ООО «СтройПак»");
    expect(first.request.contactName).toBe("Алексей Петров");
    expect(first.request.items).toHaveLength(3);
  });

  it("intentionally misreads the second unit as 20 packages", async () => {
    const { request } = await parseMockEmail(primaryMockEmail);
    const secondItem = request.items[1];

    expect(secondItem).toMatchObject({
      name: "Стрейч-плёнка 500 мм, 20 мкм",
      quantity: 20,
      unit: "package",
      confidence: "low",
    });
    expect(rfqUnitLabels.package).toBe("упаковок");
    expect(request.issues).toContainEqual(
      expect.objectContaining({
        fieldPath: "items.1.unit",
        kind: "uncertain",
        resolved: false,
      }),
    );
  });

  it("does not create price or availability data", async () => {
    const { request } = await parseMockEmail(primaryMockEmail);

    for (const item of request.items) {
      expect(item).not.toHaveProperty("price");
      expect(item).not.toHaveProperty("available");
    }
  });

  it("rejects an unknown fixture with a controlled error", async () => {
    const unknownEmail = mockEmailSchema.parse({
      ...primaryMockEmail,
      id: "message-unknown",
      fixtureId: "unknown-fixture",
    });

    await expect(parseMockEmail(unknownEmail)).rejects.toBeInstanceOf(
      UnknownMockEmailError,
    );
  });
});
