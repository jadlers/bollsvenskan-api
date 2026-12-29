import { MatchEntity } from "./db/entities";
import {
  getMatch,
  setPlayedDateTime,
  setPlayedHeroesInMatch,
  getDeletedMatchesFromLeague,
} from "./db";
import {
  timePlayed,
  heroesPlayed,
  OpenDotaMatch,
  OpenDotaConfigError,
  hasOpenDotaApiKey,
  getMatch as getOpenDotaMatch,
} from "./external/opendota";

export interface BatchOpenDotaResult {
  updatedMatchIds: number[];
  failedMatches: { matchId: number; error: string }[];
}

export async function getDeletedMatches(
  leagueId: number,
): Promise<MatchEntity[]> {
  const matches = getDeletedMatchesFromLeague(leagueId);
  return matches;
}

export async function fetchAllOpenDotaInfo(
  matchId: number,
  openDotaData: OpenDotaMatch = null,
): Promise<[String, { userId: number; heroId: number }[]]> {
  const { dotaMatchId } = await getMatch(matchId);
  if (!openDotaData) {
    if (!dotaMatchId || Number.isNaN(dotaMatchId)) {
      throw new Error(`Match ${matchId} does not have a valid dotaMatchId`);
    }
    openDotaData = await getOpenDotaMatch(dotaMatchId);
  }

  const storedOpenDotaData = await Promise.all([
    setPlayTime(matchId, dotaMatchId, openDotaData),
    storeHeroesPlayed(matchId, dotaMatchId, openDotaData),
  ]);

  return storedOpenDotaData;
}

export async function fetchOpenDotaForMatches(
  matchIds: number[],
  fetcher: (
    matchId: number,
  ) => Promise<
    [String, { userId: number; heroId: number }[]]
  > = fetchAllOpenDotaInfo,
): Promise<BatchOpenDotaResult> {
  if (!hasOpenDotaApiKey()) {
    throw new OpenDotaConfigError(
      "Missing OPENDOTA_API_KEY environment variable",
    );
  }

  const results = await Promise.allSettled(
    matchIds.map((matchId) => fetcher(matchId)),
  );

  const updatedMatchIds: number[] = [];
  const failedMatches: { matchId: number; error: string }[] = [];

  results.forEach((result, idx) => {
    const matchId = matchIds[idx];
    if (result.status === "fulfilled") {
      updatedMatchIds.push(matchId);
    } else {
      const reason =
        result.reason instanceof Error
          ? result.reason.message
          : String(result.reason ?? "Unknown OpenDota error");
      failedMatches.push({ matchId, error: reason });
    }
  });

  return { updatedMatchIds, failedMatches };
}

async function setPlayTime(
  matchId: number,
  dotaMatchId: number,
  openDotaData: OpenDotaMatch = null,
): Promise<String> {
  const datetime = await timePlayed(dotaMatchId, openDotaData);
  await setPlayedDateTime(matchId, datetime);
  return datetime;
}

async function storeHeroesPlayed(
  matchId: number,
  dotaMatchId: number,
  openDotaData: OpenDotaMatch = null,
): Promise<{ userId: number; heroId: number }[]> {
  const heroes = await heroesPlayed(dotaMatchId, openDotaData);
  await Promise.all(
    heroes.map((h) => setPlayedHeroesInMatch(matchId, h.userId, h.heroId)),
  );
  heroes.forEach((h) => delete h.steamId);
  return heroes;
}
