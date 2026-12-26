// Browser-only regression harness using the repository's already-public historic fixture.
import React from "react";
import { createRoot } from "react-dom/client";
import "../src/styles.css";
import "../src/editorial.css";
import "../src/sports-experience.css";
import "../src/sports-surfaces.css";
import "../src/forecastRanking.css";
import { buildDoc } from "../src/reportdoc";
import { reportPicks } from "../src/toppicks";
import { ForecastCards } from "../src/forecastCardsView";
import { dashboardPdf } from "../src/dashboardPdf";
import { setLang } from "../src/i18n";
import json from "./fixtures/job-09f1c2d9/report.json";
import md from "./fixtures/job-09f1c2d9/report.md?raw";

setLang("en");
const doc = buildDoc(md, [], { v3: json as any, deliveredAtMs: Date.parse("2026-12-05T22:05:00Z") });
const base = reportPicks(doc);
const events = Array.from({length:14}, (_,i) => {
  const x=base.events[i%base.events.length];
  return {...x,e:{...x.e,n:i+1,label:"Fixture "+String(i+1).padStart(2,"0")+" — "+x.e.label,espnId:undefined,start:"2099-01-01T00:00:00Z"}};
});
const picks = {...base, events};
createRoot(document.getElementById("root")!).render(
  <main className="rdash" id="report-regression">
    <header className="rhead"><h1>IMD PICKS report regression</h1></header>
    <ForecastCards picks={picks} cutoff={doc.cutoff}/>
    <p>Research, not advice. No result is guaranteed. 18+ only.</p>
  </main>
);
(window as any).makeRegressionPdf = async () => {
  const file = await dashboardPdf(document.querySelector("#report-regression")!,{fileName:"report-regression.pdf",requestId:"synthetic-regression",verify:"Fixture only — no paid research"});
  const a = document.createElement("a");a.href=file.url;a.download=file.name;a.click();
  return file.pages;
};
