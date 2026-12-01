javascript
/**
 * WINPI Sports Feed Endpoint (/api/matches)
 * Reads SPORTS_API_KEY from Vercel Environment Variables when configured,
 * filters out finished ("FT") fixtures, formats schedules cleanly, and
 * provides resilient fallback fixtures so WINPI never shows an empty screen.
 */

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
  },
  {
    id: "m-it-seriea-1",
    sport: "Football",
    country: "Italy",
    league: "Serie A",
    home: "Inter Milan",
    away: "AC Milan",
    status: "LIVE",
    inMatchesFeed: true,
    date: "2026-12-01T18:45:00.000Z",
    minuteMark: 53,
    liveScore: "2 - 1",
    odds: { home: 1.92, draw: 3.55, away: 3.90 },
    up1: { home: 1.68, draw: 3.40, away: 3.45 },
    up2: { home: 1.82, draw: 3.45, away: 3.65 },
    dc: { x1: 1.24, x12: 1.28, x2: 1.86 },
    btts: { yes: 1.62, no: 2.20 },
    ou25: { over: 1.74, under: 2.08 },
    hcap: { h: 2.40, a: 1.56 }
  },
  {
    id: "m-es-laliga-1",
    sport: "Football",
    country: "Spain",
    league: "LaLiga",
    home: "Real Madrid",
    away: "FC Barcelona",
    status: "UPCOMING",
    inMatchesFeed: true,
    date: "2026-12-02T21:00:00.000Z",
    minuteMark: 0,
    liveScore: "0 - 0",
    odds: { home: 2.18, draw: 3.60, away: 3.15 },
    up1: { home: 1.88, draw: 3.50, away: 2.75 },
    up2: { home: 2.06, draw: 3.50, away: 2.95 },
    dc: { x1: 1.34, x12: 1.26, x2: 1.64 },
    btts: { yes: 1.54, no: 2.38 },
    ou25: { over: 1.60, under: 2.30 },
    hcap: { h: 2.75, a: 1.44 }
  }
];

function normalizeStatus(rawStatus) {
  const s = String(rawStatus || "").toUpperCase();
  if (s === "FT" || s === "AET" || s === "PEN" || s === "FINISHED") return "FT";
  if (s === "1H" || s === "2H" || s === "HT" || s === "LIVE" || s === "IN_PLAY") return "LIVE";
  return "UPCOMING";
}

const ELITE_CLUBS = [
  "real madrid", "barcelona", "manchester city", "liverpool", "arsenal", "inter", "inter milan",
  "bayern", "paris saint germain", "psg", "bayer leverkusen", "atletico madrid", "juventus",
  "ac milan", "napoli", "chelsea", "borussia dortmund", "sporting cp", "benfica", "porto"
];

const STRONG_CLUBS = [
  "tottenham", "aston villa", "newcastle", "atalanta", "roma", "lazio", "fiorentina",
  "athletic club", "real sociedad", "villarreal", "monaco", "lille", "lyon", "marseille",
  "rb leipzig", "stuttgart", "eintracht frankfurt", "ajax", "psv", "feyenoord", "galatasaray",
  "fenerbahce", "celtic", "rangers", "al hilal", "al nassr", "flamengo", "palmeiras"
];

function scoreClubTier(teamName, leagueName) {
  const t = String(teamName || "").toLowerCase();
  const lg = String(leagueName || "").toLowerCase();
  let rating = 50;

  if (ELITE_CLUBS.some(c => t.includes(c))) rating += 26;
  else if (STRONG_CLUBS.some(c => t.includes(c))) rating += 15;

  if (lg.includes("premier league") || lg.includes("serie a") || lg.includes("laliga") || lg.includes("bundesliga") || lg.includes("ligue 1") || lg.includes("champions league")) {
    rating += 8;
  }
  if (t.includes("u21") || t.includes("u20") || t.includes("u19") || t.includes("u17") || t.includes("ii") || t.includes("reserves")) {
    rating -= 6;
  }

  let hash = 0;
  for (let i = 0; i < t.length; i++) {
    hash = ((hash << 5) - hash + t.charCodeAt(i)) | 0;
  }
  rating += (Math.abs(hash) % 13) - 6;
  return Math.max(25, Math.min(92, rating));
}

function buildRealisticMarketOdds(homeName, awayName, leagueName, status, goalsHome, goalsAway, elapsed) {
  const homePower = scoreClubTier(homeName, leagueName) + 4; // Home advantage
  const awayPower = scoreClubTier(awayName, leagueName);

  const scoreDiff = (Number(goalsHome) || 0) - (Number(goalsAway) || 0);
  const minuteFactor = status === "LIVE" ? Math.min(45, Number(elapsed) || 15) * 0.45 : 0;
  const liveAdjustment = status === "LIVE" ? scoreDiff * (14 + minuteFactor * 0.35) : 0;

  const netDiff = (homePower - awayPower) + liveAdjustment;
  const rawHomeProb = 1 / (1 + Math.exp(-netDiff / 16));
  const closeness = 1 - Math.min(0.85, Math.abs(netDiff) / 55);
  let drawProb = 0.21 + closeness * 0.11;
  if (status === "LIVE" && scoreDiff === 0 && (Number(elapsed) || 0) > 65) {
    drawProb = Math.min(0.56, drawProb + ((Number(elapsed) - 65) * 0.009));
  }

  const remaining = Math.max(0.12, 1 - drawProb);
  let homeProb = remaining * rawHomeProb;
  let awayProb = remaining * (1 - rawHomeProb);

  const margin = 1.055; // Realistic sportsbook overround
  const clampOdd = (p) => Number(Math.max(1.12, Math.min(18.0, margin / Math.max(0.055, p))).toFixed(2));

  const oh = clampOdd(homeProb);
  const od = clampOdd(drawProb);
  const oa = clampOdd(awayProb);

  const dcX1 = Number(Math.max(1.06, Math.min(4.5, margin / Math.max(0.22, homeProb + drawProb))).toFixed(2));
  const dcX12 = Number(Math.max(1.12, Math.min(2.6, margin / Math.max(0.38, homeProb + awayProb))).toFixed(2));
  const dcX2 = Number(Math.max(1.06, Math.min(4.8, margin / Math.max(0.20, awayProb + drawProb))).toFixed(2));

  const totalGoals = (Number(goalsHome) || 0) + (Number(goalsAway) || 0);
  const bttsYes = totalGoals >= 2 && goalsHome > 0 && goalsAway > 0
    ? 1.15
    : Number((1.56 + (Math.abs(netDiff) * 0.008)).toFixed(2));
  const bttsNo = Number(Math.max(1.35, Math.min(3.40, 1 / Math.max(0.28, 1.06 - (1 / bttsYes)))).toFixed(2));

  const over25 = totalGoals >= 3
    ? 1.12
    : Number(Math.max(1.42, Math.min(2.75, 1.98 - (totalGoals * 0.24) - (closeness * 0.12))).toFixed(2));
  const under25 = totalGoals >= 3
    ? 5.80
    : Number(Math.max(1.38, Math.min(2.85, 1 / Math.max(0.34, 1.06 - (1 / over25)))).toFixed(2));

  return {
    odds: { home: oh, draw: od, away: oa },
    up1: {
      home: Number(Math.max(1.08, oh * 0.85).toFixed(2)),
      draw: Number(Math.max(1.95, od * 0.96).toFixed(2)),
      away: Number(Math.max(1.08, oa * 0.85).toFixed(2))
    },
    up2: {
      home: Number(Math.max(1.10, oh * 0.92).toFixed(2)),
      draw: Number(Math.max(2.05, od * 0.98).toFixed(2)),
      away: Number(Math.max(1.10, oa * 0.92).toFixed(2))
    },
    dc: { x1: dcX1, x12: dcX12, x2: dcX2 },
    btts: { yes: bttsYes, no: bttsNo },
    ou25: { over: over25, under: under25 },
    hcap: {
      h: Number(Math.max(1.25, oh * 1.24).toFixed(2)),
      a: Number(Math.max(1.25, oa * 0.78).toFixed(2))
    }
  };
}

module.exports = async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=120, stale-while-revalidate=300");

  const apiKey = process.env.SPORTS_API_KEY;
  if (!apiKey) {
    const activeFallback = FALLBACK_MATCHES.filter(m => m.status !== "FT");
    return res.status(200).json({
      source: "winpi-fallback",
      liveProviderConnected: false,
      matches: activeFallback
    });
  }

  try {
    const dateParam = (req && req.query && req.query.date)
      ? String(req.query.date)
      : new Date().toISOString().slice(0, 10);

    const endpoint = "https://v3.football.api-sports.io/fixtures?date=" + encodeURIComponent(dateParam);
    const response = await fetch(endpoint, {
      method: "GET",
      headers: {
        "x-apisports-key": apiKey
      }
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
        const leagueName = (item && item.league && item.league.name) || "Global League";
        const goalsHome = item && item.goals && typeof item.goals.home === "number" ? item.goals.home : 0;
        const goalsAway = item && item.goals && typeof item.goals.away === "number" ? item.goals.away : 0;
        const elapsed = (item && item.fixture && item.fixture.status && item.fixture.status.elapsed) || 0;
        const marketOdds = buildRealisticMarketOdds(homeName, awayName, leagueName, status, goalsHome, goalsAway, elapsed);

        return {
          id: "api-fx-" + ((item && item.fixture && item.fixture.id) || (idx + 1)),
          sport: "Football",
          country: (item && item.league && item.league.country) || "International",
          league: leagueName,
          home: homeName,
          away: awayName,
          status,
          inMatchesFeed: true,
          date: (item && item.fixture && item.fixture.date) || new Date().toISOString(),
          minuteMark: elapsed,
          liveScore: goalsHome + " - " + goalsAway,
          odds: marketOdds.odds,
          up1: marketOdds.up1,
          up2: marketOdds.up2,
          dc: marketOdds.dc,
          btts: marketOdds.btts,
          ou25: marketOdds.ou25,
          hcap: marketOdds.hcap
        };
      })
      .filter(Boolean);

    return res.status(200).json({
      source: "api-sports",
      liveProviderConnected: true,
      matches: mapped.length > 0 ? mapped : FALLBACK_MATCHES.filter(m => m.status !== "FT")
    });
  } catch (err) {
    console.error("WINPI /api/matches error:", err && err.message ? err.message : err);
    return res.status(200).json({
      source: "winpi-fallback",
      liveProviderConnected: false,
      matches: FALLBACK_MATCHES.filter(m => m.status !== "FT")
    });
  }
};
