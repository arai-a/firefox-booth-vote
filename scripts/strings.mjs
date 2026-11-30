#!/usr/bin/env node
// Translation helper.
//   node scripts/strings.mjs export ja            -> translations/strings-ja.csv  (open in Google Sheets / Excel, send to the translator)
//   node scripts/strings.mjs import ja [file.csv] -> writes public/locales/ja.json from the filled-in CSV
//   node scripts/strings.mjs check ja             -> lists untranslated strings and broken {placeholders}
// English comes from public/locales/en.json (interface) and netlify/functions/lib/config.mjs (feature + question wording).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [cmd, lang = "ja", file] = process.argv.slice(2);
// `export ja tv` writes only the big-screen strings (TV text, feature names, full-screen button) to strings-ja-tv.csv
const tvOnly = cmd === "export" && file === "tv";
const TV_KEY = /^(tv\.|feature\.|fullscreen\.|list\.separator)/;
const localeFile = (l) => path.join(root, "public/locales", `${l}.json`);
const readJson = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {});

// ---- the full list of English strings, in screen order, each with a note for the translator ----
async function english() {
  const ui = readJson(localeFile("en"));
  const { default: cfg } = await import(pathToFileURL(path.join(root, "netlify/functions/lib/config.mjs")));
  const rows = [];
  const notes = {
    "page.title": "Browser tab title of the voting page.",
    "app.shortName": "Name under the icon if someone adds the page to their home screen. Keep short (about 12 characters).",
    "list.separator": "Goes between names in the “New vote” pop-up on the TV, e.g. “Sidebar, Tab Groups”.",
    "welcome.title": "Big title on the first screen. *Words in asterisks* are shown in purple (keep the asterisks). A line break is allowed where English has one.",
    "vote.title": "Heading above the feature buttons. *Asterisks* = purple.",
    "vote.hintFirst": "Small hint under the heading, before anything is picked.",
    "vote.hintMore": "Hint after the 1st pick.",
    "vote.hintReorder": "Hint after 2 or more picks.",
    "vote.hintNoUser": "Shown when the person taps “I don't use Firefox”.",
    "vote.other": "Button that lets people type their own feature.",
    "vote.otherDefault": "Placeholder name in the ranking box before they have typed anything.",
    "vote.slotEmpty": "Empty ranking box. Small space: keep under about 15 characters.",
    "vote.slotAria": "Screen-reader text only. {rank} = 1st/2nd/3rd, {name} = feature name. Keep both {placeholders}.",
    "vote.removeAria": "Screen-reader text only. Keep {name}.",
    "vote.noUser": "Pill button under the Vote button, for people who don't use Firefox.",
    "vote.error": "Pop-up shown if the phone cannot reach the server.",
    "rank.1": "Label on the ranking boxes. Small space, keep very short (e.g. “1位”).",
    "rank.2": "See rank.1.",
    "rank.3": "See rank.1.",
    "voted.title": "Confirmation heading after voting. *Asterisks* = purple.",
    "peek.title": "Heading of the small live chart shown after voting.",
    "q.next": "Button between survey questions.",
    "q.finish": "Button on the last survey question.",
    "done.title": "Final screen heading. *Asterisks* = purple.",
    "done.again": "Button that resets the page for the next visitor (used on shared booth tablets).",
    "tv.pageTitle": "Browser tab title of the big-screen page (staff only see it).",
    "tv.kicker": "Small label above the TV title (the booth/team tagline).",
    "tv.title": "Big TV title, next to the Firefox logo. Must stay short: the TV is a fixed 16:9 screen. *Asterisks* = purple.",
    "tv.scan": "Heading above the QR code. *Asterisks* = purple.",
    "tv.votesSoFar": "Label under the big vote counter.",
    "tv.more": "Under the chart when there are more features than rows. {n} = a number.",
    "tv.newVote": "Pop-up when a vote arrives. {names} = up to 3 feature names.",
  };
  for (const [k, v] of Object.entries(ui)) rows.push({ key: k, en: v, note: notes[k] || "" });
  for (const f of cfg.features) rows.push({ key: `feature.${f.id}`, en: f.name, note: "Feature name on a button and on the TV chart. Short (buttons are small). Use the official Firefox Japan term if there is one." });
  for (const q of cfg.questions) for (const field of ["prompt", "hint", "placeholder"]) if (q[field]) {
    rows.push({ key: `question.${q.id}.${field}`, en: q[field], note: `Survey question (${q.audience === "nonUsers" ? "shown to people who don't use Firefox" : q.audience === "users" ? "shown to Firefox users" : "shown to everyone"}) · ${field}.${field === "prompt" && q[field].includes("{top}") ? " {top} = the feature they ranked 1st. Keep {top}." : ""}` });
  }
  return rows;
}

// ---- minimal CSV (RFC 4180: quotes, commas and newlines inside cells) ----
const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
function parseCsv(text) {
  text = text.replace(/^﻿/, "");
  const out = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); out.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); out.push(row); }
  return out;
}
const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

const rows = await english();
if (cmd === "export") {
  const have = readJson(localeFile(lang));
  const list = tvOnly ? rows.filter((r) => TV_KEY.test(r.key)) : rows;
  const out = [["key", "English", `Translation (${lang})`, "Notes for translator"], ...list.map((r) => [r.key, r.en, have[r.key] || "", r.note])];
  fs.mkdirSync(path.join(root, "translations"), { recursive: true });
  const f = path.join(root, "translations", `strings-${lang}${tvOnly ? "-tv" : ""}.csv`);
  fs.writeFileSync(f, "﻿" + out.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n");   // BOM so Excel reads Japanese correctly
  console.log(`Wrote ${path.relative(root, f)}: ${list.length} strings, ${out.slice(1).filter((r) => r[2]).length} already translated.`);
} else if (cmd === "import") {
  const f = file || path.join(root, "translations", `strings-${lang}.csv`);
  const known = new Map(rows.map((r) => [r.key, r.en]));
  const result = { ...readJson(localeFile(lang)) }; let skipped = 0;   // merge into what's there, so importing the TV-only sheet never drops other translations
  for (const [key, , tr] of parseCsv(fs.readFileSync(f, "utf8")).slice(1)) {
    if (!known.has(key)) { if (key) { console.warn(`Unknown key ignored: ${key}`); skipped++; } continue; }
    if (tr && tr.trim()) result[key] = key === "list.separator" ? tr : tr.replace(/\r\n/g, "\n").trim();
  }
  const ordered = Object.fromEntries(rows.filter((r) => r.key in result).map((r) => [r.key, result[r.key]]));
  fs.writeFileSync(localeFile(lang), JSON.stringify(ordered, null, 2) + "\n");
  console.log(`Wrote public/locales/${lang}.json: ${Object.keys(ordered).length} of ${rows.length} strings translated${skipped ? `, ${skipped} unknown rows ignored` : ""}.`);
  cmd2();
} else if (cmd === "check") cmd2();
else { console.log("Usage: node scripts/strings.mjs export|import|check <lang> [file.csv]"); process.exit(1); }

function cmd2() {
  const have = readJson(localeFile(lang));
  const missing = rows.filter((r) => !have[r.key]);
  const broken = rows.filter((r) => have[r.key] && vars(have[r.key]) !== vars(r.en));
  if (missing.length) console.log(`\nNot translated yet (${missing.length}); these show in English:\n  ` + missing.map((r) => r.key).join("\n  "));
  if (broken.length) { console.log(`\nPlaceholders differ from English (${broken.length}); fix these:`); broken.forEach((r) => console.log(`  ${r.key}: English has {${vars(r.en)}}, ${lang} has {${vars(have[r.key])}}`)); process.exitCode = 1; }
  if (!missing.length && !broken.length) console.log("All strings translated, placeholders OK.");
}
