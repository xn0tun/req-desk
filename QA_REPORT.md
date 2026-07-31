# QA report — этапы 7 и 8

Дата проверки: 2026-07-28.

## Среда

- локальная production-сборка Next.js 16.2.12;
- Node.js/npm из текущего окружения проекта;
- Google Chrome for Testing 143.0.7499.4, headless Chromium;
- desktop viewport: 1440×1000;
- узкий viewport: 390×844;
- только синтетические fixtures, без сети приложения и внешних API.

Встроенный browser-инструмент не был доступен: `getForUrl` вернул `No browser is available`, `browsers.list()` — пустой список. По ранее выданному разрешению проверка продолжена в уже установленном локальном Chromium. Новые skills, MCP-серверы, browser downloads и npm-пакеты не устанавливались.

## Unit tests

Восемь существующих Vitest-файлов покрывают обязательный минимальный набор:

- schemas — валидные и невалидные доменные данные;
- mock parser — детерминированность, намеренная ошибка `package`, отсутствие цен и неизвестный fixture;
- SLA — просрочка, сроки, completed/not-RFQ;
- draft generation — только отсутствующие поля и отсутствие лишних вопросов;
- request state transitions — import, correction/save, confirmation, draft, follow-up, incomplete confirmation и reset.

Дополнительно покрыты missing fields, request selectors и analytics selectors. Дублирующие unit-тесты не добавлялись.

## E2E smoke

Добавлен `scripts/e2e-smoke.mjs` и команда `npm run e2e`. Smoke выполнил:

1. открытие очереди с четырьмя seed-запросами;
2. импорт fixture «СтройПак»;
3. открытие карточки;
4. проверку исходной ошибочной единицы `package`;
5. исправление единицы на `roll`;
6. назначение Ирины Соколовой и SLA 4 часа;
7. подтверждение карточки;
8. создание черновика с вопросами только о сроке и адресе доставки;
9. возврат в очередь;
10. проверку пятой строки, статуса «В работе» и назначенного менеджера.

В этом прогоне: console errors — 0, failed requests — 0.

## Ручной browser QA

Проверено на production build:

- desktop: очередь, плотность таблицы, empty state и invalid-id state визуально просмотрены по screenshots;
- узкий viewport: document overflow отсутствует на очереди, карточке, аналитике и просрочках; таблица прокручивается внутри панели; split-view карточки складывается в одну колонку;
- navigation: `/requests` → `/overdue` → `/analytics` → `/requests`;
- основные кнопки: import, запуск разбора, закрытие dialog, сброс фильтров, reset demo, переход назад;
- reset demo: после импорта восстановлены четыре seed-запроса;
- duplicate import: два запуска оставили одну строку «СтройПак»;
- invalid id: `/requests/does-not-exist` показал «Запрос не найден», ссылка возврата сработала;
- empty filters: поиск без совпадений показал empty state, сброс восстановил четыре строки;
- console errors — 0;
- runtime exceptions — 0;
- failed requests — 0.

Временные доказательные screenshots были сохранены в `/tmp/rfq-qa-desktop-queue.png`, `/tmp/rfq-qa-empty-filter.png`, `/tmp/rfq-qa-invalid-id.png`, `/tmp/rfq-qa-narrow-queue.png` и `/tmp/rfq-qa-narrow-detail.png`.

## Найденные ошибки и исправления

1. Первый `npm run lint` после добавления e2e-скрипта завершился с 20 `no-undef` для Node/Web globals. В `eslint.config.mjs` добавлена узкая конфигурация только для `scripts/**/*.mjs`; повторный lint прошёл.
2. Duplicate import не создавал вторую запись, но ошибочно сообщал «Карточка создана». Dialog теперь показывает «Карточка уже есть в очереди. Повторная запись не создана». После исправления browser QA, lint, unit tests, build и e2e повторены.
3. Первый ручной QA-run остановился из-за слишком строгого text selector навигации, учитывавшего декоративный символ ссылки. Исправлен QA selector; приложение не менялось из-за этой ошибки, полный run повторён.

## Доказательства команд

Финальные прогоны:

```text
npm run lint
exit 0

npm test
Test Files  8 passed (8)
Tests       34 passed (34)
exit 0

npm run build
Compiled successfully
TypeScript completed
7/7 static pages generated
exit 0

npm run e2e
queueRowsBefore: 4
queueRowsAfter: 5
correctedUnit: roll
assignedManager: Ирина Соколова
updatedStatus: В работе
draftGenerated: true
consoleErrors: 0
failedRequests: 0
E2E smoke passed
exit 0
```

## Оставшиеся ограничения

- Проверен только локальный Chromium 143; Firefox, Safari и реальный mobile browser не проверялись.
- `npm run e2e` требует готовую production-сборку и доступный Chromium; при нестандартном пути нужен `CHROMIUM_PATH`.
- Session state намеренно сбрасывается при hard refresh и не синхронизируется между вкладками.
- Реальные email, файлы, API, auth, database, цены и наличие не тестировались, потому что их нет в scope демо.
- Screenshots в `/tmp` являются временными QA-артефактами, а не частью репозитория.

## Финальная перепроверка документационного этапа

Дата: 2026-07-28.

- `npm run lint` — exit 0;
- `npm test` — 8 файлов, 34 теста, exit 0;
- `npm run e2e` — основной flow пройден, console errors 0, failed requests 0, exit 0;
- `npm run build` — production build и TypeScript прошли, exit 0;
- отдельный production browser smoke — 1440×1000 и 390×844, navigation/empty/invalid-id/duplicate/reset прошли, console/runtime/network ошибок нет;
- README и `DEMO_SCRIPT.md` проверены на совпадение с фактическими маршрутами, контролами и ограничениями.
- `git diff --check` не выполнен: каталог не является Git-репозиторием; проверка trailing whitespace в проектных Markdown-файлах прошла.

Встроенная browser-сессия оставалась недоступной (`No browser is available`, список браузеров пуст), поэтому по ранее выданному разрешению использован существующий локальный Chromium без установки дополнительных инструментов.

## Дополнение: ручной AI-разбор

Дата: 2026-07-29.

Проверен новый путь «Импортировать новое письмо» → «Вставить письмо»:

- форма содержит отправителя, email отправителя, тему и текст письма;
- пустая форма показывает client-side ошибку и не отправляет запрос;
- production Route Handler без `OPENROUTER_API_KEY` возвращает
  `500 / MISSING_CONFIGURATION`, UI показывает русское сообщение без
  внутренних деталей;
- invalid JSON запроса возвращает `400 / INVALID_INPUT`;
- после возврата в режим «Демо-письмо» старый flow проходит до статуса
  «В работе», автоназначения Ирины Соколовой и черновика;
- Chromium/CDP viewport — 1440×1000, console errors — 0, failed requests — 0.

Финальный прогон:

```text
npm run lint
exit 0

npm run typecheck
exit 0

npm test
Test Files  11 passed (11)
Tests       63 passed (63)
exit 0

npm run build
Compiled successfully
TypeScript completed
8/8 static pages generated
/api/rfq/parse собран как dynamic Route Handler
exit 0

npm run e2e
manualModeValidated: true
missingKeyErrorVisible: true
updatedStatus: В работе
consoleErrors: 0
failedRequests: 0
exit 0
```

Интерактивная in-app browser-сессия снова была недоступна: runtime вернул
`No browser is available`, а список браузеров был пуст. Поэтому использован
репозиторный production Chromium/CDP smoke. Live-success OpenRouter не
проверялся: локальный API-ключ не читался и не предоставлялся; provider-path
покрыт изолированными тестами с подменённым `fetch`.

## Дополнение: ручной Gmail-импорт

Дата: 2026-07-30.

Проверен новый путь «Проверить почту» и его границы:

- unit-тесты рекурсивно разобрали `multipart/mixed` /
  `multipart/alternative`, plain-text приоритет, HTML fallback, отправителя и
  вложения с MIME-типами;
- unit-тест Gmail sync подтвердил label lookup, лимитный message list,
  пропуск известного message ID и преобразование нового письма через текущий
  AI-контракт;
- отдельный тест подтвердил AI fallback: оригинал сохранён, карточка
  импортирована как `needs_review`, ошибка учтена в summary;
- reducer-тест подтвердил дедупликацию одного `sourceMessageId` даже при другом
  request id;
- production Chromium/CDP smoke показал понятную ошибку отсутствующей Gmail
  конфигурации, затем успешно прошёл старый fixture/manual flow;
- console errors — 0, failed requests — 0.

Финальный прогон:

```text
npm run lint
exit 0

npm run typecheck
exit 0

npm test
Test Files  13 passed (13)
Tests       69 passed (69)
exit 0

npm run build
Compiled successfully
TypeScript completed
/api/gmail/sync и /api/rfq/parse собраны как dynamic Route Handlers
exit 0

npm run e2e
missingGmailConfigurationVisible: true
manualModeValidated: true
updatedStatus: В работе
consoleErrors: 0
failedRequests: 0
exit 0

git diff --check
exit 0
```

Next.js сообщил `EPERM` при попытке среды проверить закрытый для агента
`.env.local`, но build завершился с exit 0. Live-success Gmail и OpenRouter не
выполнялся: секреты не читались; внешние ветки покрыты изолированными
fetch-тестами. Интерактивный in-app browser снова был недоступен (`No browser
is available`, список пуст), поэтому визуальный in-app QA не заявляется;
использован репозиторный production Chromium/CDP smoke на 1440×1000. Точное
время 90–120-секундного walkthrough в этом дополнении не измерялось.

## Дополнение: автоматическое обнаружение RFQ во входящих Gmail

Дата: 2026-08-01.

Проверен переход с пользовательского label `RFQ` на автоматическую
классификацию Inbox:

- Gmail list test подтвердил `maxResults=20`, системный `labelIds=INBOX`, query
  `{is:unread newer_than:7d}`, `includeSpamTrash=false`, отсутствие label lookup
  и отсутствие изменяющих Gmail-запросов;
- OpenRouter test подтвердил один strict `json_schema` request с корневым
  объектом `gmail_rfq_analysis`, mailbox context и повторной Zod-валидацией;
- service/state tests покрыли явное русское RFQ, явное английское RFQ,
  рекламную рассылку, обычную внутреннюю переписку, `uncertain` без
  автоматической карточки, ручной импорт сомнительного письма, повторную
  синхронизацию, изоляцию ошибки одного письма и автоназначение через общий
  manager rule;
- production Chromium/CDP smoke на 1440×1000 проверил новое основное действие
  «Проверить входящие», безопасную ошибку отсутствующей Gmail-конфигурации,
  mocked success summary, добавление явного RFQ, отдельный блок `uncertain`,
  действие «Импортировать как RFQ», reset, раскрытие вспомогательного блока
  «Демо и отладка» и полный прежний fixture → correction → assignment →
  confirmation → draft flow;
- console errors — 0, failed requests — 0.

Финальный прогон:

```text
npm run lint
exit 0

npm run typecheck
exit 0

npm test
Test Files  13 passed (13)
Tests       77 passed (77)
exit 0

npm run build
Compiled successfully
TypeScript completed
/api/gmail/sync и /api/rfq/parse собраны как dynamic Route Handlers
exit 0

npm run e2e
viewport: 1440x1000
missingGmailConfigurationVisible: true
automaticGmailDetectionValidated: true
uncertainReviewValidated: true
manualModeValidated: true
updatedStatus: В работе
consoleErrors: 0
failedRequests: 0
exit 0
```

Build снова вывел `EPERM` при попытке проверить закрытый `.env.local`, но
завершился успешно. Live-success Gmail/OpenRouter не выполнялся: секреты не
читались и не выводились. Positive Gmail UI-path использовал mocked API response.
Поэтому реальная точность классификации и сохранение Gmail read-state/labels
подтверждаются архитектурой read-only GET adapter и изолированными тестами, но
не live-интеграционным прогоном. Точное время нового Gmail walkthrough 90–120
секунд не измерялось.

## Дополнение: focused Gmail counters/idempotency fix

Дата: 2026-08-01.

Подтверждены и исправлены две причины:

- Gmail summary держал `stats.uncertain` в локальном React state, а dashboard
  считал RFQ со статусом `needs_review`; значения имели разные источники и
  семантику;
- после `apply uncertain → import uncertain` stale повторный
  `apply_gmail_sync` мог снова добавить candidate: merge исключал только IDs из
  текущего `result.imports`, но не Gmail IDs уже созданных карточек.

После исправления last-sync stats и candidates находятся в `DemoState`, summary
и dashboard используют один selector, merge сохраняет одну запись на Gmail
message ID и блокирует уже импортированные Gmail IDs.

Regression tests покрыли:

- одинаковый sync result, dispatch два раза;
- два разных Gmail IDs с полностью одинаковым текстом;
- повторный sync одного message ID без повторного AI-вызова;
- импорт uncertain ровно один раз, повторный click и stale повторный dispatch;
- session-дедупликацию RFQ/not-RFQ и retryable error;
- равенство summary/dashboard counters до и после uncertain import.

Финальный прогон:

```text
npm run lint
exit 0

npm run typecheck
exit 0

npm test
Test Files  14 passed (14)
Tests       82 passed (82)
exit 0

npm run build
Compiled successfully
TypeScript completed
exit 0

npm run e2e
automaticGmailDetectionValidated: true
uncertainReviewValidated: true
gmailCountersConsistent: true
consoleErrors: 0
failedRequests: 0
exit 0
```

Build вывел прежнее sandbox-предупреждение `EPERM` для закрытого `.env.local`,
но завершился с exit 0. Live Gmail/OpenRouter не запускались; e2e positive path
использовал mocked API response.
