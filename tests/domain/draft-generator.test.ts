import { describe, expect, it } from "vitest";

import { DEMO_NOW } from "../../lib/demo-clock";
import { generateClarificationDraft } from "../../lib/draft-generator";
import { primaryMockEmail } from "../../lib/fixtures/emails";
import { parseMockEmail } from "../../lib/mock-parser";
import { clarificationDraftSchema } from "../../lib/schemas";

describe("generateClarificationDraft", () => {
  it("создаёт валидный локальный черновик из открытых вопросов", async () => {
    const { request } = await parseMockEmail(primaryMockEmail);
    const draft = generateClarificationDraft(request, DEMO_NOW);

    expect(clarificationDraftSchema.safeParse(draft).success).toBe(true);
    expect(draft.text).toContain("Алексей, добрый день!");
    expect(draft.text).toContain("Не указан срок поставки");
    expect(draft.text).toContain("Не указан адрес доставки");
    expect(draft.text).toContain("Стрейч-плёнка 500 мм, 20 мкм");
    expect(draft.text).not.toContain("цена");
  });

  it("не включает parsing warning: черновик строится только по missing fields", async () => {
    const { request } = await parseMockEmail(primaryMockEmail);
    const draft = generateClarificationDraft(request, DEMO_NOW);

    expect(draft.text).not.toContain("Единица второй позиции");
    expect(draft.text).toContain("Не указан срок поставки");
    expect(draft.text).toContain("Не указан адрес доставки");
  });
});
