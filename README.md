# RFQ Desk

RFQ Desk — локальное микро-демо внутренней web-панели для B2B-дистрибьютора промышленной упаковки. Панель превращает входящее письмо с RFQ в структурированную карточку, которую менеджер может проверить, назначить и принять в работу.

Seed-компании, fixture-письма, вложения и действия синтетические. Дополнительный
ручной режим может передать вставленный пользователем текст AI-провайдеру, но
не сохраняет его после обновления страницы. Ещё один дополнительный режим
вручную проверяет один настроенный тестовый Gmail-ящик. Это proof of concept
одного процесса, а не SaaS, CRM или production-система.

## Цель демо

За 90–120 секунд показать руководителю отдела продаж один сквозной результат: входящий запрос не остаётся бесхозным, исходное письмо можно сверить с извлечёнными данными, ошибку — исправить, менеджера и SLA — назначить, а недостающие сведения — превратить в безопасный черновик уточнения и follow-up.

Демо проверяет понятность и ценность workflow. Оно не доказывает качество реального AI-парсинга, готовность интеграций или экономический эффект.

## Реализованный flow

1. Очередь показывает четыре стартовых RFQ, статусы, ответственных, SLA и недостающие данные.
2. Кнопка «Проверить почту» получает до 10 писем с Gmail label `RFQ`,
   запускает существующий AI-разбор и добавляет их в ту же session-очередь.
3. Кнопка «Импортировать новое письмо» запускает фиксированный локальный parser для письма ООО «СтройПак».
   Альтернативный режим «Вставить письмо» отправляет четыре текстовых поля в
   server-side AI parser и открывает ту же карточку проверки.
4. После задержки 1000 мс в очереди появляется карточка с тремя позициями.
5. В карточке исходное письмо и extraction видны одновременно на desktop.
6. Пользователь исправляет намеренную ошибку parser: `20 упаковок` → `20 рулонов`.
7. Пользователь назначает менеджера, выбирает SLA и подтверждает карточку.
8. Статус меняется на «В работе», а значимые действия попадают в activity log.
9. Генератор создаёт черновик только по отсутствующим сроку и адресу доставки.
10. Черновик можно скопировать или подтвердить; приложение явно сообщает, что письмо не отправляется.
11. Пользователь назначает follow-up и возвращается в обновлённую очередь.
12. Страницы «Просроченные» и «Аналитика» пересчитываются из той же browser-сессии.
13. «Сбросить демо» полностью восстанавливает исходные fixtures.

Точный сценарий записи находится в [DEMO_SCRIPT.md](./DEMO_SCRIPT.md).

## Стек

- Next.js 16 с App Router;
- React 19;
- TypeScript в режиме `strict`;
- Tailwind CSS 4;
- Zod 4 как источник доменных схем и TypeScript-типов;
- React Context и reducer для состояния одной демо-сессии;
- прямой server-side Gmail REST/OAuth `fetch` без SDK;
- Vitest для unit-тестов;
- dependency-free Chromium/CDP smoke для основного browser flow.

Runtime-зависимости ограничены `next`, `react`, `react-dom` и `zod`.

## Запуск

Требуются Node.js и npm.

Создайте локальный файл `.env.local` по шаблону `.env.example`. Для режима
«Вставить письмо» и AI-анализа Gmail задайте server-side ключ OpenRouter.
Модель можно переопределить; по умолчанию используется
`openai/gpt-4.1-mini`.

```env
OPENROUTER_API_KEY=...
OPENROUTER_MODEL=openai/gpt-4.1-mini
```

```bash
npm install
npm run dev
```

Откройте `http://localhost:3000`. Обновление страницы возвращает исходное состояние.

## Настройка тестового Gmail

Интеграция рассчитана на один заранее подготовленный аккаунт и ручную проверку.
Она использует read-only scope и не меняет письма, labels или read-state.

1. В [Google Cloud Console](https://console.cloud.google.com/) создайте проект,
   включите Gmail API и настройте OAuth consent screen. Если приложение остаётся
   в режиме Testing, добавьте адрес тестового ящика в Test users.
2. Создайте OAuth 2.0 Client ID типа Web application и добавьте redirect URI
   `https://developers.google.com/oauthplayground`.
3. В [OAuth 2.0 Playground](https://developers.google.com/oauthplayground/)
   включите «Use your own OAuth credentials», вставьте Client ID/Client Secret,
   запросите scope `https://www.googleapis.com/auth/gmail.readonly`,
   авторизуйте тестовый ящик и обменяйте authorization code на токены. Скопируйте
   выданный refresh token.
4. В Gmail создайте label с точным именем `RFQ` и назначьте его тестовым письмам.
5. Добавьте значения только в локальный `.env.local`:

```env
GMAIL_CLIENT_ID=...
GMAIL_CLIENT_SECRET=...
GMAIL_REFRESH_TOKEN=...
GMAIL_USER_EMAIL=rfq-test@example.com
```

6. Перезапустите сервер. В `/requests` нажмите «Проверить почту».

Официальные справки: [OAuth для server-side web apps](https://developers.google.com/identity/protocols/oauth2/web-server),
[Gmail API scopes](https://developers.google.com/workspace/gmail/api/auth/scopes),
[messages.list](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list).
Не добавляйте `.env.local` в Git и не передавайте refresh token в browser или чат.

Production-режим:

```bash
npm run build
npm start
```

## Тесты и проверки

Unit-тесты:

```bash
npm test
```

Lint:

```bash
npm run lint
```

Typecheck:

```bash
npm run typecheck
```

Production build:

```bash
npm run build
```

E2E smoke запускается после успешного build:

```bash
npm run e2e
```

Smoke поднимает production server, проходит основной flow и завершает работу самостоятельно. Он ищет существующий локальный Chromium; при нестандартном пути задайте `CHROMIUM_PATH`:

```bash
CHROMIUM_PATH="/path/to/chromium" npm run e2e
```

Последний подробный протокол находится в [QA_REPORT.md](./QA_REPORT.md).

## Структура

```text
app/                    маршруты, layout, loading и error states
  api/rfq/parse/        server-side AI Route Handler
  api/gmail/sync/       server-side Gmail sync Route Handler
components/
  app-shell/            навигация, topbar и reset
  request-queue/        очередь, фильтры и локальный импорт
  request-detail/       карточка, correction, confirmation и draft
  overdue/              список просрочек
  analytics/            метрики и CSS-визуализация полноты
lib/
  fixtures/             синтетические письма, RFQ и менеджеры
  schemas.ts            Zod-схемы
  types.ts              типы, выведенные из Zod
  mock-parser.ts        детерминированный parser
  ai-rfq-parser.ts      OpenRouter structured output и domain mapping
  gmail-message.ts      чистый MIME parser Gmail payload
  gmail-sync.ts         OAuth, Gmail REST и per-message AI fallback
  demo-state.tsx        React Context и reducer
  request-rules.ts      missing fields и допустимость подтверждения
  sla.ts                SLA и просрочка
  draft-generator.ts    локальный черновик уточнения
  *-selectors.ts        вычисления очереди и аналитики
scripts/
  e2e-smoke.mjs         Chromium/CDP smoke
tests/                  unit-тесты домена, parser и reducer
DEMO_SCRIPT.md          точный сценарий 105-секундного видео
QA_REPORT.md            фактический протокол проверок
```

Основные маршруты:

- `/requests` — очередь, импорт fixture и ручная вставка письма;
- `/requests/[requestId]` — карточка и локальный workflow;
- `POST /api/rfq/parse` — server-side AI-разбор текста;
- `POST /api/gmail/sync` — server-side read-only Gmail sync;
- `/overdue` — просроченные запросы;
- `/analytics` — операционные метрики и полнота данных;
- `/overview` — redirect на `/analytics`;
- `/` — redirect на `/requests`.

## Сброс демо

Кнопка «Сбросить демо» в верхней панели:

- удаляет импортированный RFQ;
- отменяет локальные правки и назначения;
- удаляет черновики и follow-up;
- возвращает четыре стартовых запроса и исходные метрики;
- переводит пользователя в `/requests`.

Состояние также сбрасывается при hard refresh. `localStorage`, cookies и database не используются.

## Ограничения

- fixture parser по-прежнему распознаёт только заранее заданное письмо;
- AI parser зависит от доступности, лимитов и качества выбранной модели OpenRouter;
- Gmail sync зависит от OAuth refresh token, Gmail API и точного label `RFQ`;
- дедупликация Gmail message ID действует только в текущей вкладке;
- проверяются только первые 10 message ID, возвращённых Gmail для label `RFQ`;
- ошибка AI сохраняет письмо как «Требует ручного разбора»;
- вручную вставленный текст уходит внешнему AI-провайдеру;
- задержка импорта и демо-время фиксированы;
- Excel/PDF показаны как mock-превью, но файлы не читаются;
- состояние существует только в памяти текущей вкладки;
- данные не синхронизируются между пользователями или вкладками;
- Chromium smoke не является заявлением о cross-browser support;
- показатели аналитики вычисляются только из синтетических данных;
- Vercel deployment в рамках проекта не выполнялся.

## Что намеренно не реализовано

- IMAP, Outlook, почтовые webhooks и отправка email;
- Gmail OAuth UI, несколько ящиков, background sync и изменение писем;
- загрузка, OCR и parsing настоящих Excel/PDF;
- n8n и фоновые workflow;
- другие backend API и database;
- auth, роли доступа и multi-tenant SaaS;
- CRM, ERP, 1С и webhooks в эти системы;
- цены, наличие, коммерческие решения и автоматическое предложение;
- production retries, queues, monitoring и audit trail.

## Границы интеграции

Реализованы ручной LLM-разбор текста и read-only импорт из одного Gmail-ящика.
Остальное остаётся направлением расширения:

- **n8n:** внешний workflow может принимать события общей почты и передавать нормализованное письмо в будущий server-only Route Handler. Browser не должен обращаться к n8n напрямую.
- **Email:** текущий Gmail adapter только читает письма по label; отдельный
  draft/send adapter не реализован, автоматическая отправка не предполагается.
- **LLM:** текущий server-side adapter работает только с текстом; обработка
  вложений, fallback-модели, retries и наблюдаемость не реализованы.

Эти адаптеры должны находиться за серверной границей. Текущие UI-компоненты, доменные правила и Zod-контракты не должны зависеть от конкретного n8n, email- или LLM-провайдера.

## Готовность к preview

Локальный `npm run build` проходит без env-переменных; без
`OPENROUTER_API_KEY` fixture-flow работает, а AI route возвращает понятную
ошибку конфигурации. Это не означает production-ready: постоянного состояния,
полного security review, наблюдаемости и cross-browser проверки нет.
