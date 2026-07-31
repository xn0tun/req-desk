# RFQ Desk — Architecture

## 1. Архитектурная цель

RFQ Desk — интерактивное микро-демо одного процесса: тестовое, вручную
вставленное или полученное из одного тестового Gmail-ящика письмо превращается
в проверенную карточку RFQ с ответственным, deadline, локальным черновиком и
follow-up. Основной walkthrough остаётся детерминированным; дополнительные
режимы используют узкие server-side AI- и Gmail-вызовы.

## 2. Стек

- Next.js App Router и React;
- TypeScript `strict`;
- Tailwind CSS и один локальный stylesheet;
- Zod как источник доменных и session-схем;
- React Context + `useReducer` для состояния одной вкладки;
- детерминированные TypeScript fixtures, mock parser и генератор черновика;
- server-side Route Handler и прямой OpenRouter `fetch` для ручного текста;
- server-side Gmail REST/OAuth `fetch` без SDK для ручной read-only проверки;
- Vitest для schema, domain, parser, selectors и reducer tests.

Нет backend database, browser storage, auth приложения, email SDK, Redux или
component library. Внешние API ограничены OpenRouter-анализом и read-only Gmail
sync одного заранее настроенного аккаунта.

## 3. Runtime-модель

`DemoProvider` создаёт валидированный `DemoState` из четырёх seed-запросов, их исходных писем и списка менеджеров. Состояние живёт только в памяти текущей вкладки. Обновление страницы или действие «Сбросить демо» возвращает seed.

Очередь, карточка, просрочки и аналитика читают одну коллекцию RFQ. Просрочка, SLA, полнота, readiness и наличие следующего шага вычисляются чистыми функциями. UI не хранит вторую копию этих бизнес-правил.

Форма карточки допускает промежуточно невалидный строковый ввод локально. В `DemoState` попадает только Zod-валидная проекция: некорректное количество или email превращаются в явный пропуск и блокируют подтверждение.

## 4. Структура

```text
app/
  api/rfq/parse/
    route.ts
  api/gmail/sync/
    route.ts
  layout.tsx
  page.tsx
  requests/
    page.tsx
    [requestId]/
      page.tsx
  overview/
    page.tsx
  globals.css
components/
  app-shell/
  request-queue/
  request-detail/
  overview/
  shared/
lib/
  schemas.ts
  types.ts
  labels.ts
  request-rules.ts
  request-selectors.ts
  overview-selectors.ts
  sla.ts
  mock-parser.ts
  ai-rfq-parser.ts
  gmail-message.ts
  gmail-sync.ts
  draft-generator.ts
  demo-clock.ts
  demo-state.tsx
  fixtures/
    emails.ts
    requests.ts
    managers.ts
tests/
  domain/
  services/
  state/
```

Абстрактные `utils/` и дополнительные слои не используются.

## 5. Доменная модель

Все модели заданы строгими Zod-схемами, TypeScript-типы выводятся через `z.infer`.

- `MockEmail`: источник, отправитель, тема, оригинальный текст, вложения с
  MIME-типами и fixture/session id.
- `RFQItem`: наименование, артикул, quantity, unit, notes и confidence.
- `ParsingIssue`: missing/uncertain issue с `fieldPath` и признаком разрешения.
- `RFQRequest`: источник, customer fields, позиции, workflow status, manager, deadline, delivery fields, follow-up и activity.
- `RFQExtraction`: строгий structured-output контракт AI с missing fields и общей уверенностью.
- `Manager`: идентификатор, имя, инициалы и active flag.
- `ActivityLogEntry`: тип, время, описание и actor.
- `ClarificationDraft`: request id, текст и детерминированные timestamps.
- `DemoState`: requests, emails, managers, drafts, обработанные Gmail message ID,
  отдельные review-candidates и stats последней Gmail-проверки одной вкладки.

Неизвестные значения представлены `null`, а не `undefined`.

## 6. Бизнес-правила

Подтверждение требует:

- компанию;
- валидный contact email;
- минимум одну позицию с наименованием, положительным количеством и единицей;
- менеджера;
- deadline первого действия;
- отсутствие открытого uncertain parsing issue.

Срок и адрес доставки не блокируют подтверждение: они остаются вопросами для черновика. Подтверждение означает только «принять в работу», не отправку предложения.

`overdue`, SLA, `isUnassigned`, `hasNextStep` и эффективный display status вычисляются из RFQ и фиксированного `DEMO_NOW`.

## 7. Session state и события

Reducer поддерживает только сценарий демо:

- добавить результат локального импорта;
- применить результат ручной Gmail-синхронизации, дедуплицировать source message
  id и отдельно хранить `uncertain` до решения пользователя;
- сохранить валидную проекцию карточки;
- подтвердить запрос при выполненном readiness-contract;
- создать или изменить локальный черновик;
- назначить follow-up;
- сбросить seed.

Reducer не выполняет сеть, не читает файлы и не обращается к browser storage. Значимые действия добавляются в activity log текущей сессии.

Gmail summary и dashboard review-counter читают один `getGmailFlowCounters`.
Число `uncertain` всегда выводится из текущих review-candidates. Reducer merge
идемпотентен по Gmail message ID и не восстанавливает candidate, если этот ID уже
присутствует среди импортированных Gmail-писем.

## 8. Детерминированные services

### Mock parser

`RfqParser` принимает `MockEmail` и возвращает `RFQParseResult`. Единственный импортируемый fixture «СтройПак» всегда даёт один результат; вторая позиция намеренно распознаётся как `20 package`, а доставка остаётся неизвестной. Неизвестный fixture возвращает контролируемую ошибку.

### AI parser

`POST /api/rfq/parse` принимает только Zod-валидные поля вручную вставленного
письма. Server-only helper вызывает OpenRouter со strict JSON Schema, повторно
проверяет ответ через Zod и один раз преобразует `article/specification` в
существующие `sku/notes`. Таймаут — 20 секунд; ошибки конфигурации, провайдера,
таймаута и невалидного ответа нормализуются без передачи ключа, полного письма
или provider payload в UI.

### Gmail sync

`POST /api/gmail/sync` принимает только Gmail message ID, уже обработанные в
текущей вкладке. Server-only adapter получает access token из OAuth refresh
token, запрашивает до 20 message ID с системным label `INBOX` и query
`{is:unread newer_than:7d}`, затем получает каждое письмо в формате `full`.
Чистый MIME parser предпочитает `text/plain`, использует очищенный `text/html`
как fallback и сохраняет только названия и MIME-типы вложений. Adapter выполняет
только Gmail GET-запросы и не меняет labels/read-state.

Для каждого нового письма общий OpenRouter boundary одним strict structured
output возвращает `classification`, `reason` и extraction. `rfq` сразу
преобразуется существующим `buildEmailRfqImport`; `not_rfq` не попадает в
domain-коллекцию; `uncertain` хранит proposed import отдельно до решения
пользователя. Ошибка одного письма изолирована и не помечает message ID
обработанным. Reducer применяет успешные Gmail imports через тот же
`importRequest`/`assignManager`, что и остальные источники.

### Генератор черновика

Чистая функция формирует редактируемый текст из контакта, позиций и открытых issues. Текст хранится отдельно от RFQ и никогда не отправляется.

### Mock-вложения

Превью — визуальная имитация известных fixture-данных. Реальные Excel/PDF не загружаются и не читаются.

## 9. Маршруты

- `/requests` — очередь, фильтры и локальный импорт;
- `/requests/[requestId]` — simultaneous source/extraction view и workflow;
- `POST /api/rfq/parse` — server-side AI-разбор вручную вставленного текста;
- `POST /api/gmail/sync` — server-side read-only Gmail sync одного ящика;
- `/overdue` — запросы с нарушенным SLA;
- `/analytics` — операционные показатели и полнота данных;
- `/overview` — redirect на `/analytics` для совместимости;
- `/` — redirect на `/requests`.

## 10. Границы UI

`app/` собирает маршруты, `components/` отображает состояние и ввод, `lib/` хранит схемы, правила, state и fixtures. Компоненты не рассчитывают SLA или просрочку самостоятельно.

Все действия явно названы как локальные. В интерфейсе нет цены, наличия, отправки email, реальной авторизации или сохранения в production.

## 11. Parser boundary

Mock parser, AI parser и Gmail adapter сходятся в существующем `RFQParseResult`
перед RFQ-коллекцией `DemoState`. Gmail sync дополнительно возвращает Zod-
валидированные stats, review-candidates и обработанные message ID. OAuth/
OpenRouter секреты читаются серверными модулями из окружения. Provider SDK,
upload/OCR pipeline, background retries и database не реализованы.

## 12. Проверки

- schema/domain/service/state tests — Vitest;
- `npm run lint`;
- `npm test`;
- `npm run build`;
- `npm run e2e` — один dependency-free Chromium/CDP smoke поверх готовой production-сборки;
- production browser QA полного сценария, отрицательной quantity-validation, filters, overdue, analytics, reset, focus и responsive layout.

E2E-скрипт не является вторым test runner: он использует Node.js API и Chromium DevTools Protocol, ищет локальный Chromium или принимает `CHROMIUM_PATH`. Snapshot-heavy UI tests не используются.

## 13. Зависимости

Runtime: `next`, `react`, `react-dom`, `zod`.

Development: `typescript`, `tailwindcss`, `eslint`, `vitest` и типы React/Node. Других зависимостей нет.
