import { rfqUnitLabels } from "./labels";
import { clarificationDraftSchema } from "./schemas";
import type { ClarificationDraft, RFQRequest } from "./types";

function firstName(contactName: string | null): string {
  return contactName?.trim().split(/\s+/)[0] ?? "Коллеги";
}

function formatItemLine(
  item: RFQRequest["items"][number],
  index: number,
): string {
  const name = item.name ?? `позиция ${index + 1}`;
  const quantity = item.quantity?.toLocaleString("ru-RU") ?? "—";
  const unit = item.unit === null ? "" : ` ${rfqUnitLabels[item.unit]}`;

  return `${index + 1}. ${name} — ${quantity}${unit}`;
}

export function generateClarificationDraft(
  request: RFQRequest,
  generatedAt: string,
): ClarificationDraft {
  const missingQuestions = request.issues
    .filter((issue) => issue.kind === "missing" && !issue.resolved)
    .map((issue) => issue.message.replace(/[.]$/, ""));

  const itemLines =
    request.items.length > 0
      ? request.items.map(formatItemLine)
      : ["1. Позиции требуют уточнения"];

  const clarificationBlock =
    missingQuestions.length > 0
      ? `Чтобы подготовить корректное предложение, пожалуйста, уточните:
${missingQuestions.map((question) => `— ${question}`).join("\n")}`
      : "Дополнительные данные для уточнения не требуются.";

  const text = `${firstName(request.contactName)}, добрый день!

Спасибо за запрос. Мы приняли его в работу и зафиксировали следующие позиции:

${itemLines.join("\n")}

${clarificationBlock}

После получения данных продолжим обработку запроса.

С уважением,
отдел продаж`;

  return clarificationDraftSchema.parse({
    requestId: request.id,
    text,
    generatedAt,
    updatedAt: generatedAt,
  });
}
