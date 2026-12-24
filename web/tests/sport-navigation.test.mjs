import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const output = await build({ entryPoints: [fileURLToPath(new URL("../src/sportNavigation.ts", import.meta.url))], bundle: true, platform: "node", format: "esm", write: false, logLevel: "silent" });
const { publicSportTabs } = await import("data:text/javascript;base64," + Buffer.from(output.outputFiles[0].text).toString("base64"));
const supported = ["UFC", "NHL", "NFL", "NBA", "MLB", "Tennis", "Football", "Cricket", "Boxing", "Golf", "Motorsports", "Rugby", "Volleyball", "Floorball", "Water polo"];

test("core sport controls remain available before loading and after a completely failed or empty schedule", () => {
  assert.deepEqual(publicSportTabs(supported, []), supported);
  assert.deepEqual(publicSportTabs(supported, [], "All"), supported);
  assert.deepEqual(publicSportTabs(supported, [], "Favorites"), supported);
  assert.deepEqual(publicSportTabs(supported, ["Cricket", "Volleyball"], "NHL"), supported);
});

test("dynamic sports appear only from the loaded inventory or the current selection", () => {
  const loaded = ["Basketball", "Handball", "Basketball", "NHL"];
  assert.deepEqual(publicSportTabs(supported, loaded), [...supported, "Basketball", "Handball"]);
  assert.deepEqual(publicSportTabs(supported, [], "Darts"), [...supported, "Darts"]);
  assert.equal(publicSportTabs(supported, []).includes("Darts"), false);
  assert.deepEqual(loaded, ["Basketball", "Handball", "Basketball", "NHL"]);
});

test("retired KHL cannot reappear through loaded feeds, a saved alias route, or supported labels", () => {
  for (const alias of ["KHL", "khl", "КХЛ", "Kontinental Hockey League"]) {
    assert.deepEqual(publicSportTabs([...supported, alias], [alias, "NHL"], alias), supported);
  }
});

test("active public category aliases remain navigable without requiring fixtures", () => {
  for (const alias of ["nhl", "National Hockey League", "MMA", "American football", "Basketball"]) {
    const tabs = publicSportTabs(supported, [], alias);
    assert.equal(tabs.includes(alias), true, alias);
    for (const sport of ["NHL", "NFL", "NBA", "UFC"]) assert.equal(tabs.includes(sport), true, sport);
    assert.equal(tabs.length, supported.length + 1);
  }
});
