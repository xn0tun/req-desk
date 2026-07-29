import {
  AiRfqParserError,
  parseManualEmailWithOpenRouter,
} from "../../../../lib/ai-rfq-parser";
import { manualEmailInputSchema } from "../../../../lib/schemas";
import type {
  RfqParseApiError,
  RfqParseApiErrorCode,
} from "../../../../lib/types";

export const runtime = "nodejs";

function errorResponse(
  status: number,
  code: RfqParseApiErrorCode,
  message: string,
): Response {
  const body: RfqParseApiError = {
    error: {
      code,
      message,
    },
  };

  return Response.json(body, { status });
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return errorResponse(
      400,
      "INVALID_INPUT",
      "Не удалось прочитать данные письма.",
    );
  }

  const input = manualEmailInputSchema.safeParse(body);

  if (!input.success) {
    return errorResponse(
      400,
      "INVALID_INPUT",
      "Проверьте отправителя, email, тему и текст письма.",
    );
  }

  try {
    const result = await parseManualEmailWithOpenRouter(input.data);
    return Response.json(result);
  } catch (error) {
    if (error instanceof AiRfqParserError) {
      if (error.code === "MISSING_CONFIGURATION") {
        return errorResponse(
          500,
          error.code,
          "AI-парсинг не настроен: отсутствует серверный API-ключ.",
        );
      }
      if (error.code === "TIMEOUT") {
        return errorResponse(
          504,
          error.code,
          "Сервис распознавания не ответил вовремя. Повторите попытку.",
        );
      }
      if (error.code === "INVALID_PROVIDER_RESPONSE") {
        return errorResponse(
          502,
          error.code,
          "Сервис вернул некорректную структуру данных. Повторите попытку.",
        );
      }

      return errorResponse(
        502,
        error.code,
        "Сервис распознавания временно недоступен. Повторите попытку.",
      );
    }

    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "Не удалось обработать письмо. Повторите попытку.",
    );
  }
}
