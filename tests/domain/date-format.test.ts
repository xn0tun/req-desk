import { describe, expect, it } from "vitest";

import { formatRussianDateTime } from "../../lib/date-format";
import { DEMO_TIME_ZONE } from "../../lib/demo-clock";

describe("deterministic Russian date formatting", () => {
  it("uses a fixed Russian short month instead of browser locale text", () => {
    expect(
      formatRussianDateTime("2026-07-25T15:20:00+03:00", {
        timeZone: DEMO_TIME_ZONE,
        month: "short",
      }),
    ).toBe("25 июл., 15:20");
  });

  it("keeps the long Russian date format deterministic", () => {
    expect(
      formatRussianDateTime("2026-07-25T15:20:00+03:00", {
        timeZone: DEMO_TIME_ZONE,
        month: "long",
        year: true,
      }),
    ).toBe("25 июля 2026 г. в 15:20");
  });

  it("applies the explicitly selected time zone", () => {
    expect(
      formatRussianDateTime("2026-07-24T22:30:00Z", {
        timeZone: DEMO_TIME_ZONE,
        month: "short",
      }),
    ).toBe("25 июл., 01:30");
  });
});
