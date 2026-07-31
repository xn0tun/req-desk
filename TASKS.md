# RFQ Desk — Implementation Tasks

## Правила выполнения

- Этапы выполняются последовательно.
- Сначала достигается работающий вертикальный slice, затем расширение и polish.
- После каждого этапа обязательны `npm run lint` и `npm run build`.
- Команда считается проверкой только при успешном завершении; ручной просмотр не заменяет build.
- Любое изменение scope или заметное техническое решение фиксируется в `DECISIONS.md`.

## 0. Setup

**Статус: выполнено 2026-07-27.**

Фактически проверено: `npm install`, `npm run lint`, `npm run build`, `npm test`; локальный dev server вернул HTTP 200. Vitest настроен без тестовых файлов — доменные тесты остаются этапом 7.

### Scope

- создать минимальный Next.js App Router проект с TypeScript strict и Tailwind;
- добавить Zod;
- настроить scripts `dev`, `lint`, `build`;
- создать пустые каталоги только по мере появления их первого файла;
- добавить базовые metadata и русский `lang`;
- убедиться, что стартовая страница собирается.

### Критерии готовности

- приложение запускается локально;
- `tsconfig` использует strict mode;
- Tailwind применяет базовые стили;
- нет лишних runtime-зависимостей;
- пять проектных документов сохранены.

### Команды проверки

```bash
npm run lint
npm run build
```

### Не делать

- не создавать экраны продукта;
- не добавлять UI kit, state library, auth, database или API;
- не добавлять test framework до этапа, где появляется тестируемая логика.

## 1. Domain schemas and demo data

**Статус: выполнено 2026-07-27.**

Фактически проверено: `npm run lint`, `npm test` (5 файлов, 19 тестов), `npm run build`. Добавлены strict Zod-схемы, вычисляемые SLA/missing-field rules, четыре seed-запроса, отдельное письмо «СтройПак», детерминированный parser и session reducer с reset.

### Scope

- описать Zod-схемы и вывести из них TypeScript-типы;
- реализовать чистые правила completeness, overdue, SLA и next step;
- создать синтетических менеджеров, письма, вложения и RFQ seed;
- создать фиксированное демо-время;
- реализовать контракт parser и детерминированный mock adapter;
- реализовать session reducer и reset.

### Критерии готовности

- каждый fixture проходит Zod-проверку;
- минимум один fixture содержит намеренно отсутствующее/сомнительное поле;
- seed содержит примеры unassigned, overdue и without next step;
- mock parser не обращается к сети и стабильно возвращает одинаковый результат;
- domain и demo data не импортируют React-компоненты.

### Команды проверки

```bash
npm run lint
npm run build
```

### Не делать

- не строить UI;
- не читать настоящие PDF/Excel;
- не использовать случайность, LLM или текущие внешние данные;
- не добавлять backend и persistence.

## 2. App shell and request queue

**Статус: выполнено 2026-07-27.**

Фактически проверено: `npm run lint`, `npm test` (6 файлов, 23 теста), `npm run build`, production `/requests` вернул HTTP 200. Browser QA выполнен в Chromium на локальном production build при viewport 1440×900, 768×900 и 390×844: проверены редирект `/`, поиск, empty state, сброс, фильтры статуса и ответственного, focus states, loading/error states, отсутствие document overflow и console errors на `/requests`. Из-за запрета loopback внутри browser sandbox SSR и собранные Next.js assets подавались тому же Chromium через локальный request interception; приложение не публиковалось.

По итогам QA исправлены обрезание SLA-колонки на desktop и отсутствие route-level loading/error boundaries.

### Scope

- создать desktop-first app shell с навигацией «Запросы» и «Обзор»;
- подключить `DemoProvider`;
- собрать общую очередь с основными колонками;
- добавить metric cards, поиск, фильтр по статусу и фильтр по менеджеру;
- заметно выделить просроченные и неназначенные запросы;
- сохранить таблицу рабочей на узком viewport через локальную горизонтальную прокрутку.

### Критерии готовности

- очередь показывает согласованные domain selectors;
- поиск и фильтры дают предсказуемые наборы;
- empty state понятен;
- UI явно помечен как демо с синтетическими данными.

### Команды проверки

```bash
npm run lint
npm run build
```

### Не делать

- не реализовывать импорт, карточку запроса, редактирование, подтверждение или черновик;
- не добавлять экран аналитики;
- не добавлять глобальный поиск, pagination, bulk actions или drag-and-drop;
- не загружать реальные файлы.

## 3. Request detail view

**Статус: выполнено 2026-07-27.**

Реализована локально редактируемая split-view карточка для четырёх seed-запросов. Проверки: `npm run lint`, `npm test` (5 файлов, 25 тестов) и `npm run build` прошли. Browser QA на 1440×1000 и 390×844 подтвердил переход из очереди и возврат, одновременную видимость письма и extraction на desktop, внутреннюю прокрутку длинного письма, inline validation, заметный focus state, сброс локальных правок и отсутствие горизонтального переполнения; ошибок console/page не обнаружено.

### Scope

- собрать `/requests/[requestId]` как desktop split-view;
- слева одновременно показать отправителя, тему, дату, полный текст письма, mock-вложения и mock-превью первого вложения;
- справа показать локально редактируемые company, contact, email и line items;
- показать quantity, unit, specification, confidence и parsing warnings;
- реализовать локальное добавление/удаление позиции;
- показать missing fields, локальный выбор менеджера, срок первого действия, SLA и activity;
- не записывать правки в очередь или общий session state.

### Критерии готовности

- оригинал письма и результат извлечения видны одновременно на desktop;
- локальная правка немедленно обновляет missing fields и inline validation;
- отрицательное/нулевое количество отмечается как ошибка;
- SLA вычисляется domain rule, а не JSX;
- переход из очереди и возврат назад работают;
- длинный текст письма прокручивается внутри source panel;
- узкий viewport складывает колонки без document overflow.

### Команды проверки

```bash
npm run lint
npm test
npm run build
```

### Не делать

- не добавлять каталог товаров и автокомплит из внешнего источника;
- не рассчитывать цену или наличие;
- не добавлять audit log production-уровня.
- не реализовывать импорт, глобальное сохранение, подтверждение, черновик ответа или real email.

## 4. End-to-end demo interaction

**Статус: выполнено 2026-07-27.**

Добавлены единый `DemoProvider`/reducer, фиксированный импорт «СтройПак» с loading 1000 мс, исправление единицы, назначение, выбор SLA, guarded confirmation, activity log, редактируемый и копируемый черновик только по missing fields, явное подтверждение без отправки и полный reset. Состояние согласовано между карточкой, очередью и метриками и живёт только до refresh/reset.

Фактически проверено: `npm run lint`, `npm test` (8 файлов, 32 теста) и `npm run build` прошли. В локальном Chromium на 1440×1000 пройден путь queue → import → card → unit correction → assignment → SLA → confirmation → draft → copy → no-send confirmation → queue → reset; импорт занял 1013 мс, очередь выросла с 4 до 5 строк, active metric — с 3 до 4. На 390×844 document overflow отсутствует, таблица прокручивается внутри панели; runtime errors и failed requests отсутствуют.

### Scope

- назначить менеджера и deadline;
- дать выбрать фиксированный SLA, который задаёт deadline;
- подтвердить запрос в работу;
- сгенерировать детерминированный черновик только по отсутствующим полям;
- разрешить редактирование и копирование черновика;
- явно подтвердить черновик без отправки письма;
- реализовать «Сбросить демо»;
- обеспечить полный основной сценарий без ручной перезагрузки.

### Критерии готовности

- сценарий из `PRODUCT_SPEC.md` проходит от импорта до обновлённой очереди;
- подтверждение меняет status только при валидном запросе;
- черновик связан только с текущими missing fields;
- копирование не называется отправкой;
- подтверждение черновика показывает «В демо письмо не отправляется»;
- reset полностью восстанавливает seed;
- состояние согласовано между очередью и карточкой.

### Команды проверки

```bash
npm run lint
npm test
npm run build
```

### Не делать

- не отправлять email;
- не добавлять optimistic server flows, retries или background jobs;
- не добавлять notifications вне текущей вкладки.

## 5. Overdue and analytics

**Статус: выполнено 2026-07-28.**

Добавлены отдельные маршруты `/overdue` и `/analytics`. Первый показывает deadline, длительность просрочки, ответственного и последний следующий шаг; второй — шесть согласованных показателей и одну CSS-визуализацию полноты данных. `/overview` оставлен как redirect на `/analytics`.

Фактически проверено: `npm run lint`, `npm test` (8 файлов, 34 теста) и `npm run build` прошли. Browser QA на 1440×1000 подтвердил исходные показатели `3 / 23 мин / 1 / 1 / 2 / 94%` и пересчёт после полного demo flow до `4 / 21 мин / 1 / 1 / 2 / 88%`; просроченный запрос показывает 17 часов, Максима Орлова и отсутствие следующего шага. На 390×844 document overflow отсутствует, таблица прокручивается внутри панели; runtime errors и failed requests отсутствуют. Reset возвращает исходные значения.

### Scope

- собрать `/overdue` с сортировкой по длительности просрочки;
- показать deadline, длительность просрочки, ответственного и последний следующий шаг;
- собрать `/analytics` с запросами за последние 7 дней, средним временем первого назначения, unassigned, overdue, without follow-up и средней полнотой данных;
- использовать одну простую CSS-визуализацию полноты активных RFQ;
- обеспечить переход из строк просрочек и полноты в карточку;
- пересчитывать обе страницы из общего session state.

### Критерии готовности

- значения совпадают с очередью при одном и том же demo state;
- после import, assignment и follow-up показатели пересчитываются сразу;
- среднее время назначения использует первое подтверждённое activity назначения;
- полнота рассчитывается по шести ключевым полям источника;
- нет декоративных метрик без операционного смысла;
- страницы понятны без отдельной легенды;
- нет chart library и второго источника бизнес-правил.

### Команды проверки

```bash
npm run lint
npm test
npm run build
```

### Не делать

- не строить BI dashboard, графический конструктор или экспорт;
- не добавлять revenue, conversion и forecast без данных;
- не добавлять тяжёлую chart library;
- не вводить второй источник вычислений.

## 6. UI polish

**Статус: выполнено 2026-07-28.**

Проведён визуальный аудит иерархии, плотности, контраста, статусов, предупреждений, отступов, таблиц, карточки, forms, hover/focus, loading, empty, error и disabled states. Исправлены только подтверждённые проблемы: нейтральные route-state тексты, заметный processing-state импорта, перенос фокуса в открытый dialog, баланс колонок очереди и hover-подсказки для потенциально обрезанных значений.

Фактически проверено: `npm run lint`, `npm test` (8 файлов, 34 теста) и `npm run build` прошли. Browser QA на 1440×1000 подтвердил focus ring, hover таблицы, отсутствие desktop overflow и внутренней прокрутки таблицы, modal focus, loading/empty/error/disabled states, карточку, просрочки и аналитику. На 390×844 document overflow отсутствует, split-view складывается в одну колонку; runtime errors и failed requests отсутствуют.

### Scope

- выровнять типографику, spacing, таблицы, формы и status badges;
- настроить спокойную B2B-палитру и ясную визуальную иерархию;
- добавить hover, focus, disabled и error states;
- проверить длинные названия компаний и позиций;
- обеспечить разумное поведение на типичных desktop viewport;
- удалить декоративные элементы, не помогающие сценарию.

### Критерии готовности

- primary action очевиден на каждом шаге;
- предупреждения заметны, но не выглядят как аварийная панель;
- формы доступны с клавиатуры и имеют labels;
- нет горизонтального переполнения на согласованном desktop viewport;
- интерфейс выглядит как внутренний рабочий инструмент, а не marketing landing.

### Команды проверки

```bash
npm run lint
npm test
npm run build
```

### Не делать

- не создавать отдельный mobile experience;
- не добавлять animation library, theme system или иллюстрации;
- не имитировать сложный enterprise design system.

## 7. Tests

**Статус: выполнено и перепроверено 2026-07-28.**

Vitest покрывает schemas, missing fields, SLA, selectors, analytics, parser, draft generator и reducer happy/negative paths. Фактический итог повторного прогона: 8 test files, 34 tests passed; сеть не используется. Обязательные категории stage 7 уже были покрыты существующими тестами, поэтому дублирующие unit-файлы не добавлялись.

### Scope

- добавить Vitest, если эквивалентный runner ещё не настроен;
- покрыть schemas, domain rules, mock parser и reducer;
- протестировать happy path от import action до follow-up на уровне reducer;
- протестировать invalid quantity, incomplete confirmation, overdue и reset;
- держать fixtures общими для приложения и тестов без дублирования истины.

### Критерии готовности

- тесты детерминированы и не требуют сети;
- покрыты ключевые инварианты, а не детали разметки;
- каждый известный fixture проходит parser/schema contract;
- ошибочный fixture отклоняется контролируемо;
- test script документирован в `package.json`.

### Команды проверки

```bash
npm test
npm run lint
npm run build
```

### Не делать

- не гнаться за процентом coverage;
- не добавлять snapshot-heavy UI tests;
- не мокать реальные API, которых в продукте нет;
- не добавлять второй test runner.

## 8. Browser QA

**Статус: выполнено и перепроверено 2026-07-28.**

Добавлена команда `npm run e2e`: dependency-free CDP smoke поднимает локальный production server и проверяет queue → import → detail → unit correction → assignment → SLA → confirmation → draft → queue → updated status. Production build отдельно проверен в локальном Chromium 143 на 1440×1000 и 390×844: navigation, reset, duplicate import, invalid id, empty filters и responsive layout прошли; console errors, runtime exceptions и failed requests отсутствуют. Повторный импорт остаётся идемпотентным и теперь показывает честное сообщение о существующей карточке.

Встроенное browser-подключение вернуло `No browser is available`, а список браузеров был пуст. По ранее выданному разрешению использован уже имеющийся Chromium из локального Playwright cache; дополнительные skills, MCP-серверы и npm-зависимости не устанавливались. Полный протокол находится в `QA_REPORT.md`.

### Scope

- запустить production build локально;
- пройти основной сценарий в desktop browser;
- проверить фильтры, валидацию, копирование, навигацию и reset;
- проверить overview до и после назначения/follow-up;
- проверить console на runtime errors;
- повторить сценарий после исправления найденных дефектов.

### Критерии готовности

- walkthrough укладывается в 90–120 секунд без тупиков;
- UI не создаёт впечатления реальной отправки или сохранения;
- все обязательные действия доступны и дают видимый feedback;
- нет блокирующих console errors, сломанной навигации и переполнений;
- найденные дефекты исправлены либо явно занесены в документацию с влиянием на демо.

### Команды проверки

```bash
npm run lint
npm test
npm run build
npm run e2e
npm start
```

Затем выполнить browser QA в desktop viewport и записать фактический результат. Если для production server требуется отдельный script или port, использовать документированную команду проекта.

### Не делать

- не считать build заменой browser QA;
- не заявлять поддержку браузеров/viewport, которые не проверялись;
- не подключать внешний browser MCP, если встроенный browser QA доступен.

## 9. Documentation

**Статус: выполнено и финально проверено 2026-07-28.**

`README.md` завершён как самостоятельная инструкция по продукту, flow, стеку, запуску, проверкам, структуре, reset, ограничениям и будущим server-side точкам n8n/email/LLM. Создан `DEMO_SCRIPT.md` с точными кликами и дословным 105-секундным текстом диктора. `QA_REPORT.md`, `ARCHITECTURE.md` и `DECISIONS.md` согласованы с фактической реализацией.

Финальные проверки: `npm run lint` — exit 0; `npm test` — 8 файлов и 34 теста прошли; `npm run e2e` — exit 0, основной flow завершён со статусом «В работе», console errors и failed requests — 0; `npm run build` — exit 0, TypeScript и семь маршрутов собраны. Отдельный browser smoke production-сборки прошёл на 1440×1000 и 390×844: navigation, empty filters, invalid id, duplicate import, reset и responsive layout проверены, console/runtime/network ошибок нет.

Честно не выполнено и остаётся вне scope: запись и фактический тайминг видео, Vercel deployment, реальные n8n/email-интеграции, AI-функции кроме ручного текстового разбора, database/auth, cross-browser matrix и проверка реальных файлов. `git diff --check` недоступен, потому что каталог не является Git-репозиторием; отдельная проверка trailing whitespace в проектных Markdown-файлах прошла.

### Scope

- обновить README с запуском и коротким demo script;
- сверить `PRODUCT_SPEC.md`, `ARCHITECTURE.md` и реализованное поведение;
- записать итоговые решения и отклонения в `DECISIONS.md`;
- зафиксировать реально выполненные команды и QA-ограничения;
- проверить отсутствие недокументированных внешних интеграций.

### Критерии готовности

- новый разработчик может запустить демо по README;
- demo script соответствует интерфейсу и укладывается в целевое время;
- документы не обещают отсутствующие функции;
- итоговый scope совпадает с продуктовой целью;
- все проверки заявлены только при наличии фактического результата.

### Команды проверки

```bash
npm test
npm run lint
npm run build
npm run e2e
```

Дополнительно:

```bash
git diff --check
```

### Не делать

- не превращать документацию в roadmap production-системы;
- не добавлять неподтверждённые метрики эффективности;
- не скрывать известные ограничения демо.

## 10. Ручной AI-разбор письма

**Статус: выполнено и проверено 2026-07-29.**

Добавлены ручной режим импорта, `POST /api/rfq/parse`, strict OpenRouter
structured output, повторная Zod-валидация, безопасное преобразование в
существующий `RFQParseResult`, 20-секундный timeout и понятные UI-ошибки.
Fixture parser, confirmation и deterministic auto-assignment не изменены.

### Scope

- сохранить существующий fixture-flow;
- добавить режим ручной вставки отправителя, email, темы и текста;
- вызвать OpenRouter только через server-side Route Handler;
- получить strict structured output и повторно проверить его Zod;
- преобразовать результат в существующий `RFQParseResult` и `DemoState`;
- не менять confirmation и deterministic auto-assignment.

### Проверки

- валидный structured response;
- invalid JSON и Zod-invalid response;
- пустые позиции и неизвестная единица;
- provider error и timeout;
- старый mock flow;
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` и browser QA.

Фактически прошли: lint, typecheck, 11 файлов/63 теста, production build и
Chromium/CDP smoke на 1440×1000. Smoke проверил четыре поля ручного режима,
client-side validation, безопасную ошибку отсутствующего ключа и старый полный
fixture-flow; console errors и failed requests — 0. Live-вызов OpenRouter не
выполнялся, потому что API-ключ не предоставлен в текущей проверке.

## 11. Ручной Gmail-импорт одного тестового ящика

**Статус: реализовано 2026-07-30; финальные проверки перечисляются в итоговом отчёте.**

Исторический label-based контракт этого этапа заменён автообнаружением из этапа
12; MIME parser, OAuth boundary и session-дедупликация переиспользованы.

Добавлены `POST /api/gmail/sync`, прямой server-side OAuth/Gmail REST adapter,
рекурсивный MIME parser, session-дедупликация Gmail message ID, per-message
изоляция ошибок и AI fallback в «Требует ручного разбора». Состояние по-прежнему
живёт только в `DemoProvider`; fixture и ручной AI-flow сохранены.

### Scope

- один заранее настроенный Gmail-аккаунт и label `RFQ`;
- ручная проверка до 10 писем без изменения Gmail;
- исходный текст и метаданные вложений без чтения файлов;
- существующий OpenRouter parser и `RFQParseResult`;
- loading, время проверки, summary и понятные безопасные ошибки.

### Не делать

- OAuth UI, несколько аккаунтов, background sync, database или отправку;
- IMAP/Outlook, изменение Gmail labels/read-state или parsing файлов;
- возврат OAuth/OpenRouter секретов и raw provider errors в browser.

## 12. Автоматическое обнаружение RFQ во входящих Gmail

**Статус: реализовано 2026-08-01; фактические проверки фиксируются в `QA_REPORT.md`.**

### Scope

- получать до 20 message ID из `INBOX` по условию «непрочитано или получено за
  последние 7 дней» без пользовательского label;
- не изменять labels/read-state и не повторять успешно обработанные message ID;
- одним strict structured-output AI-запросом возвращать `rfq`, `not_rfq` или
  `uncertain`, краткую причину и extraction для `rfq`/`uncertain`;
- импортировать только `rfq`, учитывать `not_rfq` в статистике, а `uncertain`
  держать отдельно до действия «Импортировать как RFQ»;
- применять к Gmail RFQ существующий reducer helper и `assignManager`;
- изолировать fetch/classification/parsing error одного письма от остальных;
- сделать Gmail-проверку основным действием, а fixture/ручной текст перенести в
  «Демо и отладка».

### Критерии готовности

- summary показывает проверено, RFQ, не-RFQ, требуют проверки, дубликаты и ошибки;
- повторная синхронизация не вызывает AI для обработанных message ID;
- ошибка остаётся доступной для retry и не создаёт ложную RFQ-карточку;
- тесты покрывают русское/английское RFQ, рассылку, обычную переписку,
  `uncertain`, повтор, частичную ошибку и автоназначение;
- проходят lint, typecheck, unit tests, build и e2e.

### Не делать

- background jobs, cron, database, OAuth UI, Outlook/IMAP или отправку email;
- изменение Gmail labels/read-state и чтение содержимого вложений;
- второй алгоритм назначения или второй AI-запрос для явного RFQ.
