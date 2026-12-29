import fetch from "node-fetch";

import { OPENDOTA_API_KEY } from "../config";
import { getPlayerBySteamId } from "../player";

export class OpenDotaConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OpenDotaConfigError";
  }
}

export class OpenDotaFetchError extends Error {
  status: number;
  details: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = "OpenDotaFetchError";
    this.status = status;
    this.details = details;
  }
}

export interface OpenDotaMatch {
  start_time: number;
  players: { account_id: number; hero_id: number }[];
  [x: string]: any;
}

export function getOpenDotaApiKey(): string | undefined {
  const key = process.env.OPENDOTA_API_KEY ?? OPENDOTA_API_KEY;
  if (typeof key !== "string") {
    return undefined;
  }
  const trimmed = key.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function hasOpenDotaApiKey(): boolean {
  return getOpenDotaApiKey() !== undefined;
}

export async function getMatch(dotaMatchId: number): Promise<OpenDotaMatch> {
  const apiKey = getOpenDotaApiKey();
  if (!apiKey) {
    throw new OpenDotaConfigError(
      "Missing OPENDOTA_API_KEY environment variable",
    );
  }

  const url = new URL(`api/matches/${dotaMatchId}`, "https://api.opendota.com");
  url.searchParams.append("api_key", apiKey);
  const res = await fetch(url.href);
  if (res.ok) {
    const parsed = (await res.json()) as OpenDotaMatch;
    return parsed;
  }

  let details: unknown;
  const rawBody = await res.text();
  try {
    details = rawBody ? JSON.parse(rawBody) : undefined;
  } catch {
    details = rawBody;
  }

  throw new OpenDotaFetchError(
    `OpenDota request failed for match ${dotaMatchId} with status ${res.status}`,
    res.status,
    details,
  );
}

/**
 * Get the time when the match was played. Returns a string on the format
 * YYYY-MM-DD HH:MM:SS.
 */
export async function timePlayed(
  matchId: number,
  odData: OpenDotaMatch = null,
): Promise<String> {
  odData = await fetchMatchIfMissing(matchId, odData);

  // Extract the date
  const unixtime = odData.start_time * 1000;
  const date = new Date(unixtime);
  return dateTimeFormat(date);
}

export function dateTimeFormat(d: Date): String {
  const date = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  const time = `${d.getHours()}:${d.getMinutes()}:${d.getSeconds()}`;

  return `${date} ${time}`;
}

/**
 * Extracts the hero played by each player in the match.
 */
export async function heroesPlayed(
  matchId: number,
  odData: OpenDotaMatch = null,
): Promise<{ userId: number; steamId: number; heroId: number }[]> {
  odData = await fetchMatchIfMissing(matchId, odData);

  const heroData = await Promise.all(
    odData.players.map(async (p) => {
      try {
        const user = await getPlayerBySteamId(p.account_id);
        return {
          userId: user.id,
          steamId: p.account_id,
          heroId: p.hero_id,
        };
      } catch (err) {
        // NOTE: For Pontus second account
        if (p.account_id === 115345354) {
          return { userId: 20, steamId: p.account_id, heroId: p.hero_id };
        }
        return { userId: 25, steamId: p.account_id, heroId: p.hero_id };
      }
    }),
  );

  return heroData;
}

async function fetchMatchIfMissing(
  matchId: number,
  obj: OpenDotaMatch | null,
): Promise<OpenDotaMatch> {
  if (!obj) {
    try {
      obj = await getMatch(matchId);
    } catch (err) {
      console.error("Could not fetch match from opendota", err);
      throw err;
    }
  }
  return obj;
}
