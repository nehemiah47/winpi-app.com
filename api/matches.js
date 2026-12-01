const FALLBACK_MATCHES = [
  {
    id: "m-eve-liv",
    sport: "Football",
    country: "England",
    league: "Premier League",
    home: "Everton FC",
    away: "Liverpool FC",
    status: "LIVE",
    inMatchesFeed: true,
    date: "2026-12-01T15:00:00.000Z",
    minuteMark: 64,
    liveScore: "1 - 1",
    odds: { home: 4.49, draw: 4.03, away: 1.82 },
    up1: { home: 3.10, draw: 3.80, away: 1.54 },
    up2: { home: 4.15, draw: 3.95, away: 1.72 },
    dc: { x1: 2.02, x12: 1.25, x2: 1.21 },
    btts: { yes: 1.66, no: 2.12 },
    ou25: { over: 1.78, under: 2.04 },
    hcap: { h: 2.35, a: 1.58 }
  }
];

function normalizeStatus(rawStatus) {
  const s = String(rawStatus || "").toUpperCase();
  if (s === "FT" || s === "AET" || s === "PEN" || s === "FINISHED") return "FT";
  if (s === "1H" || s === "2H" || s === "HT" || s === "LIVE" || s === "IN_PLAY") return "LIVE";
  return "UPCOMING";
}

module.exports = async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=120, stale-while-revalidate=300");

  const apiKey = process.env.SPORTS_API_KEY;
  if (!apiKey) {
    return res.status(200).json({
      source: "winpi-fallback",
      liveProviderConnected: false,
      matches: FALLBACK_MATCHES
    });
  }

  try {
    const dateParam = (req && req.query && req.query.date)
      ? String(req.query.date)
      : new Date().toISOString().slice(0, 10);

    const endpoint = "https://v3.football.api-sports.io/fixtures?date=" + encodeURIComponent(dateParam);
    const response = await fetch(endpoint, {
      method: "GET",
      headers: { "x-apisports-key": apiKey }
    });

    if (!response.ok) {
      throw new Error("Upstream sports API returned status " + response.status);
    }

    const payload = await response.json();
    const rawList = Array.isArray(payload && payload.response) ? payload.response : [];

    const mapped = rawList
      .map((item, idx) => {
        const stShort = item && item.fixture && item.fixture.status ? item.fixture.status.short : "NS";
        const status = normalizeStatus(stShort);
        if (status === "FT") return null;

        const homeName = (item && item.teams && item.teams.home && item.teams.home.name) || ("Home Team " + (idx + 1));
        const awayName = (item && item.teams && item.teams.away && item.teams.away.name) || ("Away Team " + (idx + 1));
        const goalsHome = item && item.goals && typeof item.goals.home === "number" ? item.goals.home : 0;
        const goalsAway = item && item.goals && typeof item.goals.away === "number" ? item.goals.away : 0;

        return {
          id: "api-fx-" + ((item && item.fixture && item.fixture.id) || (idx + 1)),
          sport: "Football",
          country: (item && item.league && item.league.country) || "International",
          league: (item && item.league && item.league.name) || "Global League",
          home: homeName,
          away: awayName,
          status,
          inMatchesFeed: true,
          date: (item && item.fixture && item.fixture.date) || new Date().toISOString(),
          minuteMark: (item && item.fixture && item.fixture.status && item.fixture.status.elapsed) || 0,
          liveScore: goalsHome + " - " + goalsAway,
          odds: { home: 2.10, draw: 3.30, away: 3.20 },
          up1: { home: 1.82, draw: 3.20, away: 2.80 },
          up2: { home: 1.98, draw: 3.25, away: 3.00 },
          dc: { x1: 1.28, x12: 1.26, x2: 1.66 },
          btts: { yes: 1.72, no: 2.05 },
          ou25: { over: 1.85, under: 1.92 },
          hcap: { h: 2.55, a: 1.50 }
        };
      })
      .filter(Boolean);

    return res.status(200).json({
      source: "api-sports",
      liveProviderConnected: true,
      matches: mapped.length > 0 ? mapped : FALLBACK_MATCHES
    });
  } catch (err) {
    return res.status(200).json({
      source: "winpi-fallback",
      liveProviderConnected: false,
      matches: FALLBACK_MATCHES
    });
  }
};
