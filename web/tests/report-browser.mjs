import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(process.env.REPORT_TEST_REQUIRE || import.meta.url)("playwright");
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_BIN||"/usr/bin/google-chrome",args:["--no-sandbox"]});
try {
  const page = await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});
  await page.route("**/*", r => r.request().url().startsWith("http://127.0.0.1:4175") ? r.continue() : r.abort());
  page.on("pageerror", err => console.error("PAGE ERROR",err.message));
  await page.goto("http://127.0.0.1:4175/tests/report-browser.html");
  await page.waitForFunction(()=>document.querySelectorAll(".forecast-card").length===14);
  assert.equal(await page.locator(".forecast-card .forecast-choice").count(),14);
  assert.equal(await page.locator(".forecast-card .forecast-alt").count(),14);
  assert.ok(await page.evaluate(()=>[...document.querySelectorAll(".forecast-card")].every(el=>el.scrollWidth<=el.clientWidth+2)), "mobile cards must not overflow");
  await page.setViewportSize({width:1200,height:900});
  const download=page.waitForEvent("download",{timeout:90000});
  const pages=await page.evaluate(()=>window.makeRegressionPdf());
  console.log("Actual exported PDF pages:",pages);
  const saved=join(mkdtempSync(join(tmpdir(),"imd-report-browser-")),"report.pdf");
  await (await download).saveAs(saved);
  const pdf=execFileSync("pdftotext",["-layout",saved,"-"],{encoding:"utf8"}).replace(/\s+/g," ");
  for(let i=1;i<=14;i++) assert.ok(pdf.includes("Fixture "+String(i).padStart(2,"0")),"PDF contains event "+i);
  assert.ok(pdf.includes("Approximate combined odds"),"combined status is retained");
  assert.ok(pages<=10,"compact 14-event PDF should fit at most 10 pages; got "+pages);
  console.log("Browser validated 14 primary/alternative cards, mobile overflow, readable PDF with "+pages+" pages.");
} finally {await browser.close();}
