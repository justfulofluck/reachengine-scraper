/**
 * ReachEngine Server exporter: pushes scraped & enriched leads directly into
 * the user's ReachEngine Leads list (SavedCsv) via POST /api/gmaps/save-session/.
 */
import type { Entry } from "../../scraper/entry";
import { toLead } from "../lead";
import type { ExporterConfig, ExporterPlugin, ExportResult } from "../types";
import { ExportHttpError, requestJson } from "./http";

interface SaveSessionResponse {
  success: boolean;
  message?: string;
  name?: string;
  savedListId?: number;
  count?: number;
}

export function mapEntryToServerLead(entry: Entry) {
  const l = toLead(entry);
  const linkedinUrl = l.socials.find((s) => s.toLowerCase().includes("linkedin.com")) ?? "";
  const twitterUrl =
    l.socials.find(
      (s) => s.toLowerCase().includes("twitter.com") || s.toLowerCase().includes("x.com")
    ) ?? "";
  return {
    placeId: l.placeId,
    name: l.name,
    phone: l.phone,
    phones: l.websitePhones,
    website: l.website,
    domain: l.domain,
    fullAddress: l.address,
    emails: l.emails,
    email: l.emails[0] ?? "",
    all_emails: l.emails,
    is_enriched: l.emails.length > 0,
    linkedin_url: linkedinUrl,
    twitter_url: twitterUrl,
    decision_maker_name: l.people[0]?.name ?? "",
  };
}

export function validateReachEngineConfig(c: ExporterConfig): string | null {
  const url = String(c.serverUrl ?? "").trim();
  if (!/^https?:\/\//i.test(url)) return "Connect your ReachEngine Server in Settings first";
  const token = String(c.accessToken ?? "").trim();
  if (!token) return "Sign in to your ReachEngine account in Settings first";
  return null;
}

export async function saveEntriesToReachEngine(opts: {
  sessionId: string;
  listName: string;
  entries: Iterable<Entry> | AsyncIterable<Entry[]>;
  total: number;
  config: ExporterConfig;
  signal?: AbortSignal;
  fetch?: typeof fetch;
  onProgress?: (done: number, total: number) => void;
}): Promise<ExportResult & { savedListId?: number }> {
  const err = validateReachEngineConfig(opts.config);
  if (err) throw new Error(err);

  const baseUrl = String(opts.config.serverUrl ?? "")
    .trim()
    .replace(/\/+$/, "");
  let token = String(opts.config.accessToken ?? "").trim();
  const refreshToken = String(opts.config.refreshToken ?? "").trim();
  const url = `${baseUrl}/api/gmaps/save-session/`;

  let sent = 0;
  let savedName = opts.listName;
  let savedListId: number | undefined;
  const batchSize = 200;

  const tryRefresh = async (): Promise<boolean> => {
    if (!refreshToken) return false;
    try {
      const res = await requestJson<{ access?: string }>(`${baseUrl}/api/auth/refresh-token/`, {
        method: "POST",
        headers: { Cookie: `refresh_token=${refreshToken}` },
        signal: opts.signal,
        fetch: opts.fetch,
        retries: 1,
      });
      if (res.access) {
        token = res.access;
        return true;
      }
    } catch {
      // Refresh failed — caller will prompt re-login.
    }
    return false;
  };

  const sendBatch = async (batch: Entry[]) => {
    const payload = {
      sessionId: opts.sessionId,
      name: opts.listName || undefined,
      leads: batch.map(mapEntryToServerLead),
    };
    let res: SaveSessionResponse;
    try {
      res = await requestJson<SaveSessionResponse>(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: payload,
        signal: opts.signal,
        fetch: opts.fetch,
      });
    } catch (e) {
      if (e instanceof ExportHttpError && e.status === 401) {
        const refreshed = await tryRefresh();
        if (!refreshed) {
          throw new Error("Session expired — please Sign Out and Sign In again.");
        }
        res = await requestJson<SaveSessionResponse>(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: payload,
          signal: opts.signal,
          fetch: opts.fetch,
        });
      } else {
        throw e;
      }
    }
    if (res.name) savedName = res.name;
    if (typeof res.savedListId === "number") savedListId = res.savedListId;
    sent += batch.length;
    opts.onProgress?.(sent, opts.total);
  };

  if (Symbol.asyncIterator in opts.entries) {
    for await (const batch of opts.entries as AsyncIterable<Entry[]>) {
      await sendBatch(batch);
    }
  } else {
    let buf: Entry[] = [];
    for (const entry of opts.entries as Iterable<Entry>) {
      buf.push(entry);
      if (buf.length >= batchSize) {
        await sendBatch(buf);
        buf = [];
      }
    }
    if (buf.length > 0) await sendBatch(buf);
  }

  return {
    exported: sent,
    location: `ReachEngine Leads (${savedName})`,
    savedListId,
  };
}

export async function postReachEngineJson<T>(
  path: string,
  body: unknown,
  config: ExporterConfig,
  opts?: { onTokenRefreshed?: (newToken: string) => void }
): Promise<T> {
  const err = validateReachEngineConfig(config);
  if (err) throw new Error(err);

  const baseUrl = String(config.serverUrl ?? "")
    .trim()
    .replace(/\/+$/, "");
  let token = String(config.accessToken ?? "").trim();
  const refreshToken = String(config.refreshToken ?? "").trim();
  const url = `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;

  try {
    return await requestJson<T>(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body,
      retries: 1,
    });
  } catch (e) {
    if (e instanceof ExportHttpError && e.status === 401 && refreshToken) {
      try {
        const refreshed = await requestJson<{ access?: string }>(
          `${baseUrl}/api/auth/refresh-token/`,
          {
            method: "POST",
            headers: { Cookie: `refresh_token=${refreshToken}` },
            retries: 1,
          }
        );
        if (refreshed.access) {
          token = refreshed.access;
          opts?.onTokenRefreshed?.(token);
          return await requestJson<T>(url, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            body,
            retries: 1,
          });
        }
      } catch {
        // Fall through to re-login error.
      }
      throw new Error("Session expired — please Sign Out and Sign In again.");
    }
    throw e;
  }
}

export async function fetchReachEngineJson<T>(
  path: string,
  config: ExporterConfig,
  opts?: { onTokenRefreshed?: (newToken: string) => void }
): Promise<T> {
  const err = validateReachEngineConfig(config);
  if (err) throw new Error(err);

  const baseUrl = String(config.serverUrl ?? "")
    .trim()
    .replace(/\/+$/, "");
  let token = String(config.accessToken ?? "").trim();
  const refreshToken = String(config.refreshToken ?? "").trim();
  const url = `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;

  try {
    return await requestJson<T>(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      retries: 1,
    });
  } catch (e) {
    if (e instanceof ExportHttpError && e.status === 401 && refreshToken) {
      try {
        const refreshed = await requestJson<{ access?: string }>(
          `${baseUrl}/api/auth/refresh-token/`,
          {
            method: "POST",
            headers: { Cookie: `refresh_token=${refreshToken}` },
            retries: 1,
          }
        );
        if (refreshed.access) {
          token = refreshed.access;
          opts?.onTokenRefreshed?.(token);
          return await requestJson<T>(url, {
            method: "GET",
            headers: { Authorization: `Bearer ${token}` },
            retries: 1,
          });
        }
      } catch {
        // Fall through to re-login error.
      }
      throw new Error("Session expired — please Sign Out and Sign In again.");
    }
    throw e;
  }
}

export const reachengineExporter: ExporterPlugin = {
  meta: {
    id: "reachengine",
    kind: "exporter",
    name: "ReachEngine Leads",
    description:
      "Save scraped leads directly to your ReachEngine server under Leads (supports auto-sync on completion).",
    licence: "built-in",
    platforms: ["darwin", "win32", "linux"],
  },
  target: "remote",
  configFields: [],
  status: () => ({ available: true }),
  validate: validateReachEngineConfig,
  async export(source, ctx) {
    return saveEntriesToReachEngine({
      sessionId: `desktop-${source.jobId}`,
      listName: source.jobName,
      entries: source.batches(200),
      total: source.total,
      config: ctx.config,
      signal: ctx.signal,
      fetch: ctx.fetch,
      onProgress: ctx.onProgress,
    });
  },
};
