import { mockEmailSchema } from "../schemas";

export const PRIMARY_MOCK_EMAIL_FIXTURE_ID = "email-stroypak-rfq";

export const primaryMockEmail = mockEmailSchema.parse({
  id: "message-stroypak-001",
  fixtureId: PRIMARY_MOCK_EMAIL_FIXTURE_ID,
  source: "fixture",
  subject: "Запрос на упаковочные материалы",
  fromName: "Алексей Петров",
  fromEmail: "a.petrov@stroypak-demo.ru",
  receivedAt: "2026-07-27T08:42:00+03:00",
  body: `Добрый день!

Просим подготовить предложение для ООО «СтройПак»:

1. Гофрокороб 400×300×200 — 500 шт.
2. Стрейч-плёнка 500 мм, 20 мкм — 20 рулонов.
3. Скотч прозрачный 48 мм × 100 м — 100 шт.

С уважением,
Алексей Петров`,
  attachments: [
    {
      id: "attachment-stroypak-001",
      name: "Заявка_СтройПак.xlsx",
      kind: "spreadsheet",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    },
  ],
  isSynthetic: true,
});

export const seedRequestEmails = mockEmailSchema.array().parse([
  {
    id: "message-seed-001",
    fixtureId: "seed-beltara-rfq",
    source: "fixture",
    subject: "Запрос на архивные короба",
    fromName: "Наталья Воронова",
    fromEmail: "n.voronova@beltara-demo.by",
    receivedAt: "2026-07-27T08:10:00+03:00",
    body: `Добрый день!

Просим предложить архивные короба размером 480×320×300 мм — 300 штук.

Доставка нужна до 3 августа на склад:
Минск, ул. Промышленная, 18.

Короба будут использоваться для хранения бухгалтерских документов формата А4.
Нужна конструкция с отдельной крышкой и прорезными ручками на боковых стенках.
Просим указать материал и марку картона в спецификации к предложению.

Каждый короб должен выдерживать штабелирование в пять рядов при полной загрузке.
Печать логотипа не требуется, цвет картона — натуральный бурый.
Допустима поставка одной партией; разгрузку выполним своими силами.

Во вложении направляем таблицу с основными размерами и схемой размещения на складе.
Если указанный размер не является стандартным, предложите ближайший серийный вариант
и отдельно отметьте отличие в габаритах.

Будем ждать ответ сегодня.

С уважением,
Наталья Воронова
ООО «БелТара»`,
    attachments: [
      {
        id: "attachment-seed-001",
        name: "Спецификация_короба.xlsx",
        kind: "spreadsheet",
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    ],
    isSynthetic: true,
  },
  {
    id: "message-seed-002",
    fixtureId: "seed-molprocess-rfq",
    source: "fixture",
    subject: "Термоусадочная плёнка для производства",
    fromName: "Сергей Левченко",
    fromEmail: "s.levchenko@molprocess-demo.by",
    receivedAt: "2026-07-27T07:35:00+03:00",
    body: `Коллеги, добрый день.

Нужна термоусадочная плёнка шириной 450 мм — 60 рулонов.
Поставка ориентировочно в первую неделю августа.

Толщину плёнки и адрес доставки готовы подтвердить дополнительно.

Сергей Левченко
ЗАО «МолПроцесс»`,
    attachments: [
      {
        id: "attachment-seed-002",
        name: "Требования_к_плёнке.pdf",
        kind: "pdf",
        mimeType: "application/pdf",
      },
    ],
    isSynthetic: true,
  },
  {
    id: "message-seed-003",
    fixtureId: "seed-logistic-plus-rfq",
    source: "fixture",
    subject: "Стрейч-плёнка и защитный уголок",
    fromName: "Ольга Миронова",
    fromEmail: "o.mironova@logistic-plus-demo.by",
    receivedAt: "2026-07-25T15:20:00+03:00",
    body: `Здравствуйте!

Запрашиваем:
1. Стрейч-плёнка машинная 500 мм, 23 мкм — 48 рулонов.
2. Уголок защитный картонный 50×50 — 1000 штук.

Адрес: Минский район, Колодищи, склад 4.
Желаемый срок поставки — до 30 июля.

Ольга Миронова
ООО «Логистик Плюс»`,
    attachments: [
      {
        id: "attachment-seed-003",
        name: "Заявка_ЛогистикПлюс.xlsx",
        kind: "spreadsheet",
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    ],
    isSynthetic: true,
  },
  {
    id: "message-seed-004",
    fixtureId: "seed-promnews-message",
    source: "fixture",
    subject: "Еженедельный обзор упаковочного рынка",
    fromName: "Редакция рассылки",
    fromEmail: "digest@promnews-demo.by",
    receivedAt: "2026-07-26T17:15:00+03:00",
    body: `Добрый день!

Направляем еженедельный обзор новостей промышленной упаковки.
Письмо не содержит запроса на цену или коммерческое предложение.

Редакция «ПромНовости»`,
    attachments: [],
    isSynthetic: true,
  },
]);
