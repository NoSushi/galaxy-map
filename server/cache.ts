import type { RequestHandler } from "express";
import { createHash } from "node:crypto";

/**
 * In-memory cache for the public list endpoints (planets, lanes, sectors, ...).
 *
 * Nearly every page view reads the same lists, while edits are rare, so the
 * serialised JSON is kept in memory instead of querying the database each time.
 * Any successful write through the API clears the cache (see
 * invalidateOnWrite), and entries also expire after a few minutes so changes
 * made directly in the database (scripts, imports) show up without a restart.
 */
const TTL_MS = 5 * 60 * 1000;

type Entry = { body: string; etag: string; storedAt: number };

const entries = new Map<string, Entry>();
// Bumped on every invalidation. A load that started before an invalidation
// must not store its (possibly stale) result afterwards.
let generation = 0;

export function invalidateCache() {
  generation++;
  entries.clear();
}

/** Serve `load()` as JSON from the cache, with an ETag so browsers can revalidate cheaply. */
export function cachedJson(key: string, load: () => Promise<unknown>): RequestHandler {
  return async (_req, res) => {
    let entry = entries.get(key);
    if (!entry || Date.now() - entry.storedAt > TTL_MS) {
      const startedAt = generation;
      const body = JSON.stringify(await load());
      entry = {
        body,
        etag: `"${createHash("sha1").update(body).digest("base64url")}"`,
        storedAt: Date.now(),
      };
      if (startedAt === generation) entries.set(key, entry);
    }
    res.setHeader("ETag", entry.etag);
    res.setHeader("Cache-Control", "no-cache");
    // Express answers 304 itself when the browser's If-None-Match matches.
    res.type("json").send(entry.body);
  };
}

/** Clear the cache after any successful API write (except login/logout). */
export const invalidateOnWrite: RequestHandler = (req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD" && !req.path.startsWith("/api/auth/")) {
    res.on("finish", () => {
      if (res.statusCode < 400) invalidateCache();
    });
  }
  next();
};
