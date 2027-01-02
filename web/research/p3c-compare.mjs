/**
 * Pure offline comparison harness. Supply the actual exports from src/orders.ts;
 * tests/p3c-preview.test.mjs loads them with the existing esbuild test helper.
 * No fetch, model call, forecast, admission request, or production import occurs
 * here. All events below are synthetic serialization inputs.
 */
import { isDeepStrictEqual } from "node:util";
import { previewP3c, P3C_PREVIEW, templateHash } from "./p3c-preview.mjs";

export const LONG_HINDI_QUESTION = "हाल की चोटें, लगातार मैच, यात्रा और शुरुआती खिलाड़ियों के बदलाव हर चयन को कैसे प्रभावित करते हैं? कृपया दर्ज ऑड्स की ब्रेक-ईवन ऑड्स से तुलना करें और सबसे महत्वपूर्ण धारणाएँ समझाएँ। स्रोतों की तारीखें और शुरुआती खिलाड़ियों की संभावित सूची भी बताइए।";

const SPORTS = [
  ["Hockey", "hockey/nhl", "NHL"],
  ["Football", "soccer/eng.1", "Premier League"],
  ["Tennis", "tennis/atp", "ATP"],
  ["MMA", "mma/ufc", "UFC"],
  ["Basketball", "basketball/nba", "NBA"],
  ["Volleyball", "volleyball/fivb", "Volleyball"],
  ["Baseball", "baseball/mlb", "MLB"],
];

export function syntheticSlip(n, { layout = "mixed", longNames = true, reverse = true } = {}) {
  return Array.from({ length: n }, (_, i) => {
    const [sport, path, name] = layout === "epl" ? SPORTS[1] : SPORTS[i % SPORTS.length];
    return {
      key: "k" + String(i).padStart(2, "0"),
      label: longNames
        ? "Wolverhampton Wanderers Football Club " + i + " at Brighton and Hove Albion Football Club " + i
        : "Synthetic Away " + i + " at Synthetic Home " + i,
      start: "2027-01-01T20:00:00Z",
      espnId: String(400000001 + i),
      league: { name, path, sport },
    };
  })[reverse ? "reverse" : "slice"]();
}

/** This repository's own 720-case matrix, not a reproduction of the report's 726. */
export function comparisonCases() {
  const questions = [
    ["empty", ""],
    ["hindi", LONG_HINDI_QUESTION],
    ["hindi280", "ह".repeat(280)],
    ["escapes", 'Check "Team A" and "Team B", including C:\\notes and source dates.'],
    ["emoji", "Which assumption matters most? 🏒 🎾 ⚽"],
  ];
  const histories = [
    ["empty", ""],
    ["irrelevant", "cricket 50 55/50"],
    ["relevant", "hockey 80 65/60;football 42 55/50"],
  ];
  const cases = [];
  for (const n of [1, 5, 14]) for (const layout of ["mixed", "epl"])
    for (const lang of ["en", "hi", "fr", "ja"]) for (const [qid, question] of questions)
      for (const [hid, feedback] of histories) for (const attempt of [1, 2]) {
        cases.push({
          id: [n, layout, lang, qid, hid, attempt].join("/"),
          games: syntheticSlip(n, { layout }),
          options: { question, feedback, lang, attempt },
        });
      }
  return cases;
}

function measure(body) {
  const { objective, steps } = JSON.parse(body);
  const objectives = steps.map((step) => step.objective);
  return {
    chars: [...body].length,
    bytes: Buffer.byteLength(body),
    longestStep: Math.max(...objectives.map((step) => step.length)),
    rendered: objective.length + Math.max(...objectives.map((step) => step.length)) + 400,
    instructionTotal: [...objective].length + objectives.reduce((sum, step) => sum + [...step].length, 0),
  };
}

// P3 retains fractional seconds while the legacy preview omits :00.000. Compare the actual UTC instant, never merely the calendar date.
const exactUTC = (value) => Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : value;
const tuplesOf = (events) => events.map((event) => [event.league, event.path, event.label, exactUTC(event.start), event.espnId]);
const expectedTuples = (games) => [...games].sort((a, b) => a.key < b.key ? -1 : 1).map((game) => [
  game.league.name, game.league.path, game.label,
  exactUTC(game.start), game.espnId,
]);

/** Compares actual parser and duplicate-order identity behavior, not model output. */
export function compareP3cCase(actualOrders, { id, games, options = {} }) {
  const { question = "", feedback = "", lang = "en", attempt = 1 } = options;
  const current = actualOrders.jobBody(games, question, feedback, lang, attempt);
  const preview = previewP3c(games, options);
  const currentJson = JSON.parse(current.body);
  const expected = expectedTuples(games);
  const problems = [];
  const note = (condition, message) => { if (!condition) problems.push(message); };
  note(current.fits, "Current builder does not fit this case.");
  note(preview.fits, "P3c does not fit this case.");
  note(actualOrders.validatePayload(current.body, games.length) === null, "Current payload is rejected by validatePayload.");
  note(isDeepStrictEqual(tuplesOf(actualOrders.eventsOfBody(current.body)), expected), "Current parsed event identities differ.");

  const result = {
    id, events: games.length, language: lang, attempt,
    current: { fits: current.fits, level: current.level, ...measure(current.body) },
    preview: { fits: preview.fits, ...preview.limits },
    problems,
  };
  if (!preview.fits) return result;

  const candidateJson = JSON.parse(preview.body);
  const currentIds = actualOrders.selectionIdsOfBody(current.body);
  const candidateIds = actualOrders.selectionIdsOfBody(preview.body);
  const validation = actualOrders.validatePayload(preview.body, games.length);
  note(validation === null, "P3c payload is rejected by validatePayload: " + validation);
  note(isDeepStrictEqual(tuplesOf(actualOrders.eventsOfBody(preview.body)), expected), "P3c parsed event identities differ.");
  note(actualOrders.questionOf(preview.body) === current.question, "Follow-up question differs from the current builder.");
  note(actualOrders.attemptOf(candidateJson.objective) === attempt, "Repeat-attempt reader differs.");
  note(currentIds?.[0] === current.slipId, "Current body identity differs from its returned slipId.");
  note(candidateIds?.[0] === current.slipId, "P3c stable selection ID differs from the current builder.");
  note(candidateIds?.[1] === current.legacySlipIds[0], "P3c timed legacy selection ID differs.");
  note(isDeepStrictEqual(candidateJson.outputs, currentJson.outputs), "Native artifact declarations differ.");
  note(candidateJson.shape === "chain" && candidateJson.steps.length === 3
    && candidateJson.steps.every((step) => step.skill === "research-report"), "Native stage contract differs.");
  note(preview.submissionAllowed === false, "Preview must remain explicitly offline.");

  result.preview = { fits: true, ...measure(preview.body) };
  result.validation = validation;
  result.sameSelectionIds = isDeepStrictEqual(currentIds, candidateIds);
  return result;
}

export function summarizeComparisons(rows) {
  const mean = (values) => Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2));
  return {
    candidate: P3C_PREVIEW.version,
    templateSha256: templateHash(),
    scope: "Synthetic payload, parser and identity checks only; zero forecasts or paid calls.",
    cases: rows.length,
    compatible: rows.filter((row) => row.problems.length === 0).length,
    failures: rows.filter((row) => row.problems.length > 0).map(({ id, problems }) => ({ id, problems })),
    counts: [1, 5, 14].map((events) => {
      const subset = rows.filter((row) => row.events === events);
      const successful = subset.filter((row) => row.preview.fits);
      return {
        events, cases: subset.length,
        currentMeanChars: mean(subset.map((row) => row.current.chars)),
        currentMaxChars: Math.max(...subset.map((row) => row.current.chars)),
        previewMeanChars: successful.length ? mean(successful.map((row) => row.preview.chars)) : null,
        previewMaxChars: successful.length ? Math.max(...successful.map((row) => row.preview.chars)) : null,
        previewAboveTarget: successful.filter((row) => row.preview.chars > 6500).length,
        previewShorter: successful.filter((row) => row.preview.chars < row.current.chars).length,
      };
    }),
  };
}
