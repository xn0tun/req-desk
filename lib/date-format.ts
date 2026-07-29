type RussianMonthStyle = "short" | "long";

type RussianDateTimeFormatOptions = Readonly<{
  timeZone: string;
  month: RussianMonthStyle;
  year?: boolean;
}>;

type DateTimeParts = Readonly<{
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
}>;

const RUSSIAN_MONTHS = {
  short: [
    "янв.",
    "февр.",
    "мар.",
    "апр.",
    "мая",
    "июн.",
    "июл.",
    "авг.",
    "сент.",
    "окт.",
    "нояб.",
    "дек.",
  ],
  long: [
    "января",
    "февраля",
    "марта",
    "апреля",
    "мая",
    "июня",
    "июля",
    "августа",
    "сентября",
    "октября",
    "ноября",
    "декабря",
  ],
} as const satisfies Record<RussianMonthStyle, readonly string[]>;

const formatterByTimeZone = new Map<string, Intl.DateTimeFormat>();

function getPartFormatter(timeZone: string): Intl.DateTimeFormat {
  const existing = formatterByTimeZone.get(timeZone);

  if (existing !== undefined) {
    return existing;
  }

  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  formatterByTimeZone.set(timeZone, formatter);

  return formatter;
}

function toValidDate(value: string | Date): Date {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new RangeError("Date value must be valid");
  }

  return date;
}

function getDateTimeParts(value: string | Date, timeZone: string): DateTimeParts {
  const parts = getPartFormatter(timeZone).formatToParts(toValidDate(value));
  const values: Partial<Record<keyof DateTimeParts, string>> = {};

  for (const part of parts) {
    if (
      part.type === "year" ||
      part.type === "month" ||
      part.type === "day" ||
      part.type === "hour" ||
      part.type === "minute"
    ) {
      values[part.type] = part.value;
    }
  }

  if (
    values.year === undefined ||
    values.month === undefined ||
    values.day === undefined ||
    values.hour === undefined ||
    values.minute === undefined
  ) {
    throw new RangeError("Could not derive deterministic date parts");
  }

  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
  };
}

export function formatRussianDateTime(
  value: string | Date,
  options: RussianDateTimeFormatOptions,
): string {
  const parts = getDateTimeParts(value, options.timeZone);
  const month = RUSSIAN_MONTHS[options.month][Number(parts.month) - 1];

  if (month === undefined) {
    throw new RangeError("Could not derive a Russian month name");
  }

  if (options.year === true) {
    return `${parts.day} ${month} ${parts.year} г. в ${parts.hour}:${parts.minute}`;
  }

  return `${parts.day} ${month}, ${parts.hour}:${parts.minute}`;
}

export function getCalendarDateKey(
  value: string | Date,
  timeZone: string,
): string {
  const parts = getDateTimeParts(value, timeZone);

  return `${parts.year}-${parts.month}-${parts.day}`;
}
