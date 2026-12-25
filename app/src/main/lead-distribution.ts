import { toLead } from "./plugins/lead";
import type { Entry } from "./scraper/entry";

export interface LeadBatch {
  day: number;
  count: number;
  entries: Entry[];
}

export interface LeadDistributionResult {
  totalScraped: number;
  validEmails: number;
  duplicatesRemoved: number;
  dailyLimit: number;
  totalDays: number;
  batches: LeadBatch[];
}

export interface LeadDistributionPreview {
  totalScraped: number;
  validEmails: number;
  duplicatesRemoved: number;
  dailyLimit: number;
  totalDays: number;
  batches: Array<{ day: number; count: number }>;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Filters scraped entries to unique, valid-email leads and splits them into
 * day-wise batches capped at `dailyLimit` (default 300 for Brevo).
 */
export function distributeLeads(
  entries: Iterable<Entry>,
  opts?: { dailyLimit?: number; excludeEmails?: Set<string> }
): LeadDistributionResult {
  const dailyLimit = Math.max(1, Math.floor(opts?.dailyLimit ?? 300));
  const seen = new Set<string>(
    opts?.excludeEmails ? [...opts.excludeEmails].map((e) => e.trim().toLowerCase()) : []
  );

  let totalScraped = 0;
  let duplicatesRemoved = 0;
  const eligible: Entry[] = [];

  for (const entry of entries) {
    totalScraped += 1;
    const lead = toLead(entry);
    const primary = (lead.emails[0] ?? "").trim().toLowerCase();
    if (!primary || !EMAIL_RE.test(primary)) continue;
    if (seen.has(primary)) {
      duplicatesRemoved += 1;
      continue;
    }
    seen.add(primary);
    eligible.push(entry);
  }

  const batches: LeadBatch[] = [];
  for (let i = 0; i < eligible.length; i += dailyLimit) {
    const slice = eligible.slice(i, i + dailyLimit);
    batches.push({
      day: batches.length + 1,
      count: slice.length,
      entries: slice,
    });
  }

  return {
    totalScraped,
    validEmails: eligible.length,
    duplicatesRemoved,
    dailyLimit,
    totalDays: batches.length,
    batches,
  };
}
