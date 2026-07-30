import type {
  MissingFieldCode,
  RFQStatus,
  RFQUnit,
  SlaState,
} from "./types";

export const rfqStatusLabels = {
  new: "Новый",
  needs_review: "Требует ручного разбора",
  in_progress: "В работе",
  waiting_for_customer: "Ждём ответа клиента",
  overdue: "Просрочен",
  completed: "Завершён",
  not_rfq: "Не RFQ",
} satisfies Record<RFQStatus, string>;

export const rfqUnitLabels = {
  piece: "шт.",
  roll: "рулонов",
  package: "упаковок",
  meter: "м",
  kilogram: "кг",
  set: "комплектов",
} satisfies Record<RFQUnit, string>;

export const missingFieldLabels = {
  company_name: "Компания",
  contact_name: "Контактное лицо",
  contact_email: "Email контакта",
  items: "Позиции и количество",
  delivery_deadline: "Срок поставки",
  delivery_address: "Адрес доставки",
  manager: "Ответственный менеджер",
  response_deadline: "Срок ответа",
} satisfies Record<MissingFieldCode, string>;

export const slaStateLabels = {
  on_track: "В срок",
  due_today: "Сегодня",
  overdue: "Просрочено",
  completed: "Завершено",
  not_set: "Срок не назначен",
  not_applicable: "Не применяется",
} satisfies Record<SlaState, string>;
