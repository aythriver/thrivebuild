/**
 * /api/contact: the only way the site's forms reach your inbox.
 *
 *   GET   returns the public Turnstile site key, so it lives in one env variable
 *   POST  checks a submission for spam, then forwards it to FormSubmit, which
 *         emails it to sam@thrivebuild.co with a copy to aythriver@gmail.com
 *
 * Environment variables (Vercel > Settings > Environment Variables, or .env):
 *   TURNSTILE_SITE_KEY     from Cloudflare, public
 *   TURNSTILE_SECRET_KEY   from Cloudflare, private
 *   FORMSUBMIT_ID          optional, replaces the FormSubmit address ID below
 *
 * Until both Turnstile keys are set, Turnstile is skipped and the other checks
 * still run, so leads keep arriving.
 */
"use strict";

const EMAIL = "sam@thrivebuild.co";
const CC = "aythriver@gmail.com";
const DEFAULT_FORMSUBMIT_ID = "767b7119365982ec0d15aab06df33e14";
const MIN_MS = 3000;
const MAX_BODY = 50000;
// FormSubmit can take over a minute to answer. Keep this below maxDuration in vercel.json.
const FORWARD_TIMEOUT_MS = 110000;

// The fields each form may send, in the order they appear in the email.
// Anything else in the request is ignored.
const FORMS = {
  intake: {
    fields: ["Name", "Email", "Company", "Website", "City and state", "Team size", "How leads reach them", "Biggest headache", "Software", "Phone", "Notes"],
    required: ["Name", "Email", "Company"],
    name: "Name",
    subject: (f) => `New Thrivebuild lead: ${f.Company} (${f.Software})`,
  },
  "money-check": {
    fields: ["First name", "Email", "Company"],
    required: ["First name", "Email", "Company"],
    name: "First name",
    subject: () => "Money check request",
  },
};

const MESSAGES = {
  generic: `Something went wrong. Please email ${EMAIL} instead.`,
  honeypot: `We could not send this. Please email ${EMAIL} instead.`,
  fast: "That was quick! Please wait a few seconds, then press the button again.",
  missing: "Please fill in your name, email and company, then try again.",
  name: "Please check your name. Write it the way you would sign an email, for example Sam Adebayo.",
  link: "Please remove the link from your notes, then try again. Your website can go in the Website field.",
  turnstile: `We could not confirm you are human. Please try again. If it keeps happening, turn off your ad blocker for this page or email ${EMAIL}.`,
};

// ---------------------------------------------------------------------------
// Checks. Kept light on purpose: a missed spam message costs less than a lost lead.
// ---------------------------------------------------------------------------

// Real links only: http(s)://, www., or a domain followed by a path (bit.ly/abc).
// Tool names such as "Make.com" or "monday.com/GoHighLevel" are fine.
const LINK = /https?:\/\/|\bwww\.[a-z0-9-]|\b(?!(?:monday|make|gohighlevel|hubspot|salesforce|zapier|calendly)\.com\b)[a-z0-9-]+\.(?:com|net|org|io|co|ly|me|ru|cn|xyz|top|info|biz|site|online|store|shop|club|link|click|live|gl|gd|gg|cc|to|app|dev|ai|uk|us|eu|de|su|at|is|tk|ws|pw|vip|icu|page|space|website)\/[^\s/]/i;
const hasLink = (text) => LINK.test(text);

// Bot names such as "ThomasFum" (two names run together), "xKqRtPzLm" or "anna48213".
// Leaves DeShawn, MacKenzie, McDonald and every non-Latin name alone.
function looksGenerated(name) {
  const n = name.trim();
  if (hasLink(n) || /\d{3,}/.test(n)) return true;
  if (/^[A-Z][a-z]{3,}[A-Z][a-z]+$/.test(n)) return true;
  return n.split(/\s+/).some((word) => (word.match(/[a-z][A-Z]/g) || []).length >= 3);
}

// Returns null when the submission is fine, or the reason it was blocked
function checkSubmission(body) {
  const form = Object.prototype.hasOwnProperty.call(FORMS, body.form) ? FORMS[body.form] : null;
  if (!form) return "generic";
  if (clean(body._honey)) return "honeypot";
  if (!(Number(body._elapsed) >= MIN_MS)) return "fast";
  const f = readFields(form, body);
  if (form.required.some((k) => !f[k]) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.Email)) return "missing";
  if (looksGenerated(f[form.name])) return "name";
  if (f.Notes && hasLink(f.Notes)) return "link";
  return null;
}

const clean = (v, max = 5000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const oneLine = (s, max = 150) => s.replace(/\s+/g, " ").slice(0, max);

function readFields(form, body) {
  const sent = body.fields && typeof body.fields === "object" ? body.fields : {};
  return Object.fromEntries(form.fields.map((k) => [k, k === "Notes" ? clean(sent[k]) : oneLine(clean(sent[k]), 300)]));
}

async function passesTurnstile(token, ip) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret || !process.env.TURNSTILE_SITE_KEY) {
    console.warn("contact: Turnstile keys are not set, so the Turnstile check was skipped");
    return true;
  }
  if (!token) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, response: token, ...(ip ? { remoteip: ip } : {}) }),
      signal: AbortSignal.timeout(5000),
    });
    const data = await res.json();
    if (data.success) return true;
    const codes = data["error-codes"] || [];
    console.warn("contact: Turnstile said no:", codes.join(", "));
    // Our own setup or Cloudflare is at fault, not the visitor: don't lose the lead
    return codes.some((c) => /secret|internal-error/.test(c));
  } catch (err) {
    console.error("contact: Turnstile could not be reached:", err.name);
    return true;
  }
}

async function forward(form, f, pageUrl) {
  const payload = {
    _cc: CC,
    _template: "table",
    _captcha: "false",
    _subject: oneLine(form.subject(f)),
    _replyto: f.Email,
    ...f,
    "Page URL": pageUrl,
  };
  const res = await fetch(`https://formsubmit.co/ajax/${process.env.FORMSUBMIT_ID || DEFAULT_FORMSUBMIT_ID}`, {
    method: "POST",
    // FormSubmit only accepts requests that say which website they come from
    headers: { "Content-Type": "application/json", Accept: "application/json", Origin: "https://thrivebuild.co", Referer: "https://thrivebuild.co/" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
  });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch (err) { /* not JSON, so not a success */ }
  const ok = res.ok && String(data.success) === "true";
  if (!ok) console.error(`contact: FormSubmit answered ${res.status}:`, data.message || "no JSON message");
  return ok;
}

// ---------------------------------------------------------------------------
// Request handling
// ---------------------------------------------------------------------------
async function readBody(req) {
  if (req.body !== undefined) return typeof req.body === "string" ? JSON.parse(req.body) : req.body; // Vercel has parsed it
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > MAX_BODY) throw new Error("too large");
  }
  return JSON.parse(raw);
}

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

module.exports = async (req, res) => {
  const reject = (status, reason) => send(res, status, { success: false, reason, message: MESSAGES[reason] });

  if (req.method === "GET") {
    const ready = process.env.TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY;
    return send(res, 200, { turnstileSiteKey: ready ? process.env.TURNSTILE_SITE_KEY : "" });
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return reject(405, "generic");
  }
  if (!/application\/json/i.test(req.headers["content-type"] || "")) {
    // The browser sent the plain form, which only happens with JavaScript off
    res.statusCode = 400;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.end(`This form needs JavaScript. Please turn it on, or email ${EMAIL} instead.`);
  }

  let body;
  try { body = await readBody(req); } catch (err) { return reject(400, "generic"); }
  if (!body || typeof body !== "object") return reject(400, "generic");

  const problem = checkSubmission(body);
  if (problem) {
    console.warn("contact: blocked,", problem);
    return reject(422, problem);
  }
  const ip = clean(req.headers["x-forwarded-for"]).split(",")[0].trim();
  if (!(await passesTurnstile(clean(body._turnstile), ip))) return reject(422, "turnstile");

  try {
    const form = FORMS[body.form];
    if (await forward(form, readFields(form, body), oneLine(clean(body.page), 300))) return send(res, 200, { success: true });
  } catch (err) {
    console.error("contact: could not reach FormSubmit:", err.name);
  }
  return reject(502, "generic");
};

module.exports.looksGenerated = looksGenerated;
module.exports.hasLink = hasLink;
