import test from "node:test";
import assert from "node:assert/strict";
import { formStart, startForForm } from "../src/researchForm.ts";

test("explicit UTC form dates round-trip without a browser timezone assumption", () => {
  const instant = formStart("2027-01-05T19:30", "utc");
  assert.equal(instant, "2027-01-05T19:30:00.000Z");
  assert.equal(startForForm(instant, "utc"), "2027-01-05T19:30");
  for (const invalid of ["2027-02-29T12:00", "2027-04-31T19:30", "2027-01-05T25:00", "2027-01-05", "garbage", ""]) assert.equal(formStart(invalid, "utc"), null);
  assert.equal(formStart("2028-02-29T12:00", "utc"), "2028-02-29T12:00:00.000Z");
});

test("local form rejects skipped and ambiguous daylight-saving times instead of moving an event", () => {
  const previous = process.env.TZ;
  process.env.TZ = "America/Toronto";
  try {
    assert.equal(formStart("2027-03-14T02:30", "local"), null);
    assert.equal(formStart("2027-11-07T01:30", "local"), null);
    assert.equal(formStart("2027-01-05T19:30", "local"), "2027-01-06T00:30:00.000Z");
    assert.equal(startForForm("2027-01-06T00:30:00.000Z", "local"), "2027-01-05T19:30");
    assert.equal(formStart("2027-11-07T06:30", "utc"), "2027-11-07T06:30:00.000Z");
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});
