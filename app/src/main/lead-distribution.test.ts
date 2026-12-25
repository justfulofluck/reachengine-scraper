import { describe, expect, it } from "vitest";
import { distributeLeads } from "./lead-distribution";
import type { Entry } from "./scraper/entry";

function makeEntry(id: string, emails: string[]): Entry {
  return {
    placeId: id,
    name: `Biz ${id}`,
    emails,
  } as Entry;
}

describe("distributeLeads", () => {
  it("filters out entries without valid emails and deduplicates", () => {
    const entries: Entry[] = [
      makeEntry("1", ["a@test.com"]),
      makeEntry("2", []),
      makeEntry("3", ["invalid-email"]),
      makeEntry("4", ["A@TEST.COM"]), // duplicate
      makeEntry("5", ["b@test.com"]),
    ];

    const res = distributeLeads(entries, { dailyLimit: 300 });
    expect(res.totalScraped).toBe(5);
    expect(res.validEmails).toBe(2);
    expect(res.duplicatesRemoved).toBe(1);
    expect(res.totalDays).toBe(1);
    expect(res.batches.map((b) => ({ day: b.day, count: b.count }))).toEqual([
      { day: 1, count: 2 },
    ]);
  });

  it("splits 770 valid leads into 300 + 300 + 170 across 3 days", () => {
    const entries: Entry[] = Array.from({ length: 770 }, (_, i) =>
      makeEntry(String(i), [`lead${i}@example.com`])
    );

    const res = distributeLeads(entries, { dailyLimit: 300 });
    expect(res.validEmails).toBe(770);
    expect(res.totalDays).toBe(3);
    expect(res.batches.map((b) => ({ day: b.day, count: b.count }))).toEqual([
      { day: 1, count: 300 },
      { day: 2, count: 300 },
      { day: 3, count: 170 },
    ]);
  });
});
