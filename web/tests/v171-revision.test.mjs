// V17.1 revision: the four review findings on V17. Run from web/ after `npm run build`:
// node --test tests/v171-revision.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const src = (f) => readFileSync(join(here, "../src", f), "utf8");
const dist = join(here, "../../dist");
const JOB = "2ca87b37-1f36-4fad-a9c5-abc236b42cdf";
const js = () => readdirSync(join(dist, "assets")).filter((f) => f.endsWith(".js")).map((f) => readFileSync(join(dist, "assets", f), "utf8")).join("\n");

test("dist/ is built from the V17 source: brief 6.0.0, report schema 5, #/recovered route, recovered files", () => {
  const b = js();
  // V18 moved the brief to 7.0.0, V18.1 to 7.1.0 and V18.2 to 7.2.0, V19 to 7.3.0; the rest of this V17 check is unchanged.
  assert.deepEqual([...new Set(b.match(/imd-picks-brief\/[0-9.]+/g))], ["imd-picks-brief/7.3.0"]);
  assert.ok(b.includes("imd-picks.report/5"));
  assert.ok(b.includes("#/recovered"));
  assert.ok(b.includes("Recovered research · {n} events"));
  for (const f of ["manifest.json", "research.md"]) {
    assert.equal(readFileSync(join(dist, "recovered", JOB, f), "utf8"), readFileSync(join(here, "../public/recovered", JOB, f), "utf8"));
  }
  const man = JSON.parse(readFileSync(join(dist, "recovered", JOB, "manifest.json"), "utf8"));
  assert.equal(createHash("sha256").update(readFileSync(join(dist, "recovered", JOB, "research.md"))).digest("hex"), man.files["research.md"].sha256);
});

test("How It Works and the shipped export no longer disclose the internal payment split", () => {
  for (const f of ["pages.tsx", "i18n-v161.ts", "i18n-hi.ts"]) assert.ok(!/0[.,]5 IMD (funds|finan|оплач|dey pay)|burn address and developer/.test(src(f)), f);
  assert.ok(!/burn address and developer wallets/.test(js()));
  assert.ok(!/remaining amount is distributed/.test(readFileSync(join(dist, "index.html"), "utf8") + js()));
});

test("failed-job panel names only a path the site has, with the full job id, and no free re-open promise", () => {
  const p = src("pages.tsx");
  assert.ok(!/re-opens|free of charge/.test(p));
  assert.match(p, /Contact IdentityMD with job \{x\} and your transaction hash to ask for a retry of the unfinished stage\.", \{ x: info\.id \}/);
  assert.match(p, /Payment is final\. There is no refund/);
});

test("recovered report title names events and leagues from the data, not a hard-coded NHL", () => {
  const r = src("recoveredpage.tsx");
  assert.ok(!/NHL games/.test(r));
  assert.match(r, /doc!\.events\.map\(\(e\) => e\.league\)/);
});

test("every new V17 string has a translation in all ten languages", async () => {
  const { V29, V29_KEYS } = await import(join(here, "../src/i18n-ui/v29.ts"));
  for (const l of ["fr", "es", "pt", "it", "ru", "ja", "zh", "th", "pcm", "hi"]) for (const k of V29_KEYS) assert.ok(V29[l][k], `${l}: ${k}`);
  assert.ok(existsSync(join(here, "../src/i18n-ui/v29.ts")));
});
