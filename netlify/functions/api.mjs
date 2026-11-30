// Booth vote — the whole backend as one Netlify Function, storing in Netlify Blobs.
//
// Why the storage looks the way it does: serverless instances can't share memory or a disk, and Blobs has
// no atomic increment. So nothing is ever read-modified-written. Every vote is its OWN blob, and the
// ballot is encoded in the blob's key, so tallying the TV chart is a single list() with no per-vote GETs:
//
//   votes/<ms>-<id>|<pick1>|<pick2>|<pick3>   ranked picks (URI-encoded; "c:<name>" = write-in, "!nonuser" = skipped)
//   answers/<id>/<questionId>                 one free-text / choice answer, JSON {v, t}
//   customs/<c:name>                          write-in label as first typed
//   approved/<c:name>                         exists = staff approved it for the TV
//   dismissed/<c:name>                        exists = staff dismissed it (off the review list and the TV for good, restorable)
//   kit-uploads/<id>                          an image staff uploaded for a feature's Kit (bytes + {type, name} metadata)
//   meta/kits                                 { featureId: poseName | uploadId } overrides
//   meta/epoch                                "Reset" just moves this timestamp; older data is kept, not deleted
import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";
import cfg from "./lib/config.mjs";

export const config = { path: "/api/*" };

const MAX_PICKS = 3;
// Routes listed here can be READ without the staff PIN (GET only). Empty = everything backstage needs the PIN.
// Anything that changes or deletes data (approve, dismiss, delete, kits, uploads, reset) still needs the staff PIN.
const OPEN_READS = new Set(["/writeins", "/feedback", "/export.csv", "/admin/votes"]);
const POINTS = [3, 2, 1]; // 1st choice = 3 points, 2nd = 2, 3rd = 1
const ID_RE = /^[0-9a-f]{12}$/;
const featureIds = new Set(cfg.features.map((f) => f.id));
const questions = new Map(cfg.questions.map((q) => [q.id, q]));
const norm = (s) => String(s).trim().toLowerCase().replace(/\s+/g, " ");
const enc = encodeURIComponent;
const dec = decodeURIComponent;
const store = () => getStore({ name: "booth-vote", consistency: "strong" });

const json = (obj, status = 200, headers = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const bad = (msg, status = 400) => json({ error: msg }, status);
const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

// ---------- reading (1.5s per-instance cache so a TV polling every 2s doesn't hammer Blobs) ----------
let cache = { at: 0, data: null };
let ansCache = { at: 0, data: null };
let kitCache = { at: 0, data: {} };
// Staff can pick which Kit pose goes with each feature (/kits.html). Only overrides are stored: { featureId: poseName }.
async function getKits() {
  if (Date.now() - kitCache.at < 1500) return kitCache.data;
  let data = {};
  try { const raw = await store().get("meta/kits"); data = raw ? JSON.parse(raw) : {}; } catch { /* no overrides yet */ }
  kitCache = { at: Date.now(), data };
  return data;
}
const bust = () => { cache = { at: 0, data: null }; ansCache = { at: 0, data: null }; kitCache = { at: 0, data: {} }; };

async function listKeys(s, prefix) {
  const { blobs } = await s.list({ prefix });
  return blobs.map((b) => b.key);
}

async function load() {
  if (cache.data && Date.now() - cache.at < 1500) return cache.data;
  const s = store();
  const [voteKeys, customKeys, approvedKeys, dismissedKeys, epochRaw] = await Promise.all([
    listKeys(s, "votes/"), listKeys(s, "customs/"), listKeys(s, "approved/"), listKeys(s, "dismissed/"), s.get("meta/epoch"),
  ]);
  const epoch = Number(epochRaw) || 0;

  const votes = [];
  for (const key of voteKeys) {
    const m = /^votes\/(\d+)-([0-9a-f]{12})((?:\|[^|]*)*)$/.exec(key);
    if (!m || Number(m[1]) <= epoch) continue;
    const picks = m[3].split("|").slice(1).map(dec);
    const nonUser = picks.includes("!nonuser");
    votes.push({ id: m[2], ts: Number(m[1]), nonUser, picks: nonUser ? [] : picks, key });
  }
  votes.sort((a, b) => a.ts - b.ts);

  const approved = new Set(approvedKeys.map((k) => dec(k.slice("approved/".length))));
  const dismissed = new Set(dismissedKeys.map((k) => dec(k.slice("dismissed/".length))));
  const customs = new Map();
  await Promise.all(customKeys.map(async (k) => {
    const key = dec(k.slice("customs/".length));
    customs.set(key, { label: (await s.get(k)) || key, approved: approved.has(key) && !dismissed.has(key), dismissed: dismissed.has(key) });
  }));

  cache = { at: Date.now(), data: { votes, customs, epoch } };
  return cache.data;
}

async function results() {
  const { votes, customs } = await load();
  const kits = await getKits();
  const approved = [...customs].filter(([, c]) => c.approved).map(([id, c]) => ({ id, name: c.label }));
  const favorite = Object.fromEntries([...cfg.features.map((f) => f.id), ...approved.map((c) => c.id)].map((id) => [id, 0]));
  let nonUsers = 0;
  for (const v of votes) {
    if (v.nonUser) { nonUsers++; continue; }
    v.picks.forEach((f, rank) => { if (f in favorite) favorite[f] += POINTS[rank] || 0; });
  }
  return { total: votes.length - nonUsers, nonUsers, favorite, custom: approved, kits };
}

// ---------- staff access: PIN -> signed, expiring cookie (no server-side sessions needed) ----------
const PIN = process.env.ADMIN_PIN;
const hmac = (msg) => crypto.createHmac("sha256", crypto.createHash("sha256").update("booth-vote:" + PIN).digest()).update(String(msg)).digest("hex");
function isAdmin(req) {
  if (!PIN) return false; // admin stays locked until ADMIN_PIN is set
  const raw = (req.headers.get("cookie") || "").split(/;\s*/).map((c) => c.split("=")).find(([k]) => k === "adm")?.[1] || "";
  const [exp, sig] = raw.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const good = hmac(exp);
  return sig.length === good.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good));
}
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest();

async function login(req, context) {
  if (!PIN) return bad("Staff PIN isn't set on the server yet", 503);
  const s = store();
  const fkey = "fail/" + sha(context.ip || "unknown").toString("hex").slice(0, 16);
  const f = JSON.parse((await s.get(fkey)) || '{"n":0,"until":0}');
  if (Date.now() < f.until) return bad("Too many tries. Wait a minute.", 429);
  const { pin } = await req.json().catch(() => ({}));
  if (!crypto.timingSafeEqual(sha(pin ?? ""), sha(PIN))) {
    f.n++; if (f.n >= 5) { f.until = Date.now() + 60000; f.n = 0; }
    await s.set(fkey, JSON.stringify(f));
    return bad("Wrong PIN", 401);
  }
  if (f.n) await s.delete(fkey);
  const exp = Date.now() + 12 * 3600 * 1000;
  const secure = new URL(req.url).protocol === "https:" ? "; Secure" : "";
  return json({ ok: true }, 200, { "set-cookie": `adm=${exp}.${hmac(exp)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${secure}` });
}

// ---------- answers (only read by staff, so a handful of GETs per refresh is fine) ----------
async function loadAnswers() {
  if (ansCache.data && Date.now() - ansCache.at < 3000) return ansCache.data;
  const data = await readAnswers();
  ansCache = { at: Date.now(), data };
  return data;
}
async function readAnswers() {
  const s = store();
  const { votes } = await load();
  const live = new Map(votes.map((v) => [v.id, v]));
  const keys = (await listKeys(s, "answers/")).filter((k) => live.has(k.split("/")[1]));
  const out = [];
  for (let i = 0; i < keys.length; i += 25) {
    await Promise.all(keys.slice(i, i + 25).map(async (k) => {
      const [, id, q] = k.split("/");
      const a = JSON.parse((await s.get(k)) || "null");
      if (a) out.push({ id, q, v: a.v, t: a.t });
    }));
  }
  return out;
}

// ---------- deleting (staff only). This really removes the blobs; it can't be undone. ----------
async function deleteKeys(s, keys) {
  for (let i = 0; i < keys.length; i += 25) await Promise.all(keys.slice(i, i + 25).map((k) => s.delete(k)));
}
// A write-in that no remaining vote uses would linger as a ghost (and, if approved, show on the TV at 0), so drop it.
async function dropUnusedCustoms() {
  const s = store();
  bust();
  const { votes, customs } = await load();
  const used = new Set(votes.flatMap((v) => v.picks));
  const stale = [...customs.keys()].filter((k) => !used.has(k));
  await deleteKeys(s, stale.flatMap((k) => ["customs/" + enc(k), "approved/" + enc(k), "dismissed/" + enc(k)]));
  bust();
}

// ---------- uploaded Kit images (staff only to add, public to view so the TV and phones can load them) ----------
const UP = "kit-uploads/";
const MAX_UPLOAD = 4 * 1024 * 1024; // function request bodies top out around 4.5 MB once base64-encoded
// Trust the bytes, not the label the browser sent.
function sniffType(buf) {
  const b = new Uint8Array(buf.slice(0, 16));
  const at = (i, str) => [...str].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0x89 && at(1, "PNG")) return "image/png";
  if (at(0, "GIF8")) return "image/gif";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (at(0, "RIFF") && at(8, "WEBP")) return "image/webp";
  if (new TextDecoder().decode(new Uint8Array(buf.slice(0, 2000))).toLowerCase().includes("<svg")) return "image/svg+xml";
  return null;
}

// ---------- routes ----------
export default async (req, context) => {
  const url = new URL(req.url);
  const p = url.pathname.replace(/^\/api/, "") || "/";
  const post = req.method === "POST";
  try {
    if (p === "/config") {
      const kits = await getKits();
      return json({ ...cfg, features: cfg.features.map((f) => ({ ...f, defaultKit: f.kit, kit: kits[f.id] || f.kit })) });
    }
    if (p === "/results") return json(await results());

    if (p.startsWith("/kit-image/")) {
      const id = p.slice("/kit-image/".length);
      if (!/^u-[a-z0-9-]{1,60}$/.test(id)) return bad("not found", 404);
      const hit = await store().getWithMetadata(UP + id, { type: "arrayBuffer" });
      if (!hit) return bad("not found", 404);
      return new Response(hit.data, { headers: {
        "content-type": hit.metadata?.type || "application/octet-stream",
        "cache-control": "public, max-age=31536000, immutable",   // ids are unique, so a given id never changes
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",   // an uploaded SVG can never run script, even if opened directly
      } });
    }

    if (p === "/vote" && post) {
      const body = await req.json().catch(() => ({}));
      const s = store();
      const id = crypto.randomBytes(6).toString("hex");
      let picks;
      if (body.nonUser === true) picks = ["!nonuser"]; // "I don't use Firefox": no feature votes
      else {
        picks = [...new Set(Array.isArray(body.favorites) ? body.favorites : [])];
        if (!picks.every((f) => featureIds.has(f))) return bad("unknown feature");
        if (typeof body.custom === "string" && body.custom.trim()) {
          let label = body.custom.trim().replace(/\s+/g, " ").slice(0, 30);
          const match = cfg.features.find((f) => norm(f.name) === norm(label));
          if (match) { if (!picks.includes(match.id)) picks.push(match.id); } // typed an existing feature: just vote for it
          else {
            const key = "c:" + norm(label);
            const ck = "customs/" + enc(key);
            if (!(await s.get(ck))) await s.set(ck, label); // first spelling wins
            // keep the write-in at the rank the voter gave it (0 = top pick)
            picks.splice(Math.min(Math.max(Number(body.customIndex) || 0, 0), picks.length), 0, key);
          }
        }
        if (picks.length < 1 || picks.length > MAX_PICKS) return bad(`pick 1 to ${MAX_PICKS}`);
      }
      await s.set(`votes/${Date.now()}-${id}|${picks.map(enc).join("|")}`, "1");
      bust();
      return json({ id });
    }

    if (p === "/answer" && post) {
      const { id, q, value } = await req.json().catch(() => ({}));
      const question = questions.get(q);
      if (!ID_RE.test(id || "") || !question) return bad("bad request");
      let v = value;
      if (question.type === "text") v = String(value ?? "").slice(0, 500);
      else if (question.type === "scale") v = Math.min(5, Math.max(1, Number(value) || 0));
      else if (question.type === "single") {
        const ok = question.optionsFrom === "features" ? featureIds.has(value) || value === "none" : (question.options || []).some((o) => o.id === value);
        if (!ok) return bad("bad option");
      }
      await store().set(`answers/${id}/${q}`, JSON.stringify({ v, t: Date.now() }));
      return json({ ok: true });
    }

    // ----- staff -----
    if (p === "/admin/me") return json({ ok: isAdmin(req), local: false });
    if (p === "/admin/login" && post) return await login(req, context);
    if (!p.startsWith("/admin/") && !["/writeins", "/approve", "/dismiss", "/feedback", "/export.csv", "/reset"].includes(p)) return bad("not found", 404);
    if (!isAdmin(req) && !(req.method === "GET" && OPEN_READS.has(p))) return p === "/export.csv" ? new Response("Staff login required", { status: 401 }) : bad("login", 401);

    const nameOf = (id, customs) => customs.get(id)?.label ?? cfg.features.find((f) => f.id === id)?.name ?? id;

    if (p === "/admin/kit-upload" && post) {
      const buf = await req.arrayBuffer();
      if (!buf.byteLength) return bad("empty file");
      if (buf.byteLength > MAX_UPLOAD) return bad("over 4 MB", 413);
      const type = sniffType(buf);
      if (!type) return bad("use an SVG, PNG, WebP, GIF or JPEG");
      const name = (url.searchParams.get("name") || "image").replace(/[^\w .-]/g, "").trim().slice(0, 40) || "image";
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "image";
      const id = `u-${Date.now().toString(36)}-${slug}`;
      await store().set(UP + id, buf, { metadata: { type, name } });
      return json({ ok: true, upload: { id, name, type } });
    }
    if (p === "/admin/kit-uploads") {
      const s = store(), out = [];
      await Promise.all((await listKeys(s, UP)).map(async (k) => { const m = await s.getMetadata(k); if (m) out.push({ id: k.slice(UP.length), name: m.metadata?.name || k, type: m.metadata?.type }); }));
      return json(out.sort((a, b) => b.id.localeCompare(a.id)));   // newest first
    }
    if (p === "/admin/kit-upload-delete" && post) {
      const { id } = await req.json().catch(() => ({}));
      if (!/^u-[a-z0-9-]{1,60}$/.test(id || "")) return bad("bad id");
      const s = store();
      await s.delete(UP + id);
      const kits = { ...(await getKits()) };           // any feature using it goes back to its default Kit
      const used = Object.keys(kits).filter((f) => kits[f] === id);
      if (used.length) { used.forEach((f) => delete kits[f]); await s.set("meta/kits", JSON.stringify(kits)); }
      bust();
      return json({ ok: true, reset: used });
    }
    if (p === "/admin/kit" && post) {
      const { feature, kit } = await req.json().catch(() => ({}));
      if (!featureIds.has(feature)) return bad("unknown feature");
      if (kit != null && kit !== "" && !/^[a-z0-9-]{1,60}$/.test(kit)) return bad("bad kit name");
      if (typeof kit === "string" && kit.startsWith("u-") && !(await store().getMetadata(UP + kit))) return bad("unknown upload");
      const kits = { ...(await getKits()) };
      if (kit) kits[feature] = kit; else delete kits[feature];   // empty = back to the default
      await store().set("meta/kits", JSON.stringify(kits));
      bust();
      return json({ ok: true, kits });
    }
    if (p === "/admin/votes") { // every vote, newest first, with its ranked picks and answers (for deleting test votes)
      const { votes, customs } = await load();
      const answers = await loadAnswers();
      const by = {};
      for (const a of answers) (by[a.id] ||= {})[a.q] = a.v;
      return json(votes.slice().reverse().map((v) => ({ id: v.id, ts: v.ts, nonUser: v.nonUser, picks: v.picks.map((f) => nameOf(f, customs)), answers: by[v.id] || {} })));
    }
    if (p === "/admin/delete" && post) {
      const { ids } = await req.json().catch(() => ({}));
      if (!Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every((i) => ID_RE.test(i))) return bad("bad ids");
      const s = store();
      const { votes } = await load();
      const gone = votes.filter((v) => ids.includes(v.id));
      const keys = gone.map((v) => v.key);
      for (const v of gone) keys.push(...(await listKeys(s, `answers/${v.id}/`)));
      await deleteKeys(s, keys);
      await dropUnusedCustoms();
      return json({ ok: true, deleted: gone.length });
    }
    if (p === "/admin/delete-all" && post) { // wipe everything, including data hidden by an earlier "fresh count"
      const { confirm } = await req.json().catch(() => ({}));
      if (confirm !== "DELETE") return bad("type DELETE to confirm");
      const s = store();
      const keys = (await Promise.all(["votes/", "answers/", "customs/", "approved/", "dismissed/"].map((pre) => listKeys(s, pre)))).flat();
      await deleteKeys(s, keys);
      await s.delete("meta/epoch");
      bust();
      return json({ ok: true, deleted: keys.length });
    }
    if (p === "/writeins") {
      const { votes, customs } = await load();
      const counts = {};
      for (const v of votes) for (const f of v.picks) counts[f] = (counts[f] || 0) + 1;
      return json([...customs].map(([key, c]) => ({ key, label: c.label, approved: c.approved, dismissed: !!c.dismissed, count: counts[key] || 0 })).sort((a, b) => b.count - a.count));
    }
    if (p === "/dismiss" && post) { // dismiss = off the review list and the TV; restore = back to "review". The write-in's votes are untouched.
      const { key, dismissed } = await req.json().catch(() => ({}));
      const { customs } = await load();
      if (!customs.has(key)) return bad("unknown write-in");
      const s = store();
      if (dismissed) { await s.set("dismissed/" + enc(key), "1"); await s.delete("approved/" + enc(key)); }
      else await s.delete("dismissed/" + enc(key));
      bust();
      return json({ ok: true });
    }
    if (p === "/approve" && post) {
      const { key, approved } = await req.json().catch(() => ({}));
      const { customs } = await load();
      if (!customs.has(key)) return bad("unknown write-in");
      const s = store();
      if (approved) await s.set("approved/" + enc(key), "1"); else await s.delete("approved/" + enc(key));
      bust();
      return json({ ok: true });
    }
    if (p === "/feedback") {
      const { votes, customs } = await load();
      const byId = new Map(votes.map((v) => [v.id, v]));
      const textQ = new Set(cfg.questions.filter((q) => q.type === "text").map((q) => q.id));
      const list = (await loadAnswers()).filter((a) => textQ.has(a.q) && a.v)
        .map((a) => ({ t: a.t, q: a.q, text: a.v, top: byId.get(a.id)?.picks[0] ? nameOf(byId.get(a.id).picks[0], customs) : null }));
      return json(list.sort((a, b) => b.t - a.t));
    }
    if (p === "/export.csv") {
      const { votes, customs } = await load();
      const answers = await loadAnswers();
      const qs = cfg.questions;
      const rows = [["id", "time", "favorites", ...qs.map((q) => q.id)].map(csvCell).join(",")];
      for (const v of votes) {
        const mine = Object.fromEntries(answers.filter((a) => a.id === v.id).map((a) => [a.q, a.v]));
        rows.push([v.id, new Date(v.ts).toISOString(), v.nonUser ? "(doesn't use Firefox)" : v.picks.map((f) => nameOf(f, customs)).join(" | "), ...qs.map((q) => mine[q.id] ?? "")].map(csvCell).join(","));
      }
      return new Response(rows.join("\n"), { headers: { "content-type": "text/csv", "content-disposition": 'attachment; filename="booth-votes.csv"' } });
    }
    if (p === "/reset" && post) { // soft reset: start a fresh count, nothing is deleted
      await store().set("meta/epoch", String(Date.now()));
      bust();
      return json({ ok: true });
    }
    return bad("not found", 404);
  } catch (e) {
    return json({ error: String(e?.message || e) }, 500);
  }
};
