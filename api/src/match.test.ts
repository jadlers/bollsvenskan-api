jest.mock("node-fetch", () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock("./db", () => ({
  getMatch: jest.fn(),
  setPlayedDateTime: jest.fn(),
  setPlayedHeroesInMatch: jest.fn(),
  getDeletedMatchesFromLeague: jest.fn(),
}));

jest.mock("./player", () => ({
  getPlayerBySteamId: jest.fn(),
}));

import fetch from "node-fetch";
import * as db from "./db";
import { getPlayerBySteamId } from "./player";
import { fetchAllOpenDotaInfo, fetchOpenDotaForMatches } from "./match";
import { OpenDotaConfigError, OpenDotaFetchError } from "./external/opendota";
import mockMatch from "./external/match.mock.json";

const mockedFetch = fetch as unknown as jest.Mock;
const mockedDb = db as jest.Mocked<typeof db>;
const mockedGetPlayerBySteamId = getPlayerBySteamId as jest.Mock;

describe("OpenDota match synchronization", () => {
  const originalKey = process.env.OPENDOTA_API_KEY;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.OPENDOTA_API_KEY = "valid-test-key";
    mockedDb.getMatch.mockResolvedValue({
      id: 10,
      date: null,
      score: "1 - 0",
      winningTeamId: 1,
      leagueId: 2,
      dotaMatchId: 5760754589,
      season: 8,
      claimedFirstBlood: null,
      diedFirstBlood: null,
      firstBloodMock: null,
      firstBloodPraise: null,
    });
    mockedDb.setPlayedDateTime.mockResolvedValue(undefined);
    mockedDb.setPlayedHeroesInMatch.mockResolvedValue(undefined);
    mockedGetPlayerBySteamId.mockRejectedValue(new Error("No user"));
  });

  afterAll(() => {
    if (originalKey === undefined) {
      delete process.env.OPENDOTA_API_KEY;
    } else {
      process.env.OPENDOTA_API_KEY = originalKey;
    }
  });

  it("propagates OpenDotaConfigError from fetchAllOpenDotaInfo when API key is missing", async () => {
    delete process.env.OPENDOTA_API_KEY;

    await expect(fetchAllOpenDotaInfo(10)).rejects.toThrow(OpenDotaConfigError);
    expect(mockedFetch).not.toHaveBeenCalled();
    expect(mockedDb.setPlayedDateTime).not.toHaveBeenCalled();
    expect(mockedDb.setPlayedHeroesInMatch).not.toHaveBeenCalled();
  });

  it("propagates OpenDotaFetchError without calling OpenDota multiple times", async () => {
    mockedFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ error: "Unauthorized" }),
    });

    await expect(fetchAllOpenDotaInfo(10)).rejects.toThrow(OpenDotaFetchError);
    expect(mockedFetch).toHaveBeenCalledTimes(1);
    expect(mockedDb.setPlayedDateTime).not.toHaveBeenCalled();
  });

  it("stores play time and heroes on successful fetch", async () => {
    mockedFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockMatch,
    });

    const [datetime, heroes] = await fetchAllOpenDotaInfo(10);
    expect(typeof datetime).toBe("string");
    expect(heroes.length).toBe(mockMatch.players.length);
    expect(mockedFetch).toHaveBeenCalledTimes(1);
    expect(mockedDb.setPlayedDateTime).toHaveBeenCalledWith(10, datetime);
    expect(mockedDb.setPlayedHeroesInMatch).toHaveBeenCalledTimes(
      mockMatch.players.length,
    );
  });

  it("rejects batch fetch immediately when OPENDOTA_API_KEY is missing", async () => {
    delete process.env.OPENDOTA_API_KEY;

    await expect(fetchOpenDotaForMatches([10, 11])).rejects.toThrow(
      OpenDotaConfigError,
    );
  });

  it("separates succeeded and failed matches in fetchOpenDotaForMatches", async () => {
    const fetcher = jest
      .fn()
      .mockResolvedValueOnce(["2020-12-27 20:26:22", []])
      .mockRejectedValueOnce(new OpenDotaFetchError("Rate limited", 429));

    const result = await fetchOpenDotaForMatches([10, 11], fetcher);
    expect(result.updatedMatchIds).toEqual([10]);
    expect(result.failedMatches).toEqual([
      { matchId: 11, error: "Rate limited" },
    ]);
  });
});
