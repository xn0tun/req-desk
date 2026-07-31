import { constants } from "node:fs";
import { access, mkdtemp, readdir, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Buffer } from "node:buffer";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const appPort = Number(process.env.E2E_APP_PORT ?? "3111");
const cdpPort = Number(process.env.E2E_CDP_PORT ?? "9333");
const baseUrl = `http://127.0.0.1:${appPort}`;

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function isExecutable(filePath) {
  try {
    await access(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function findCachedChromium(cacheRoot) {
  let entries;

  try {
    entries = await readdir(cacheRoot, { withFileTypes: true });
  } catch {
    return null;
  }

  const versionDirectories = entries
    .filter(
      (entry) =>
        entry.isDirectory() &&
        (entry.name.startsWith("chromium_headless_shell-") ||
          entry.name.startsWith("chromium-")),
    )
    .map((entry) => entry.name)
    .sort()
    .reverse();

  const executableSuffixes = [
    "chrome-headless-shell-mac-arm64/chrome-headless-shell",
    "chrome-headless-shell-mac-x64/chrome-headless-shell",
    "chrome-headless-shell-linux64/chrome-headless-shell",
    "chrome-linux/chrome",
    "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
    "chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium",
  ];

  for (const directory of versionDirectories) {
    for (const suffix of executableSuffixes) {
      const candidate = join(cacheRoot, directory, suffix);

      if (await isExecutable(candidate)) {
        return candidate;
      }
    }
  }

  return null;
}

async function findChromium() {
  if (process.env.CHROMIUM_PATH !== undefined) {
    assert(
      await isExecutable(process.env.CHROMIUM_PATH),
      `CHROMIUM_PATH is not executable: ${process.env.CHROMIUM_PATH}`,
    );
    return process.env.CHROMIUM_PATH;
  }

  const cachedCandidates = [
    join(homedir(), "Library", "Caches", "ms-playwright"),
    join(homedir(), ".cache", "ms-playwright"),
  ];

  for (const cacheRoot of cachedCandidates) {
    const cached = await findCachedChromium(cacheRoot);

    if (cached !== null) {
      return cached;
    }
  }

  const systemCandidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ];

  for (const candidate of systemCandidates) {
    if (await isExecutable(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    "Chromium was not found. Set CHROMIUM_PATH to an existing executable.",
  );
}

async function waitForHttp(url, timeoutMs, processHandle, output) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (processHandle.exitCode !== null) {
      throw new Error(
        `Application exited before becoming ready.\n${output.value}`,
      );
    }

    try {
      const response = await fetch(url);

      if (response.ok) {
        return;
      }
    } catch {
      // The server is still starting.
    }

    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  throw new Error(`Application did not become ready at ${url}.\n${output.value}`);
}

async function waitForCdp(timeoutMs, browserHandle, output) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (browserHandle.exitCode !== null) {
      throw new Error(`Chromium exited before CDP was ready.\n${output.value}`);
    }

    try {
      const response = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
      const targets = await response.json();
      const pageTarget = targets.find(
        (target) =>
          target.type === "page" &&
          typeof target.webSocketDebuggerUrl === "string",
      );

      if (pageTarget !== undefined) {
        return pageTarget.webSocketDebuggerUrl;
      }
    } catch {
      // Chromium is still starting.
    }

    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error(`Chromium CDP did not become ready.\n${output.value}`);
}

function createCdpClient(webSocketUrl) {
  const socket = new WebSocket(webSocketUrl);
  let nextId = 1;
  const pending = new Map();
  const eventHandlers = new Map();
  const runtimeErrors = [];
  const failedRequests = [];

  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);

    if (message.id !== undefined) {
      const request = pending.get(message.id);

      if (request !== undefined) {
        pending.delete(message.id);
        if (message.error !== undefined) {
          request.reject(new Error(JSON.stringify(message.error)));
        } else {
          request.resolve(message.result);
        }
      }
      return;
    }

    if (message.method === "Runtime.exceptionThrown") {
      runtimeErrors.push(
        message.params.exceptionDetails.exception?.description ??
          message.params.exceptionDetails.text,
      );
    }

    if (
      message.method === "Runtime.consoleAPICalled" &&
      message.params.type === "error"
    ) {
      runtimeErrors.push(
        message.params.args
          .map((argument) => argument.value ?? argument.description ?? "")
          .join(" "),
      );
    }

    if (
      message.method === "Network.loadingFailed" &&
      message.params.canceled !== true
    ) {
      failedRequests.push(
        `${message.params.type}: ${message.params.errorText}`,
      );
    }

    const handlers = eventHandlers.get(message.method);

    if (handlers !== undefined) {
      for (const handler of handlers) {
        Promise.resolve(handler(message.params)).catch((error) => {
          runtimeErrors.push(
            error instanceof Error ? error.stack ?? error.message : String(error),
          );
        });
      }
    }
  });

  async function open() {
    if (socket.readyState === WebSocket.OPEN) {
      return;
    }

    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });
  }

  function command(method, params = {}) {
    const id = nextId;
    nextId += 1;

    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(expression) {
    const result = await command("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });

    if (result.exceptionDetails !== undefined) {
      throw new Error(
        result.exceptionDetails.exception?.description ??
          result.exceptionDetails.text,
      );
    }

    return result.result.value;
  }

  function on(method, handler) {
    const handlers = eventHandlers.get(method) ?? new Set();
    handlers.add(handler);
    eventHandlers.set(method, handlers);
  }

  return {
    command,
    evaluate,
    failedRequests,
    open,
    on,
    runtimeErrors,
    close: () => socket.close(),
  };
}

async function waitFor(evaluate, expression, description, timeoutMs = 8_000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (await evaluate(expression)) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error(`Timed out waiting for: ${description}`);
}

function textMatcher(text) {
  return `(value) => value.replace(/\\s+/g, " ").trim() === ${JSON.stringify(text)}`;
}

async function clickByText(evaluate, selector, text) {
  const clicked = await evaluate(`(() => {
    const element = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((candidate) => (${textMatcher(text)})(candidate.textContent ?? ""));
    if (!(element instanceof HTMLElement)) return false;
    element.click();
    return true;
  })()`);

  assert(clicked, `Element not found: ${selector} with text "${text}"`);
}

async function selectByLabel(evaluate, labelText, value, occurrence = 0) {
  const changed = await evaluate(`(() => {
    const labels = [...document.querySelectorAll("label")]
      .filter((label) => {
        const labelSpan = label.querySelector(":scope > span");
        return labelSpan?.textContent?.trim() === ${JSON.stringify(labelText)};
      });
    const field = labels[${occurrence}]?.querySelector("select");
    if (!(field instanceof HTMLSelectElement)) return false;
    field.value = ${JSON.stringify(value)};
    field.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  })()`);

  assert(changed, `Select not found for label "${labelText}"`);
}

async function fillByLabel(evaluate, labelText, value) {
  const changed = await evaluate(`(() => {
    const label = [...document.querySelectorAll("label")].find((candidate) => {
      const labelSpan = candidate.querySelector(":scope > span");
      return labelSpan?.textContent?.trim() === ${JSON.stringify(labelText)};
    });
    const field = label?.querySelector("input, textarea");
    if (
      !(field instanceof HTMLInputElement) &&
      !(field instanceof HTMLTextAreaElement)
    ) {
      return false;
    }
    const prototype =
      field instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    if (setter === undefined) return false;
    setter.call(field, ${JSON.stringify(value)});
    field.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()`);

  assert(changed, `Field not found for label "${labelText}"`);
}

async function stopProcess(processHandle) {
  if (processHandle === null || processHandle.exitCode !== null) {
    return;
  }

  processHandle.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => processHandle.once("exit", resolve)),
    new Promise((resolve) => setTimeout(resolve, 2_000)),
  ]);
}

function createGmailImport({
  messageId,
  subject,
  senderName,
  senderEmail,
  companyName,
  quantity,
}) {
  const receivedAt = "2026-07-31T08:00:00.000Z";
  const requestId = `rfq-gmail-${messageId}`;
  const email = {
    id: messageId,
    fixtureId: `gmail-${messageId}`,
    source: "gmail",
    subject,
    fromName: senderName,
    fromEmail: senderEmail,
    receivedAt,
    body: `Клейкая упаковочная лента KT-50, ${quantity ?? "количество не указано"}.`,
    attachments: [],
    isSynthetic: false,
  };
  const proposedImport = {
    email,
    result: {
      request: {
        id: requestId,
        sourceMessageId: messageId,
        companyName,
        contactName: senderName,
        contactEmail: senderEmail,
        contactPhone: null,
        items: [
          {
            id: `${requestId}-item-1`,
            name: "Клейкая лента упаковочная",
            sku: "KT-50",
            quantity,
            unit: quantity === null ? null : "roll",
            notes: "50 мм × 66 м",
            confidence: quantity === null ? "medium" : "high",
          },
        ],
        overallConfidence: quantity === null ? "medium" : "high",
        deliveryDeadline: null,
        deliveryAddress: null,
        status: "needs_review",
        managerId: null,
        receivedAt,
        responseDeadline: null,
        nextFollowUpAt: null,
        nextFollowUpNote: null,
        issues:
          quantity === null
            ? [
                {
                  id: `issue-${requestId}-quantity`,
                  fieldPath: "items.0.quantity",
                  kind: "missing",
                  message: "Не распознано количество",
                  resolved: false,
                },
              ]
            : [],
        activities: [
          {
            id: `activity-${requestId}-created`,
            type: "created",
            createdAt: receivedAt,
            description: "RFQ автоматически найдено во входящих Gmail",
            actorManagerId: null,
          },
          {
            id: `activity-${requestId}-parsed`,
            type: "parsed",
            createdAt: receivedAt,
            description:
              "Классификация и данные получены одним AI-запросом и проверены Zod",
            actorManagerId: null,
          },
        ],
        createdAt: receivedAt,
        updatedAt: receivedAt,
      },
    },
  };

  return proposedImport;
}

function createGmailSyncFixture() {
  const rfqImport = createGmailImport({
    messageId: "e2e-gmail-rfq",
    subject: "Запрос цены на ленту KT-50",
    senderName: "Анна Смирнова",
    senderEmail: "anna@customer.example",
    companyName: "ООО «ТестПак»",
    quantity: 20,
  });
  const uncertainImport = createGmailImport({
    messageId: "e2e-gmail-uncertain",
    subject: "Вопрос по упаковочной ленте",
    senderName: "Олег Петров",
    senderEmail: "oleg@prospect.example",
    companyName: null,
    quantity: null,
  });

  return {
    checkedAt: "2026-08-01T08:00:00.000Z",
    stats: {
      checked: 3,
      rfq: 1,
      notRfq: 1,
      uncertain: 1,
      duplicates: 0,
      errors: 0,
    },
    imports: [rfqImport],
    reviewCandidates: [
      {
        messageId: uncertainImport.email.id,
        reason:
          "Есть интерес к товару, но нет явной просьбы о цене или покупке.",
        email: uncertainImport.email,
        proposedImport: uncertainImport,
      },
    ],
    processedMessageIds: [
      rfqImport.email.id,
      "e2e-gmail-not-rfq",
      uncertainImport.email.id,
    ],
  };
}

async function run() {
  await access(join(projectRoot, ".next", "BUILD_ID"), constants.R_OK).catch(
    () => {
      throw new Error("Production build is missing. Run npm run build first.");
    },
  );

  const chromiumPath = await findChromium();
  const profileDirectory = await mkdtemp(join(tmpdir(), "rfq-desk-e2e-"));
  const serverOutput = { value: "" };
  const browserOutput = { value: "" };
  let serverHandle = null;
  let browserHandle = null;
  let client = null;

  try {
    serverHandle = spawn(
      process.execPath,
      [
        join(projectRoot, "node_modules", "next", "dist", "bin", "next"),
        "start",
        "--port",
        String(appPort),
      ],
      {
        cwd: projectRoot,
        env: {
          ...process.env,
          NODE_ENV: "production",
          OPENROUTER_API_KEY: "",
          GMAIL_CLIENT_ID: "",
          GMAIL_CLIENT_SECRET: "",
          GMAIL_REFRESH_TOKEN: "",
          GMAIL_USER_EMAIL: "",
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    serverHandle.stdout.on("data", (chunk) => {
      serverOutput.value = `${serverOutput.value}${chunk}`.slice(-20_000);
    });
    serverHandle.stderr.on("data", (chunk) => {
      serverOutput.value = `${serverOutput.value}${chunk}`.slice(-20_000);
    });
    await waitForHttp(`${baseUrl}/requests`, 20_000, serverHandle, serverOutput);

    browserHandle = spawn(
      chromiumPath,
      [
        "--headless",
        "--no-sandbox",
        "--single-process",
        "--no-zygote",
        "--disable-gpu",
        `--remote-debugging-port=${cdpPort}`,
        `--user-data-dir=${profileDirectory}`,
        "about:blank",
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    browserHandle.stdout.on("data", (chunk) => {
      browserOutput.value = `${browserOutput.value}${chunk}`.slice(-20_000);
    });
    browserHandle.stderr.on("data", (chunk) => {
      browserOutput.value = `${browserOutput.value}${chunk}`.slice(-20_000);
    });

    const webSocketUrl = await waitForCdp(
      15_000,
      browserHandle,
      browserOutput,
    );
    client = createCdpClient(webSocketUrl);
    await client.open();
    await client.command("Runtime.enable");
    await client.command("Network.enable");
    await client.command("Page.enable");
    await client.command("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await client.command("Page.navigate", { url: `${baseUrl}/requests` });
    await waitFor(
      client.evaluate,
      `document.querySelector("h1")?.textContent === "Очередь запросов"`,
      "request queue",
    );
    assert(
      await client.evaluate(
        `document.querySelectorAll(".request-table tbody tr").length === 4`,
      ),
      "The initial queue must contain four requests",
    );
    const receivedAtTexts = await client.evaluate(
      `[...document.querySelectorAll("time.received-at")]
        .map((element) => element.textContent?.trim() ?? "")`,
    );
    assert(
      receivedAtTexts.includes("25 июл., 15:20"),
      `The deterministic received date was not rendered: ${receivedAtTexts.join(" | ")}`,
    );
    assert(
      !receivedAtTexts.some((text) => text.includes("июля")),
      `A locale-dependent received date was rendered: ${receivedAtTexts.join(" | ")}`,
    );

    await clickByText(client.evaluate, "button", "Проверить входящие");
    await waitFor(
      client.evaluate,
      `document.body.innerText.includes(
        "Gmail не настроен. Добавьте серверные OAuth-переменные окружения."
      )`,
      "safe missing Gmail configuration error",
    );

    const gmailSyncResponseBody = Buffer.from(
      JSON.stringify(createGmailSyncFixture()),
      "utf8",
    ).toString("base64");
    client.on("Fetch.requestPaused", async ({ requestId, request }) => {
      if (request.url === `${baseUrl}/api/gmail/sync`) {
        await client.command("Fetch.fulfillRequest", {
          requestId,
          responseCode: 200,
          responseHeaders: [
            { name: "Content-Type", value: "application/json; charset=utf-8" },
          ],
          body: gmailSyncResponseBody,
        });
        return;
      }

      await client.command("Fetch.continueRequest", { requestId });
    });
    await client.command("Fetch.enable", {
      patterns: [
        {
          urlPattern: `${baseUrl}/api/gmail/sync`,
          requestStage: "Request",
        },
      ],
    });
    await clickByText(client.evaluate, "button", "Проверить входящие");
    await waitFor(
      client.evaluate,
      `document.body.innerText.includes("Проверено писем: 3") &&
        document.body.innerText.includes("Найдено RFQ: 1") &&
        document.body.innerText.includes("Пропущено не-RFQ: 1") &&
        document.body.innerText.includes("Требуют проверки: 1")`,
      "automatic Gmail classification summary",
    );
    assert(
      await client.evaluate(
        `document.querySelectorAll(".request-table tbody tr").length === 5`,
      ),
      "A detected Gmail RFQ must be added to the queue",
    );
    assert(
      await client.evaluate(
        `document.querySelector(".gmail-review-panel")?.textContent?.includes(
          "Есть интерес к товару, но нет явной просьбы о цене или покупке."
        ) === true`,
      ),
      "An uncertain Gmail message must be shown outside the RFQ queue",
    );
    assert(
      await client.evaluate(`(() => {
        const card = [...document.querySelectorAll(".metric-card")]
          .find((candidate) => candidate.textContent?.includes("Требуют проверки"));
        return card?.querySelector("strong")?.textContent?.trim() === "1";
      })()`),
      "Dashboard and Gmail summary must show the same review count",
    );
    await clickByText(client.evaluate, "button", "Импортировать как RFQ");
    await waitFor(
      client.evaluate,
      `document.querySelector(".gmail-review-panel") === null &&
        document.querySelectorAll(".request-table tbody tr").length === 6 &&
        [...document.querySelectorAll(".gmail-sync-result span")]
          .some((element) => element.textContent?.trim() === "Требуют проверки: 0") &&
        (() => {
          const card = [...document.querySelectorAll(".metric-card")]
            .find((candidate) => candidate.textContent?.includes("Требуют проверки"));
          return card?.querySelector("strong")?.textContent?.trim() === "0";
        })()`,
      "manual import of an uncertain Gmail message",
    );
    await clickByText(client.evaluate, "button", "Сбросить демо");
    await waitFor(
      client.evaluate,
      `document.querySelectorAll(".request-table tbody tr").length === 4 &&
        document.querySelector(".gmail-review-panel") === null`,
      "reset after Gmail classification smoke",
    );
    await client.command("Fetch.disable");

    await clickByText(client.evaluate, "summary", "Демо и отладка");
    await clickByText(
      client.evaluate,
      "button",
      "Импортировать тестовое письмо",
    );
    await waitFor(
      client.evaluate,
      `document.querySelector('[role="dialog"]') !== null`,
      "import dialog",
    );
    await clickByText(client.evaluate, "button", "Вставить письмо");
    assert(
      await client.evaluate(
        `[...document.querySelectorAll("label > span")]
          .map((element) => element.textContent?.trim())
          .filter((text) =>
            ["Отправитель", "Email отправителя", "Тема", "Текст письма"].includes(text)
          ).length === 4`,
      ),
      "The manual email form must expose all four fields",
    );
    await clickByText(client.evaluate, "button", "Распознать запрос");
    await waitFor(
      client.evaluate,
      `document.body.innerText.includes(
        "Заполните отправителя, корректный email, тему и текст письма."
      )`,
      "client-side manual email validation",
    );
    await fillByLabel(client.evaluate, "Отправитель", "Ирина Волкова");
    await fillByLabel(
      client.evaluate,
      "Email отправителя",
      "i.volkova@example.by",
    );
    await fillByLabel(client.evaluate, "Тема", "Тестовый запрос");
    await fillByLabel(
      client.evaluate,
      "Текст письма",
      "Нужно 12 рулонов стрейч-плёнки для тестового RFQ.",
    );
    await clickByText(client.evaluate, "button", "Распознать запрос");
    await waitFor(
      client.evaluate,
      `document.body.innerText.includes(
        "AI-парсинг не настроен: отсутствует серверный API-ключ."
      )`,
      "safe missing configuration error",
    );
    await clickByText(client.evaluate, "button", "Демо-письмо");
    await clickByText(client.evaluate, "button", "Запустить разбор");
    await waitFor(
      client.evaluate,
      `document.body.innerText.includes("Карточка создана")`,
      "successful deterministic import",
      5_000,
    );
    await clickByText(client.evaluate, "a", "Открыть карточку");
    await waitFor(
      client.evaluate,
      `document.querySelector("h1")?.textContent?.includes("СтройПак") === true`,
      "imported request detail",
    );

    assert(
      await client.evaluate(
        `document.querySelectorAll(".extracted-item")[1]?.querySelector("select")?.value === "package"`,
      ),
      "The parser must intentionally extract the second unit as package",
    );
    await selectByLabel(client.evaluate, "Ед. изм.", "roll", 1);
    await selectByLabel(client.evaluate, "SLA", "4h");
    await waitFor(
      client.evaluate,
      `[...document.querySelectorAll("button")].some((button) =>
        button.textContent?.trim() === "Подтвердить карточку" && !button.disabled
      )`,
      "enabled confirm button",
    );
    await clickByText(client.evaluate, "button", "Подтвердить карточку");
    await waitFor(
      client.evaluate,
      `document.body.innerText.includes("Запрос принят в работу")`,
      "confirmed state",
    );
    assert(
      await client.evaluate(
        `document.querySelector('select[value="manager-irina-sokolova"]') !== null ||
          [...document.querySelectorAll("label")].some((label) =>
            label.textContent?.includes("Менеджер") &&
            label.querySelector("select")?.value === "manager-irina-sokolova"
          )`,
      ),
      "The manager must be assigned automatically",
    );
    assert(
      await client.evaluate(
        `document.body.innerText.includes("Автоназначение: Категория «Гофроупаковка»")`,
      ),
      "The automatic assignment reason was not shown",
    );
    await clickByText(client.evaluate, "button", "Создать черновик");
    await waitFor(
      client.evaluate,
      `document.querySelector(".draft-editor textarea")?.value.length > 0`,
      "clarification draft",
    );

    const draft = await client.evaluate(
      `document.querySelector(".draft-editor textarea")?.value ?? ""`,
    );
    assert(
      draft.includes("срок поставки") && draft.includes("адрес доставки"),
      "Draft must ask only for the fixture missing fields",
    );
    assert(
      !draft.toLowerCase().includes("единиц"),
      "Draft must not ask about the corrected unit",
    );

    await clickByText(client.evaluate, "a", "← К очереди запросов");
    await waitFor(
      client.evaluate,
      `document.querySelector("h1")?.textContent === "Очередь запросов"`,
      "return to request queue",
    );
    const updatedRow = await client.evaluate(`(() => {
      const row = [...document.querySelectorAll(".request-table tbody tr")]
        .find((candidate) => candidate.textContent?.includes("СтройПак"));
      return row?.textContent?.replace(/\\s+/g, " ").trim() ?? "";
    })()`);
    assert(updatedRow.includes("В работе"), "Updated status was not shown");
    assert(updatedRow.includes("Ирина Соколова"), "Manager was not shown");
    assert(
      await client.evaluate(
        `document.querySelectorAll(".request-table tbody tr").length === 5`,
      ),
      "The updated queue must contain the imported request",
    );
    assert(
      client.runtimeErrors.length === 0,
      `Console errors: ${client.runtimeErrors.join(" | ")}`,
    );
    assert(
      client.failedRequests.length === 0,
      `Failed requests: ${client.failedRequests.join(" | ")}`,
    );

    console.log(
      JSON.stringify(
        {
          browser: chromiumPath,
          viewport: "1440x1000",
          queueRowsBefore: 4,
          queueRowsAfter: 5,
          correctedUnit: "roll",
          assignedManager: "Ирина Соколова",
          updatedStatus: "В работе",
          manualModeValidated: true,
          missingKeyErrorVisible: true,
          missingGmailConfigurationVisible: true,
          automaticGmailDetectionValidated: true,
          uncertainReviewValidated: true,
          gmailCountersConsistent: true,
          draftGenerated: true,
          deterministicReceivedAt: "25 июл., 15:20",
          consoleErrors: client.runtimeErrors.length,
          failedRequests: client.failedRequests.length,
        },
        null,
        2,
      ),
    );
    console.log("E2E smoke passed");
  } finally {
    client?.close();
    await stopProcess(browserHandle);
    await stopProcess(serverHandle);
    await rm(profileDirectory, { recursive: true, force: true });
  }
}

run().catch((error) => {
  console.error(error instanceof Error ? error.stack : error);
  process.exitCode = 1;
});
