jest.mock("node-fetch", () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock("../player", () => ({
  getPlayerBySteamId: jest.fn(),
}));

import fetch from "node-fetch";
import {
  getMatch,
  timePlayed,
  heroesPlayed,
  hasOpenDotaApiKey,
  OpenDotaConfigError,
  OpenDotaFetchError,
} from "./opendota";
import { getPlayerBySteamId } from "../player";
import mockMatch from "./match.mock.json";

const mockedFetch = fetch as unknown as jest.Mock;
const mockedGetPlayerBySteamId = getPlayerBySteamId as jest.Mock;

describe("OpenDota client", () => {
  const originalKey = process.env.OPENDOTA_API_KEY;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.OPENDOTA_API_KEY = "test-api-key";
  });

  afterAll(() => {
    if (originalKey === undefined) {
      delete process.env.OPENDOTA_API_KEY;
    } else {
      process.env.OPENDOTA_API_KEY = originalKey;
    }
  });

  describe("getMatch", () => {
    it("throws OpenDotaConfigError without calling fetch when OPENDOTA_API_KEY is missing", async () => {
      delete process.env.OPENDOTA_API_KEY;
      expect(hasOpenDotaApiKey()).toBe(false);

      await expect(getMatch(5760754589)).rejects.toThrow(OpenDotaConfigError);
      expect(mockedFetch).not.toHaveBeenCalled();
    });

    it("fetches mock match when OPENDOTA_API_KEY is configured", async () => {
      expect(hasOpenDotaApiKey()).toBe(true);
      mockedFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockMatch,
      });

      const matchId = 5760754589;
      const res = await getMatch(matchId);

      expect(mockedFetch).toHaveBeenCalledWith(
        `https://api.opendota.com/api/matches/${matchId}?api_key=test-api-key`,
      );
      expect(res).toEqual(mockMatch);
    });

    it("throws OpenDotaFetchError on non-OK HTTP responses including non-JSON bodies", async () => {
      mockedFetch.mockResolvedValueOnce({
        ok: false,
        status: 403,
        text: async () => JSON.stringify({ error: "Invalid API key" }),
      });

      await expect(getMatch(5760754589)).rejects.toThrow(OpenDotaFetchError);

      mockedFetch.mockResolvedValueOnce({
        ok: false,
        status: 502,
        text: async () => "<html>Bad Gateway</html>",
      });

      await expect(getMatch(5760754589)).rejects.toMatchObject({
        name: "OpenDotaFetchError",
        status: 502,
        details: "<html>Bad Gateway</html>",
      });
    });
  });

  describe("timePlayed", () => {
    it("returns formatted date from passed OpenDota data without extra fetch", async () => {
      const res = await timePlayed(5760754589, mockMatch);
      expect(typeof res).toBe("string");
      expect(res).toMatch(/^\d{4}-\d{1,2}-\d{1,2} \d{1,2}:\d{1,2}:\d{1,2}$/);
      expect(mockedFetch).not.toHaveBeenCalled();
    });

    it("fetches when only match id is passed and propagates fetch errors", async () => {
      delete process.env.OPENDOTA_API_KEY;
      await expect(timePlayed(5760754589)).rejects.toThrow(OpenDotaConfigError);
    });
  });

  describe("heroesPlayed", () => {
    it("maps known players and assigns standin userId for unknown players", async () => {
      mockedGetPlayerBySteamId.mockImplementation(async (steamId: number) => {
        if (steamId === 41691912) {
          return { id: 23, username: "KnownPlayer" };
        }
        throw new Error(`No user with steam32id=${steamId} exist`);
      });

      const playedHeroes = await heroesPlayed(null, mockMatch);
      expect(playedHeroes).toContainEqual({
        steamId: 41691912,
        userId: 23,
        heroId: 52,
      });
      expect(playedHeroes).toContainEqual({
        steamId: 92698518,
        userId: 25,
        heroId: 43,
      });
    });
  });
});
