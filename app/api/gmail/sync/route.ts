import {
  GmailSyncError,
  syncGmailRfq,
} from "../../../../lib/gmail-sync";
import { gmailSyncInputSchema } from "../../../../lib/schemas";
import type {
  GmailSyncApiError,
  GmailSyncApiErrorCode,
} from "../../../../lib/types";

export const runtime = "nodejs";

function errorResponse(
  status: number,
  code: GmailSyncApiErrorCode,
  message: string,
): Response {
  const body: GmailSyncApiError = {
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
      "Не удалось прочитать данные синхронизации.",
    );
  }

  const input = gmailSyncInputSchema.safeParse(body);

  if (!input.success) {
    return errorResponse(
      400,
      "INVALID_INPUT",
      "Запрос синхронизации имеет неверный формат.",
    );
  }

  try {
    return Response.json(await syncGmailRfq(input.data.knownMessageIds));
  } catch (error) {
    if (error instanceof GmailSyncError) {
      if (error.code === "MISSING_CONFIGURATION") {
        return errorResponse(
          500,
          error.code,
          "Gmail не настроен. Добавьте серверные OAuth-переменные окружения.",
        );
      }

      if (error.code === "AUTHENTICATION_FAILED") {
        return errorResponse(
          502,
          error.code,
          "Не удалось авторизоваться в Gmail. Проверьте OAuth refresh token.",
        );
      }

      if (error.code === "LABEL_NOT_FOUND") {
        return errorResponse(
          422,
          error.code,
          "В Gmail не найден label «RFQ». Создайте его и добавьте к тестовым письмам.",
        );
      }

      return errorResponse(
        502,
        error.code,
        "Gmail временно недоступен. Повторите проверку позже.",
      );
    }

    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "Не удалось проверить почту. Повторите попытку.",
    );
  }
}
