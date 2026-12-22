import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const bundled = await build({ entryPoints: [fileURLToPath(new URL("../src/serviceUrl.ts", import.meta.url))],
  bundle: true, platform: "node", format: "esm", write: false, logLevel: "error" });
const { publicServiceUrl, PUBLIC_SERVICE_WORKER: base } = await import("data:text/javascript;base64," + Buffer.from(bundled.outputFiles[0].text).toString("base64"));

test("public checks use this deployment's own origin for the configured production service", () => {
  for (const origin of ["https://imdpicks.com", "https://www.imdpicks.com", "https://launch-3500-imd-picks-complete.pages.dev", "https://release-123.launch-3500-imd-picks-complete.pages.dev"])
    for (const path of ["/capacity", "/admission/check"])
      assert.equal(publicServiceUrl(base + "/", path, origin), origin + "/api/swarm" + path);
});

test("other services and unrelated deployments retain their own direct destination", () => {
  for (const origin of [undefined, "http://imdpicks.com", "https://imdpicks.com:8443", "https://imdpicks.com/path", "https://imdpicks.com.evil.example", "https://other.pages.dev", "https://a.b.launch-3500-imd-picks-complete.pages.dev"])
    assert.equal(publicServiceUrl(base, "/capacity", origin), base + "/capacity");
  assert.equal(publicServiceUrl("https://different-worker.example/", "/admission/check", "https://imdpicks.com"), "https://different-worker.example/admission/check");
  assert.equal(publicServiceUrl(base + "?token=example", "/capacity", "https://imdpicks.com"), base + "?token=example/capacity");
});

test("the bridge cannot be selected for wallet, report, or operator routes", () => {
  for (const path of ["/auth/session", "/reports", "/admin/pass", "/capacity?url=https://elsewhere.example"])
    assert.throws(() => publicServiceUrl(base, path, "https://imdpicks.com"), /Unsupported public service route/);
});
