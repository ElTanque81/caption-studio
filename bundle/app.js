/**
 * Caption Studio — Anna App bundle.
 *
 * Host APIs used (declared in manifest.json → ui.host_api):
 *   anna.llm.complete({ messages, systemPrompt, maxTokens, temperature })
 *     — text prompts, and one text + image message to read a product photo
 *   anna.storage.get({ key }) → { value }   /   anna.storage.set({ key, value })
 *   anna.chat.write_message({ role, content })   (not used yet, reserved)
 *   anna.window.set_title({ title })
 *
 * When opened outside Anna (plain browser preview) the SDK import fails and
 * the app runs in "preview" mode: localStorage + canned demo copy.
 */

import { UI_LANGS, COPY_LANG_FOR_UI, setUiLang, uiLang, detectUiLang, t } from "./i18n.js";
import { QUICK_LANGS, hasQuick, quickVariants, hashtagIdeas } from "./quick.js";

const SDK_URL = "/static/anna-apps/_sdk/latest/index.js";

// `name` is what the model sees; the interface shows pName(p).
const PLATFORMS = [
  { id: "shop", name: "Shop listing", color: "var(--shop)", limit: 2000, hashtags: 0,
    guide: "A product description for an online shop (Etsy/Shopify). Open with the benefit, then 3–5 short scannable lines on materials, size, care and why it's special. No hashtags. 80–160 words." },
  { id: "instagram", name: "Instagram", color: "var(--instagram)", limit: 2200, hashtags: 8,
    guide: "An Instagram caption. Strong first line (it is cut off after ~125 characters), short paragraphs, end with the call to action. 40–90 words." },
  { id: "tiktok", name: "TikTok", color: "var(--tiktok)", limit: 4000, hashtags: 5,
    guide: "A TikTok caption. Punchy, conversational, hook in the first 8 words, may use 'POV:' or a question. 15–40 words." },
  { id: "pinterest", name: "Pinterest", color: "var(--pinterest)", limit: 500, hashtags: 4,
    guide: "A Pinterest pin description. Search-friendly: name the product and use cases with natural keywords. 30–60 words." },
  { id: "linkedin", name: "LinkedIn", color: "var(--linkedin)", limit: 3000, hashtags: 3,
    guide: "A LinkedIn post. Professional but human, a small story or insight behind the product, line breaks between thoughts. 60–120 words. Few or no emoji." },
  { id: "x", name: "X", color: "var(--x)", limit: 280, hashtags: 2,
    guide: "A post for X. One or two sentences. The whole text INCLUDING hashtags must stay under 270 characters." },
];

const pName = (p) => (p.id === "shop" ? t("platform.shop") : p.name);

// Languages the copy can be written in (separate from the interface language).
const LANGUAGES = ["English", "Deutsch", "中文", "Русский", "हिन्दी", "Español", "Français", "Italiano", "Português", "Nederlands", "Polski", "Türkçe", "日本語", "한국어"];

const KEYS = {
  brands: "caption-studio:brands",
  activeBrand: "caption-studio:active-brand",
  history: "caption-studio:history",
  products: "caption-studio:products",
  last: "caption-studio:last-brief",
  theme: "caption-studio:theme",
  uiLang: "caption-studio:ui-lang",
};

/* Theme: "auto" follows the system, "light"/"dark" are fixed. Anna does not
   pass a theme to apps, so the app keeps its own choice. */
const THEMES = {
  auto:  { next: "light", icon: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor"/></svg>' },
  light: { next: "dark",  icon: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="currentColor"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6 13 13M3 13l1.4-1.4M11.6 4.4 13 3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>' },
  dark:  { next: "auto",  icon: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.5 10.2A6 6 0 0 1 5.8 2.5a6 6 0 1 0 7.7 7.7z" fill="currentColor"/></svg>' },
};

function applyTheme(name) {
  const th = THEMES[name] ? name : "auto";
  if (th === "auto") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", th);
  const btn = document.getElementById("theme");
  if (btn) {
    const label = t(`theme.${th}`);
    btn.innerHTML = `${THEMES[th].icon}<span></span>`;
    btn.querySelector("span").textContent = label;
    btn.dataset.theme = th;
    btn.setAttribute("aria-label", t("theme.aria", { name: label }));
    btn.title = label;
  }
  try { localStorage.setItem(KEYS.theme, th); } catch {}
  return th;
}

// Apply the last choices before anything else renders, to avoid a flash.
try { setUiLang(localStorage.getItem(KEYS.uiLang) || detectUiLang()); } catch { setUiLang(detectUiLang()); }
try { applyTheme(localStorage.getItem(KEYS.theme) || "auto"); } catch { applyTheme("auto"); }

const DEFAULT_BRAND = { id: "default", name: "My brand", voice: "Friendly, clear and honest", audience: "", avoid: "", emoji: "few" };

const $ = (s) => document.querySelector(s);

const state = {
  anna: null,
  brands: [],
  activeBrandId: "default",
  history: [],
  products: [], // saved product profiles: the brief without platforms
  productId: null, // the profile that is loaded in the form
  historyAll: false, // show the history of every product, not just the loaded one
  results: null, // { brief, byPlatform: { [id]: [{ text, hashtags }] } }
  tab: null,
  busy: false,
  status: null, // { key, vars, isError } so it can be re-rendered in another language
  photo: { busy: false, status: null, undo: null },
};

/* ------------------------------------------------------------------ host */

async function connect() {
  try {
    const mod = await import(SDK_URL);
    state.anna = await mod.AnnaAppRuntime.connect();
    $("#conn").classList.add("on");
    state.anna.window.set_title({ title: "Caption Studio" }).catch(() => {});
  } catch (e) {
    state.anna = null;
    console.info("[caption-studio] preview mode:", e?.message || e);
  }
  $("#conn").title = t(state.anna ? "conn.on" : "conn.preview");
}

async function load(key, fallback) {
  try {
    if (state.anna) {
      const r = await state.anna.storage.get({ key });
      return r && r.value != null ? r.value : fallback;
    }
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function save(key, value) {
  try {
    if (state.anna) await state.anna.storage.set({ key, value });
    else localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn("[caption-studio] save failed", key, e);
  }
}

/* -------------------------------------------------------------- language */

function applyStaticText() {
  document.documentElement.lang = uiLang();
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-ph]")) el.placeholder = t(el.dataset.i18nPh);
  for (const el of document.querySelectorAll("[data-i18n-aria]")) el.setAttribute("aria-label", t(el.dataset.i18nAria));
  for (const el of document.querySelectorAll("[data-i18n-alt]")) el.alt = t(el.dataset.i18nAlt);
  $("#ui-lang").setAttribute("aria-label", t("uiLang.label"));
}

function changeUiLang(id) {
  const before = uiLang();
  const now = setUiLang(id);
  try { localStorage.setItem(KEYS.uiLang, now); } catch {}
  save(KEYS.uiLang, now);

  // The copy language follows along, unless the user picked a different one.
  // (Only a choice made in this session counts: a language restored from the
  // last brief follows the new interface language too.)
  const copyLang = $("#language");
  if (!state.copyLangPicked || copyLang.value === COPY_LANG_FOR_UI[before]) copyLang.value = COPY_LANG_FOR_UI[now];

  renderUi();
}

// Re-render everything that carries interface text.
function renderUi() {
  applyStaticText();
  $("#ui-lang").value = uiLang();
  applyTheme($("#theme").dataset.theme || "auto");
  $("#conn").title = t(state.anna ? "conn.on" : "conn.preview");
  for (const chip of document.querySelectorAll("#platforms .chip")) {
    chip.querySelector(".pname").textContent = pName(PLATFORMS.find((p) => p.id === chip.dataset.id));
  }
  renderBrands();
  renderProducts();
  renderGoHint();
  renderStatus();
  renderPhotoStatus();
  renderStrength();
  renderResults();
  renderHistory();
}

/* ------------------------------------------------------------- prompting */

function brandBlock(b) {
  const emoji = { none: "Do not use emoji.", few: "Use at most 1–2 fitting emoji.", many: "Emoji are welcome where they add energy." }[b.emoji] || "";
  return [
    `Brand: ${b.name}`,
    b.voice && `Voice: ${b.voice}`,
    b.audience && `Audience: ${b.audience}`,
    b.avoid && `Never use these words or phrases: ${b.avoid}`,
    emoji,
  ].filter(Boolean).join("\n");
}

/* The selling points. `facts` lives in the #details field. */
const POINTS = ["facts", "persona", "pain", "unique", "proof", "objection"];
const pointField = (k) => (k === "facts" ? "details" : k);

// Phrases that make copy sound like every other shop. Checked in code, and
// named in the prompt so the model avoids them in the first place.
const CLICHES = [
  "elevate", "game-changer", "game changer", "look no further", "whether you're", "introducing", "must-have",
  "unleash", "level up", "to the next level", "say goodbye to", "say hello to", "ultimate", "revolutionary",
  "seamless", "effortless", "in today's", "you deserve", "treat yourself", "the perfect gift", "dive into",
  "discover the", "experience the", "made with love", "crafted with love", "don't miss out", "high-quality",
  "premium quality", "best-in-class", "transform your", "next level", "redefine", "indulge in",
  "auf das nächste level", "ein muss", "gönn dir", "ultimativ", "revolutionär", "perfekt für jeden",
  "entdecke die", "mit liebe gemacht", "hochwertig", "verpasse nicht",
];

const SYSTEM = `You are a direct-response copywriter for small makers and online sellers. You write like a real person who knows the product well, not like an ad.
Rules:
- Build every text on the seller's selling points: who buys it, their problem, what is different, the proof. Reuse the seller's own concrete words and details.
- Open with something specific: a detail, a moment, a problem. Never open with a generic line, a slogan or a question about the reader's life.
- No hype words without a fact behind them. Never use: ${CLICHES.slice(0, 33).join(", ")}.
- Never invent facts: no numbers, ratings, reviews, awards, materials, origins, guarantees, prices or discounts that are not in the brief.
- Vary sentence length. At most one question and at most one exclamation mark per text.
- Always write in the output language the task names, even when the brief, the brand notes or the photo are in another language. Translate the seller's details instead of copying them in their language.
Respond with JSON only, no markdown fences.`;

// Put at the top and the bottom of every prompt that produces copy, so the
// output language cannot get lost in a long brief written in another language.
const langRule = (lang) => `OUTPUT LANGUAGE: ${lang}. Write every text value (names, copy, hashtags) in ${lang} only, even if the brief below is written in another language; translate the seller's details into ${lang}. Brand and product names may stay as they are.`;

function briefBlock(b) {
  const v = (x) => x || "(not given)";
  return `Product: ${b.product}
Product facts: ${v(b.details)}
Buyer, and when they buy: ${v(b.persona)}
Problem or frustration it fixes: ${v(b.pain)}
What is different about it: ${v(b.unique)}
Proof (real, may be used): ${v(b.proof)}
Main doubt, and the seller's answer: ${v(b.objection)}
Call to action: ${b.cta || "(choose a natural one for the platform, without inventing offers)"}`;
}

// The seller's best past posts for this product (from the Product manager).
// They teach voice and framing; facts in them are not facts of the brief.
const MAX_REFS = 5;
function splitRefs(text) {
  return String(text || "")
    .split(/\n\s*-{3,}\s*\n/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, MAX_REFS);
}
function refsBlock(b) {
  const refs = splitRefs(b.refs);
  if (!refs.length) return "";
  return `\nThe seller's own past posts that performed well (style reference only). Match their voice, rhythm, sentence length and framing. Never copy their sentences, and never take facts, numbers or offers from them that are not in the brief:\n${refs.map((r, i) => `<<<post ${i + 1}>>>\n${r.slice(0, 1200)}`).join("\n")}\n<<<end>>>\n`;
}

function strategyPrompt(b, brand, feedback) {
  return `${langRule(b.language)}

Find the ${b.count} strongest, clearly different angles for selling this product.

${brandBlock(brand)}

${briefBlock(b)}

An angle is one reason to buy, aimed at one buyer in one situation. Base every angle on the selling points above and invent nothing. Make the angles really different, for example: the problem it fixes, the craft behind it, the moment it is used, the person it is a gift for, the doubt it answers.
For each angle give: name (2 to 4 words), buyer (who, in a short phrase), promise (what they get, one sentence), hook (a specific opening idea, not a slogan), points (the selling points it rests on, from: ${POINTS.join(", ")}).
Write name, buyer, promise and hook in ${b.language}.${feedback ? `\n\n${feedback}` : ""}

Return exactly: {"angles":[{"id":"a1","name":"...","buyer":"...","promise":"...","hook":"...","points":["pain","unique"]}]}`;
}

function buildPrompt(brief, platform, brand, angles, feedback) {
  return `${langRule(brief.language)}

${brandBlock(brand)}

${briefBlock(brief)}
${refsBlock(brief)}
Platform: ${platform.name}
Format: ${platform.guide}
Hard limit: ${platform.limit} characters per text.
Hashtags per variant: ${platform.hashtags === 0 ? "none (empty array)" : `${Math.max(2, platform.hashtags - 3)}–${platform.hashtags}`}, specific to this product and buyer, not generic.
Language: write every text and every hashtag in ${brief.language}.

Write exactly ${angles.length} variants, one per angle, in this order:
${angles.map((a) => `- ${a.id}: ${a.name}. For ${a.buyer}. Promise: ${a.promise}. Hook idea: ${a.hook}`).join("\n")}

For each variant also list "uses": the selling points the text really uses, each with its field (${POINTS.join(", ")}) and the exact short phrase from YOUR text that carries it.${feedback ? `\n\nYour previous draft had problems. Fix them:\n${feedback}` : ""}

Return exactly: {"variants":[{"angle":"a1","text":"...","hashtags":["word"],"uses":[{"field":"pain","phrase":"..."}]}]}
Remember: ${brief.language} only.`;
}

function translateAnglesPrompt(angles, lang) {
  return `${langRule(lang)}

Translate the values of these selling angles into ${lang}. Keep the "id" and "points" values as they are.

${JSON.stringify({ angles })}

Return exactly: {"angles":[{"id":"a1","name":"...","buyer":"...","promise":"...","hook":"...","points":["pain"]}]}`;
}

// Last resort when a draft is still in the wrong language: translate it.
function translatePrompt(variants, lang) {
  return `${langRule(lang)}

Translate these social media texts into ${lang}. Keep the meaning, the tone, the line breaks, the emoji and roughly the same length. Translate the hashtags too (one word or compound each, no # sign). Keep the "angle" values and keep "uses" phrases matching your translated text.

${JSON.stringify({ variants: variants.map((v) => ({ angle: v.angle, text: v.text, hashtags: v.hashtags, uses: v.uses || [] })) })}

Return exactly: {"variants":[{"angle":"a1","text":"...","hashtags":["word"],"uses":[{"field":"pain","phrase":"..."}]}]}`;
}

function interviewPrompt(b) {
  return `A small seller wants copy for this product. Help them find the selling points that make it worth buying.

${briefBlock(b)}

Ask 3 or 4 short, specific questions about THIS product that the seller can answer from their own knowledge. Each question aims at one field: persona (who buys it and when), pain (the problem or frustration it fixes), unique (what is different: material, craft, process, origin), proof (reviews, numbers or guarantees they really have), objection (the main doubt and their answer). Skip fields the brief already answers well. Give each question a short example answer that shows the kind of detail you want; it is only an example, never a fact about their product.
Write in ${COPY_LANG_FOR_UI[uiLang()]}.

Return exactly: {"questions":[{"field":"pain","question":"...","example":"..."}]}`;
}

/* ------------------------------------------------------- quality checks */

const norm = (s) => String(s).toLowerCase().replace(/\s+/g, " ").trim();

function clichesIn(text) {
  const t0 = norm(text);
  return CLICHES.filter((c) => {
    if (/^[a-z]+$/.test(c)) return new RegExp(`\\b${c}\\b`, "i").test(t0);
    return t0.includes(c);
  });
}

const numTokens = (s) => (String(s).match(/\d+(?:[.,]\d+)*/g) || []);
const digitsOnly = (n) => n.replace(/[.,]/g, "");

// Numbers in the copy that the seller never gave (prices, ratings, counts…).
function inventedNumbers(text, brief) {
  const source = [brief.product, brief.details, brief.persona, brief.pain, brief.unique, brief.proof, brief.objection, brief.cta].join(" ");
  const allowed = new Set(numTokens(source).flatMap((n) => [n.replace(",", "."), digitsOnly(n)]));
  return [...new Set(numTokens(text))].filter((n) => n !== "1" && !allowed.has(n.replace(",", ".")) && !allowed.has(digitsOnly(n)));
}

const filledPoints = (b) => POINTS.filter((k) => (b[pointField(k)] || "").trim());

// Keep only the "uses" the text really contains, for fields the seller filled.
function verifiedUses(v, brief) {
  const filled = new Set(filledPoints(brief));
  const text = norm(v.text);
  const fields = [];
  for (const u of v.uses || []) {
    const phrase = norm(u?.phrase || "");
    if (phrase.length >= 3 && POINTS.includes(u.field) && filled.has(u.field) && text.includes(phrase) && !fields.includes(u.field)) fields.push(u.field);
  }
  return fields;
}

/* Is a text written in the language the user picked? Checked in code, since
   models tend to answer in the language of the brief instead. Two signals:
   the script (Latin, Han, Cyrillic…) and, between Latin languages, common
   function words. Short texts and mixed product names are tolerated. */
const SCRIPT_OF = {
  "中文": /\p{Script=Han}/u,
  "日本語": /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u,
  "한국어": /\p{Script=Hangul}/u,
  "Русский": /\p{Script=Cyrillic}/u,
  "हिन्दी": /\p{Script=Devanagari}/u,
};
const LATIN = /\p{Script=Latin}/u;
const STOPWORDS = {
  English: "the and with for you your this that it is are to of in on from what when who not but just its our",
  Deutsch: "der die das und mit für du dein deine ist sind nicht ein eine einen auch auf von zu wenn wer dem den sich noch",
  "Español": "el la los las y con para tu es son no un una que de en por del se lo",
  "Français": "le la les et avec pour tu ton ta vous est sont pas un une que de du en des ce qui",
  Italiano: "il lo la gli le e con per tu tuo è sono non un una che di in del della",
  "Português": "o os as e com para você seu sua é são não um uma que de em do da",
  Nederlands: "de het een en met voor je jouw is zijn niet dat van op ook wat",
  Polski: "i w z na do nie to jest są się że dla jak ten ta",
  "Türkçe": "ve bir bu ile için de da çok ne gibi daha olan",
};
const STOPSETS = Object.fromEntries(Object.entries(STOPWORDS).map(([k, v]) => [k, new Set(v.split(" "))]));

function wrongLanguage(text, lang, strict = false) {
  const letters = [...String(text || "").replace(/#\S+/g, " ")].filter((c) => /\p{L}/u.test(c));
  if (letters.length < 12) return false;
  const script = SCRIPT_OF[lang];
  if (script) {
    // CJK counts one letter per word, so a few Latin product names weigh a lot: be lenient.
    const share = letters.filter((c) => script.test(c)).length / letters.length;
    return share < (lang === "Русский" || lang === "हिन्दी" ? 0.5 : 0.3);
  }
  // A Latin-script language: almost no letters from other scripts…
  const foreign = letters.filter((c) => !LATIN.test(c)).length / letters.length;
  if (foreign > (strict ? 0.1 : 0.2)) return true;
  // …and not clearly another Latin language.
  const own = STOPSETS[lang];
  if (!own) return false;
  const words = String(text).toLowerCase().replace(/#\S+/g, " ").match(/\p{L}+/gu) || [];
  if (words.length < 10) return false;
  const hits = Object.fromEntries(Object.entries(STOPSETS).map(([k, set]) => [k, words.filter((w) => set.has(w)).length]));
  const [topLang, top] = Object.entries(hits).sort((a, b) => b[1] - a[1])[0];
  return topLang !== lang && top >= 4 && top >= 2 * (hits[lang] + 1);
}

function checkVariant(v, brief) {
  const cliches = clichesIn(v.text);
  const invented = inventedNumbers(v.text, brief);
  const uses = verifiedUses(v, brief);
  const weak = filledPoints(brief).length >= 2 && uses.length < 2;
  const wrongLang = wrongLanguage(`${v.text} ${(v.hashtags || []).join(" ")}`, brief.language);
  return { cliches, invented, uses, weak, wrongLang, score: cliches.length * 2 + invented.length * 3 + (weak ? 2 : 0) + (wrongLang ? 20 : 0) };
}

function feedbackFor(variants, checks, lang) {
  return variants.map((v, i) => {
    const c = checks[i];
    const parts = [];
    if (c.wrongLang) parts.push(`it is not written in ${lang}: write the whole text and the hashtags in ${lang}`);
    if (c.cliches.length) parts.push(`remove the clichés ${c.cliches.map((x) => `"${x}"`).join(", ")} and say something concrete instead`);
    if (c.invented.length) parts.push(`remove these numbers, they are not in the brief: ${c.invented.join(", ")}`);
    if (c.weak) parts.push("build it on at least two of the seller's selling points, using their concrete details");
    return parts.length ? `- ${v.angle || `variant ${i + 1}`}: ${parts.join("; ")}.` : "";
  }).filter(Boolean).join("\n");
}

const sumScore = (checks) => checks.reduce((s, c) => s + c.score, 0);

// Find the JSON object in a model answer. Answers may carry reasoning
// (<think>…</think>), markdown fences or a sentence before or after the
// object, so every balanced {...} is tried; the one with an expected key
// wins. Throws SyntaxError only when there is an object that never parses.
function extractJson(raw, keys = []) {
  const text = String(typeof raw === "string" ? raw : "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```(?:json)?/gi, "");
  const found = [];
  let broken = false;
  for (let start = text.indexOf("{"); start !== -1 && found.length < 6; start = text.indexOf("{", start + 1)) {
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) { end = i; break; }
    }
    if (end === -1) { broken = true; continue; }
    try {
      const obj = JSON.parse(text.slice(start, end + 1));
      if (obj && typeof obj === "object") {
        if (!keys.length || keys.some((k) => k in obj)) return obj;
        found.push(obj);
      }
      start = end; // skip the inner objects of a parsed one
    } catch {
      broken = true;
    }
  }
  if (found.length) return found[0];
  if (broken) throw new SyntaxError("cut off");
  return null;
}

const firstArray = (data, keys) => {
  if (Array.isArray(data)) return data;
  for (const k of keys) if (Array.isArray(data?.[k])) return data[k];
  return [];
};
const firstString = (o, keys) => {
  for (const k of keys) if (typeof o?.[k] === "string" && o[k].trim()) return o[k].trim();
  return "";
};

function parseVariants(raw) {
  const data = extractJson(raw, ["variants", "copies", "posts", "texts"]);
  if (!data) throw new Error(t("err.noCopy"));
  const list = firstArray(data, ["variants", "copies", "posts", "texts", "items", "results"]);
  const clean = list
    .map((v) => (typeof v === "string" ? { text: v } : v || {}))
    .map((v) => ({
      angle: typeof v.angle === "string" ? v.angle : typeof v.angle_id === "string" ? v.angle_id : undefined,
      text: firstString(v, ["text", "copy", "caption", "content", "body", "post"]),
      hashtags: (Array.isArray(v.hashtags) ? v.hashtags : [])
        .map((h) => String(h).replace(/^#+/, "").replace(/\s+/g, "").trim())
        .filter(Boolean),
      uses: Array.isArray(v.uses) ? v.uses.filter((u) => u && typeof u === "object") : [],
    }))
    .filter((v) => v.text);
  if (!clean.length) throw new Error(t("err.empty"));
  return clean;
}

function parseAngles(raw, count) {
  const data = extractJson(raw, ["angles"]);
  const list = firstArray(data, ["angles", "items", "options"])
    .filter((a) => a && typeof a === "object")
    .map((a, i) => ({
      id: `a${i + 1}`,
      name: firstString(a, ["name", "title", "angle", "label"]),
      buyer: firstString(a, ["buyer", "audience", "persona", "who"]),
      promise: firstString(a, ["promise", "benefit", "message", "idea", "description"]),
      hook: firstString(a, ["hook", "opening", "opener", "headline"]),
      points: (Array.isArray(a.points) ? a.points : []).filter((p) => POINTS.includes(p)),
    }))
    .filter((a) => a.name && a.promise)
    .slice(0, count);
  if (!list.length) throw new Error(t("err.empty"));
  return list;
}

function parseQuestions(raw) {
  const data = extractJson(raw, ["questions"]);
  const asks = ["persona", "pain", "unique", "proof", "objection"];
  return (Array.isArray(data?.questions) ? data.questions : [])
    .map((q) => ({ field: asks.includes(q.field) ? q.field : "unique", question: String(q.question || "").trim(), example: String(q.example || "").trim() }))
    .filter((q) => q.question)
    .slice(0, 4);
}

function completionText(res) {
  if (!res) return "";
  if (typeof res === "string") return res;
  const c = res.content ?? res.message?.content ?? res.choices?.[0]?.message?.content ?? res.text;
  if (!c) return "";
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.filter((b) => b && (b.type === "text" || b.type === "output_text" || typeof b.text === "string")).map((b) => b.text || "").join("");
  return typeof c.text === "string" ? c.text : "";
}

/* Every model call goes through here. Reasoning models count their thinking
   against maxTokens (on Qwen/DashScope it is included), so a small budget can
   come back as an empty answer with stopReason "maxTokens". So: ask for
   thinking off, give every call room, and when an answer is empty or cut off
   retry once with a much larger budget. Hosts that do not know the
   `thinking` field get the request again without it. */
const MIN_TOKENS = 2000;
const RETRY_TOKENS = 6000;
async function complete(req) {
  const call = async (r) => {
    try {
      return await state.anna.llm.complete(r);
    } catch (e) {
      if ("thinking" in r && /thinking|unknown|invalid|schema|validation|unexpected/i.test(`${e?.code} ${e?.message}`)) {
        const { thinking, ...rest } = r;
        return await state.anna.llm.complete(rest);
      }
      throw e;
    }
  };
  const first = { ...req, thinking: false, maxTokens: Math.max(req.maxTokens || 0, MIN_TOKENS) };
  const res = await call(first);
  const text = completionText(res);
  if (text.trim() && res?.stopReason !== "maxTokens") return text;
  console.info("[caption-studio] empty or cut-off answer, retrying with a larger budget:", res?.stopReason, res?.usage);
  try {
    const again = completionText(await call({ ...first, maxTokens: Math.max(RETRY_TOKENS, first.maxTokens * 2) }));
    if (again.trim()) return again;
  } catch (e) {
    if (!text.trim()) throw e;
  }
  return text;
}

async function ask(userPrompt, maxTokens = 2500, temperature = 0.8) {
  if (!state.anna) return demoAnswer(userPrompt);
  return complete({
    systemPrompt: SYSTEM,
    messages: [{ role: "user", content: { type: "text", text: userPrompt } }],
    maxTokens,
    temperature,
  });
}

/* Canned output so the UI can be previewed in a normal browser. */
function demoAnswer(prompt) {
  const field = (label) => ((prompt.match(new RegExp(`\\n?${label}: (.*)`)) || [])[1] || "").replace("(not given)", "").trim();
  const product = field("Product") || "your product";
  const pain = field("Problem or frustration it fixes");
  const unique = field("What is different about it");
  let out;
  if (/strongest, clearly different angles/.test(prompt)) {
    out = { angles: [
      { name: "The problem, solved", buyer: field("Buyer, and when they buy") || "people who need it", promise: pain ? `No more: ${pain}.` : `${product} does one job well.`, hook: pain || product, points: ["pain"] },
      { name: "How it's made", buyer: "people who care how things are made", promise: unique || `What sets ${product} apart.`, hook: unique || product, points: ["unique"] },
      { name: "The everyday moment", buyer: "everyday users", promise: `${product}, in the moment you use it.`, hook: product, points: ["persona"] },
    ] };
  } else if (/Ask 3 or 4 short, specific questions/.test(prompt)) {
    out = { questions: [
      { field: "pain", question: `What annoys people about other ${product}s?`, example: "they break after a few months" },
      { field: "unique", question: `How is your ${product} made, and by whom?`, example: "by hand, in small batches" },
      { field: "proof", question: "What proof do you have that buyers like it?", example: "number of reviews, repeat buyers" },
    ] };
  } else {
    const ids = [...prompt.matchAll(/\n- (a\d): /g)].map((m) => m[1]);
    const n = /\nRewrite this /.test(prompt) ? 1 : Math.max(1, ids.length);
    const lines = [pain && `${pain}? Not with this one.`, unique && `${unique}.`, `${product}.`].filter(Boolean);
    out = { variants: Array.from({ length: n }, (_, i) => ({
      angle: ids[i], text: `${lines[i % lines.length]}\n\n${lines.join(" ")}`,
      hashtags: ["handmade", "shopsmall"],
      uses: [pain && { field: "pain", phrase: pain }, unique && { field: "unique", phrase: unique }].filter(Boolean),
    })) };
  }
  return new Promise((r) => setTimeout(() => r(JSON.stringify(out)), 600));
}

/* ----------------------------------------------------------- photo input */

const PHOTO_MAX_SIDE = 1280;

class PhotoError extends Error {
  constructor(code) { super(code); this.code = code; }
}

const PHOTO_SYSTEM = `You identify products in photos for small online sellers.
Describe only what is clearly visible. Respond with JSON only, no markdown fences.`;

function photoPrompt(language) {
  return `Look at the product in this photo and fill in a product brief.
Return exactly: {"product":"...","details":"..."}
- product: a short, plain product name, at most 8 words.
- details: comma-separated facts a buyer would care about that you can SEE: type, colours, shape, pattern, finish, style, how it is used or shown, and any text printed on the product.
- Never guess size, weight, capacity, price, brand, origin or materials that are not obvious from the photo.
- If no product is visible, return {"product":"","details":""}.
Write both values in ${language} only, also when text on the product is in another language (quote printed text as it is).`;
}

// Read a file into a resized JPEG (keeps uploads small and decodes HEIC-free
// formats the browser understands). data: URLs only, as the app's CSP allows.
function readImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new PhotoError("FORMAT"));
    const reader = new FileReader();
    reader.onerror = () => reject(new PhotoError("FORMAT"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new PhotoError("FORMAT"));
      img.onload = () => {
        const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff"; // transparent PNGs would turn black as JPEG
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
        resolve({ dataUrl, b64: dataUrl.split(",", 2)[1] });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function askVision(prompt, b64) {
  if (!state.anna) {
    await new Promise((r) => setTimeout(r, 700));
    return JSON.stringify({ product: "Handmade ceramic mug", details: "matte sand-coloured glaze, rounded shape, wide handle, photographed on a wooden table" });
  }
  return complete({
    systemPrompt: PHOTO_SYSTEM,
    messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image", data: b64, mimeType: "image/jpeg" }] }],
    maxTokens: 1200,
    temperature: 0.2,
  });
}

function setPhotoStatus(key, vars = {}, isError = false) {
  state.photo.status = key ? { key, vars, isError } : null;
  renderPhotoStatus();
}

function renderPhotoStatus() {
  const s = state.photo.status;
  const el = $("#photo-status");
  el.textContent = s ? t(s.key, s.vars) : "";
  el.classList.toggle("error", !!s?.isError);
}

function resetPhoto() {
  state.photo.undo = null;
  setPhotoStatus(null);
  $("#photo-preview").hidden = true;
  $("#photo-drop").hidden = false;
  $("#photo-img").removeAttribute("src");
  $("#photo-undo").hidden = true;
  $("#photo-input").value = "";
}

async function handlePhoto(file) {
  if (state.photo.busy || !file) return;
  let img;
  try {
    img = await readImageFile(file);
  } catch {
    setStatus("photo.errFormat", {}, true);
    return;
  }

  state.photo.busy = true;
  $("#photo").classList.add("busy");
  $("#photo-img").src = img.dataUrl;
  $("#photo-drop").hidden = true;
  $("#photo-preview").hidden = false;
  $("#photo-undo").hidden = true;
  setPhotoStatus("photo.reading");

  try {
    const data = extractJson(await askVision(photoPrompt($("#language").value), img.b64));
    const product = String(data?.product || "").trim().slice(0, 120);
    const details = String(data?.details || "").trim().slice(0, 1500);
    if (!product) throw new PhotoError("EMPTY");

    state.photo.undo = { product: $("#product").value, details: $("#details").value };
    $("#product").value = product;
    $("#details").value = details;
    $("#photo-undo").hidden = false;
    renderStrength();
    setPhotoStatus("photo.done");
  } catch (err) {
    const where = `${err?.code || ""} ${err?.name || ""} ${err?.message || ""}`;
    if (err?.code === "EMPTY") setPhotoStatus("photo.errEmpty", {}, true);
    else if (/VISION/i.test(where)) setPhotoStatus("photo.errVision", {}, true);
    else setPhotoStatus("photo.err", { reason: friendlyError(err) }, true);
  } finally {
    state.photo.busy = false;
    $("#photo").classList.remove("busy");
  }
}

function undoPhoto() {
  const u = state.photo.undo;
  if (!u) return;
  $("#product").value = u.product;
  $("#details").value = u.details;
  state.photo.undo = null;
  $("#photo-undo").hidden = true;
  renderStrength();
  setPhotoStatus("photo.undone");
}

function wirePhoto() {
  const zone = $("#photo");
  $("#photo-drop").addEventListener("click", () => $("#photo-input").click());
  $("#photo-input").addEventListener("change", (e) => {
    handlePhoto(e.target.files?.[0]);
    e.target.value = ""; // so the same file can be picked again
  });
  $("#photo-remove").addEventListener("click", resetPhoto);
  $("#photo-undo").addEventListener("click", undoPhoto);

  zone.addEventListener("dragover", (e) => {
    if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
    e.preventDefault();
    zone.classList.add("drag");
  });
  zone.addEventListener("dragleave", (e) => {
    if (!zone.contains(e.relatedTarget)) zone.classList.remove("drag");
  });
  zone.addEventListener("drop", (e) => {
    e.preventDefault();
    zone.classList.remove("drag");
    handlePhoto(e.dataTransfer?.files?.[0]);
  });

  // Pasting an image anywhere outside the brand dialog uses it as the photo.
  document.addEventListener("paste", (e) => {
    if ($("#brand-dialog").open) return;
    const file = [...(e.clipboardData?.files || [])].find((f) => /^image\//.test(f.type));
    if (!file) return;
    e.preventDefault();
    handlePhoto(file);
  });
}

/* ---------------------------------------------------------------- brands */

function activeBrand() {
  return state.brands.find((b) => b.id === state.activeBrandId) || state.brands[0] || DEFAULT_BRAND;
}

// The untouched default brand shows its name in the interface language.
const brandLabel = (b) => (b.id === DEFAULT_BRAND.id && b.name === DEFAULT_BRAND.name ? t("brand.default") : b.name);

function renderBrands() {
  const sel = $("#brand");
  sel.innerHTML = "";
  for (const b of state.brands) sel.add(new Option(brandLabel(b), b.id, false, b.id === state.activeBrandId));
  sel.add(new Option(t("brand.new"), "__new"));
}

function openBrandDialog(brand) {
  const isNew = !brand;
  const b = brand || { ...DEFAULT_BRAND, id: "", name: "" };
  $("#b-name").value = brand ? brandLabel(b) : "";
  $("#b-voice").value = b.voice;
  $("#b-audience").value = b.audience;
  $("#b-avoid").value = b.avoid;
  $("#b-emoji").value = b.emoji;
  $("#brand-dialog").dataset.editing = isNew ? "" : b.id;
  $("#b-delete").hidden = isNew || state.brands.length < 2;
  $("#b-new").hidden = isNew;
  $("#brand-dialog").showModal();
  $("#b-name").focus();
}

function readBrandForm(id) {
  return {
    id,
    name: $("#b-name").value.trim() || t("brand.default"),
    voice: $("#b-voice").value.trim(),
    audience: $("#b-audience").value.trim(),
    avoid: $("#b-avoid").value.trim(),
    emoji: $("#b-emoji").value,
  };
}

async function commitBrand(asNew) {
  const editing = $("#brand-dialog").dataset.editing;
  if (!asNew && editing) {
    const b = readBrandForm(editing);
    state.brands = state.brands.map((x) => (x.id === editing ? b : x));
    state.activeBrandId = editing;
  } else {
    const b = readBrandForm("b" + Date.now().toString(36));
    state.brands.push(b);
    state.activeBrandId = b.id;
  }
  await save(KEYS.brands, state.brands);
  await save(KEYS.activeBrand, state.activeBrandId);
  renderBrands();
  $("#brand-dialog").close();
  toast(t("toast.brandSaved"));
}

/* ------------------------------------------------------------------ form */

function renderForm() {
  const ui = $("#ui-lang");
  for (const l of UI_LANGS) ui.add(new Option(l.label, l.id));

  const box = $("#platforms");
  for (const p of PLATFORMS) {
    const l = document.createElement("label");
    l.className = "chip";
    l.dataset.id = p.id;
    l.style.setProperty("--c", p.color);
    l.innerHTML = `<input type="checkbox" value="${p.id}"><span class="dot"></span><span class="pname"></span>`;
    l.querySelector(".pname").textContent = pName(p);
    box.append(l);
  }

  const lang = $("#language");
  for (const l of LANGUAGES) lang.add(new Option(l, l));
  const guess = { es: "Español", fr: "Français", it: "Italiano", pt: "Português", nl: "Nederlands", pl: "Polski", tr: "Türkçe", ja: "日本語", ko: "한국어" }[(navigator.language || "en").slice(0, 2)];
  lang.value = guess || COPY_LANG_FOR_UI[uiLang()] || "English";
}

function readBrief() {
  return {
    product: $("#product").value.trim(),
    details: $("#details").value.trim(),
    persona: $("#persona").value.trim(),
    pain: $("#pain").value.trim(),
    unique: $("#unique").value.trim(),
    proof: $("#proof").value.trim(),
    objection: $("#objection").value.trim(),
    cta: $("#cta").value.trim(),
    language: $("#language").value,
    languagePicked: !!state.copyLangPicked,
    count: Math.min(4, Number($("#count").value) || 3),
    refs: (() => { const prod = currentProduct(); return prod && sameName(prod.product, $("#product").value.trim()) ? prod.refs || "" : ""; })(),
    platforms: [...document.querySelectorAll("#platforms input:checked")].map((i) => i.value),
  };
}

function applyBrief(b) {
  if (!b) return;
  for (const id of ["product", "details", "persona", "pain", "unique", "proof", "objection", "cta"]) $(`#${id}`).value = b[id] || "";
  // Restore the copy language only if the user chose it; otherwise it follows the interface.
  if (b.languagePicked && b.language && LANGUAGES.includes(b.language)) {
    $("#language").value = b.language;
    state.copyLangPicked = true;
  } else $("#language").value = COPY_LANG_FOR_UI[uiLang()] || $("#language").value;
  if (b.count) $("#count").value = String(Math.min(4, b.count));
  for (const i of document.querySelectorAll("#platforms input")) i.checked = (b.platforms || []).includes(i.value);
  renderStrength();
}

/* How much the brief gives the model to work with, and what to add next. */
const STRENGTH_ORDER = ["pain", "unique", "persona", "proof", "facts"];

function renderStrength() {
  const b = readBrief();
  const filled = STRENGTH_ORDER.filter((k) => (b[pointField(k)] || "").length >= 8);
  const level = filled.length >= 4 ? 2 : filled.length >= 2 ? 1 : 0;
  const next = STRENGTH_ORDER.find((k) => !filled.includes(k));
  const box = $("#strength");
  box.dataset.level = String(level);
  box.querySelectorAll(".strength-bar span").forEach((s, i) => s.classList.toggle("on", i < filled.length));
  $("#strength-label").textContent = t(`strength.${level}`);
  $("#strength-tip").textContent = next ? t(`tip.${next}`) : t("tip.done");
}

/* ------------------------------------------------- selling-point interview */

async function startInterview() {
  const b = readBrief();
  if (!b.product) {
    $("#interview-status").textContent = t("interview.need");
    $("#product").focus();
    return;
  }
  const btn = $("#interview-btn");
  btn.disabled = true;
  $("#interview-status").textContent = t("interview.loading");
  try {
    const questions = parseQuestions(await ask(interviewPrompt(b), 700, 0.6));
    if (!questions.length) throw new Error(t("err.empty"));
    const box = $("#interview-questions");
    box.innerHTML = "";
    questions.forEach((q, i) => {
      const f = document.createElement("div");
      f.className = "field";
      const label = document.createElement("label");
      label.htmlFor = `iq-${i}`;
      label.textContent = q.question;
      const input = document.createElement("input");
      input.id = `iq-${i}`;
      input.dataset.field = q.field;
      input.maxLength = 300;
      if (q.example) input.placeholder = t("interview.example", { text: q.example });
      f.append(label, input);
      box.append(f);
    });
    $("#interview-panel").hidden = false;
    $("#interview-status").textContent = "";
    $("#iq-0")?.focus();
  } catch (err) {
    $("#interview-status").textContent = t("interview.err", { reason: friendlyError(err) });
  } finally {
    btn.disabled = false;
  }
}

function closeInterview() {
  $("#interview-panel").hidden = true;
  $("#interview-questions").innerHTML = "";
  $("#interview-status").textContent = "";
}

function addInterviewAnswers() {
  let added = 0;
  for (const input of document.querySelectorAll("#interview-questions input")) {
    const answer = input.value.trim();
    if (!answer) continue;
    const target = $(`#${input.dataset.field}`);
    target.value = target.value.trim() ? `${target.value.trim()}; ${answer}` : answer;
    added++;
  }
  $("#interview-panel").hidden = true;
  $("#interview-questions").innerHTML = "";
  $("#interview-status").textContent = added ? t("interview.added") : "";
  renderStrength();
}

function setStatus(key, vars = {}, isError = false) {
  state.status = key ? { key, vars, isError } : null;
  renderStatus();
}

function renderStatus() {
  const s = state.status;
  const el = $("#status");
  el.textContent = s ? t(s.key, s.vars) : "";
  el.classList.toggle("error", !!s?.isError);
}

/* -------------------------------------------------------------- generate */

// Write one platform: draft, check, and redraft once if the check finds
// clichés, invented numbers or copy that ignores the selling points.
async function writePlatform(brief, p, brand, angles) {
  const draft = async (feedback) => {
    let variants = parseVariants(await ask(buildPrompt(brief, p, brand, angles, feedback)));
    // Exactly one distinct variant per angle: drop duplicates and extras.
    const seen = new Set();
    variants = variants.filter((v) => { const k = norm(v.text); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, angles.length);
    variants.forEach((v, i) => { if (!angles.some((a) => a.id === v.angle) || variants.findIndex((x) => x.angle === v.angle) !== i) v.angle = angles[i]?.id; });
    return { variants, checks: variants.map((v) => checkVariant(v, brief)) };
  };
  let best = await draft();
  // Too few variants (the model merged angles): ask once more and keep the fuller answer.
  if (best.variants.length < angles.length) {
    try {
      const more = await draft(`Write exactly ${angles.length} clearly different variants, one per angle (${angles.map((a) => a.id).join(", ")}).`);
      if (more.variants.length > best.variants.length) best = more;
    } catch {
      // Keep what we have.
    }
  }
  if (sumScore(best.checks) > 0) {
    try {
      const retry = await draft(feedbackFor(best.variants, best.checks, brief.language));
      if (sumScore(retry.checks) < sumScore(best.checks)) best = retry;
    } catch {
      // Keep the first draft; its remaining issues are shown on the variants.
    }
  }
  // Still in the wrong language: translate those variants rather than show them.
  const wrong = best.variants.filter((_, i) => best.checks[i].wrongLang);
  if (wrong.length) {
    try {
      const fixed = parseVariants(await ask(translatePrompt(wrong, brief.language), 1400, 0.3));
      wrong.forEach((v, j) => {
        const f = fixed[j];
        const c = f && checkVariant(f, brief);
        if (c && !c.wrongLang) {
          const i = best.variants.indexOf(v);
          best.variants[i] = { ...f, angle: v.angle };
          best.checks[i] = c;
        }
      });
    } catch {
      // Fall through to the check below.
    }
    if (best.checks.some((c) => c.wrongLang)) throw new Error(t("err.wrongLang", { language: brief.language }));
  }
  return best.variants.map((v, i) => ({
    angle: v.angle,
    text: v.text,
    hashtags: v.hashtags,
    uses: best.checks[i].uses,
    invented: best.checks[i].invented,
  }));
}

async function generate(e) {
  e?.preventDefault?.();
  if (state.busy) return;
  const brief = readBrief();
  if (!brief.product) return setStatus("status.needProduct", {}, true);
  if (!brief.platforms.length) return setStatus("status.needPlatform", {}, true);
  // Outside Anna there is no AI: the free draft does the job.
  if (!state.anna && hasQuick(brief.language)) return quickDraft({ note: "status.aiFallback" });

  state.busy = true;
  setGoDisabled(true);
  const brand = activeBrand();
  const byPlatform = {};
  const errors = [];
  let done = 0;

  // Stage 1: the angles. Every platform's copy is then built on them.
  setStatus("status.strategy");
  let angles;
  try {
    angles = parseAngles(await ask(strategyPrompt(brief, brand), 900, 0.7), brief.count);
    const offLang = (list) => list.some((a) => wrongLanguage(`${a.name} ${a.buyer} ${a.promise} ${a.hook}`, brief.language, true));
    if (offLang(angles)) {
      const again = parseAngles(await ask(strategyPrompt(brief, brand, `Your previous answer was not in ${brief.language}. Write every name, buyer, promise and hook in ${brief.language}, and translate the seller's words instead of quoting them.`), 900, 0.5), brief.count);
      if (!offLang(again)) angles = again;
      else {
        // Still not right: translate the angles themselves.
        try {
          const tr = parseAngles(await ask(translateAnglesPrompt(again, brief.language), 900, 0.3), brief.count);
          if (!offLang(tr)) angles = tr.map((a, i) => ({ ...a, points: again[i]?.points || a.points }));
        } catch {
          // Keep the angles; the copy itself is checked and fixed below.
        }
      }
    }
  } catch (err) {
    // The angle step is a help, not a gate: without it the copy is written on
    // angles built from the brief itself, so the seller still gets copy.
    console.info("[caption-studio] angle step failed, using angles from the brief:", err?.code || err?.message);
    angles = briefAngles(brief);
  }

  // Stage 2: one variant per angle on each platform, checked in code and
  // redrafted once with specific feedback if it is generic, invents numbers
  // or ignores the seller's selling points.
  setStatus("status.progress", { done: 0, n: brief.platforms.length });
  const queue = [...brief.platforms];
  async function worker() {
    while (queue.length) {
      const id = queue.shift();
      const p = PLATFORMS.find((x) => x.id === id);
      try {
        byPlatform[id] = await writePlatform(brief, p, brand, angles);
      } catch (err) {
        errors.push(`${pName(p)}: ${friendlyError(err)}`);
      }
      done++;
      setStatus("status.progress", { done, n: brief.platforms.length });
    }
  }
  await Promise.all([worker(), worker()]);

  state.busy = false;
  setGoDisabled(false);

  const ids = brief.platforms.filter((id) => byPlatform[id]);
  // No AI copy (no credits, quota, no model): fall back to the free draft
  // instead of leaving the seller with nothing.
  if (!ids.length && hasQuick(brief.language)) return quickDraft({ note: "status.aiFallback" });
  if (!ids.length) {
    // Nothing came back: say so plainly, keep the brief, and name the next step.
    if (errors.length) setStatus("status.failed", { errors: [...new Set(errors.map((e) => e.replace(/^[^:]+: /, "")))].join(" ") }, true);
    else setStatus("status.nothing", {}, true);
    return;
  }
  // The product is kept as a profile, so it can be reused without retyping.
  const prod = await saveProduct({ quiet: true });
  state.results = { brief, brand: brand.name, angles, byPlatform, at: Date.now(), productId: prod?.id || null };
  state.tab = ids[0];
  renderResults();
  showResults();
  if (errors.length) setStatus("status.partial", { errors: errors.join(" · ") }, true);
  else setStatus("status.done");

  state.history.unshift(state.results);
  state.history = state.history.slice(0, 20);
  renderHistory();
  renderProducts();
  save(KEYS.history, state.history);
  save(KEYS.last, brief);
}

/* The free path: copy for every chosen platform from templates, on the
   device, in under a second and without any AI call. The seller can then
   edit it, check it, add hashtags and copy or download it, all for free. */
function setGoDisabled(on) {
  $("#go").disabled = on;
  $("#go-ai").disabled = on;
}

function quickDraft(opts = {}) {
  opts?.preventDefault?.();
  if (state.busy) return;
  const brief = readBrief();
  if (!brief.product) return setStatus("status.needProduct", {}, true);
  if (!brief.platforms.length) return setStatus("status.needPlatform", {}, true);
  if (!hasQuick(brief.language)) return setStatus("status.quickLang", { langs: QUICK_LANGS.join(", ") }, true);
  const prodTags = parseTags(currentProduct()?.hashtags);
  const angles = briefAngles(brief);
  const byPlatform = {};
  for (const id of brief.platforms) {
    const p = PLATFORMS.find((x) => x.id === id);
    byPlatform[id] = quickVariants(brief, p, angles, prodTags).map((v) => {
      const c = checkVariant({ ...v, uses: [] }, brief);
      return { angle: v.angle, text: v.text, hashtags: v.hashtags, uses: v.uses, invented: c.invented };
    });
  }
  saveProduct({ quiet: true }).then((prod) => {
    state.results = { brief, brand: activeBrand().name, angles, byPlatform, at: Date.now(), productId: prod?.id || null, source: "quick" };
    state.tab = brief.platforms[0];
    renderResults();
    showResults();
    setStatus(typeof opts.note === "string" ? opts.note : "status.quickDone");
    state.history.unshift(state.results);
    state.history = state.history.slice(0, 20);
    renderHistory();
    renderProducts();
    save(KEYS.history, state.history);
    save(KEYS.last, brief);
  });
}

function renderGoHint() {
  const ok = hasQuick($("#language").value);
  $("#go-hint").textContent = ok ? t("go.hintFree") : t("go.hintQuickLang", { langs: QUICK_LANGS.join(", ") });
}

function friendlyError(err) {
  // Host errors carry a code (QUOTA_EXCEEDED…); a plain Error's name is just "Error".
  const name = `${err?.code || ""} ${err?.name || ""}`;
  if (/QUOTA|RATE/i.test(name)) return t("err.quota");
  if (/PERMISSION|DENIED|ACL/i.test(name)) return t("err.permission");
  if (err instanceof SyntaxError) return t("err.cutoff");
  return err?.message || t("err.generic");
}

// Angles straight from the brief's strongest filled-in selling points.
function briefAngles(b) {
  const order = ["pain", "unique", "persona", "proof", "objection"].filter((k) => b[k]);
  while (order.length < b.count) order.push(["facts", "persona", "unique"].find((k) => !order.includes(k)) || "facts");
  const value = (k) => (k === "facts" ? b.details || b.product : b[k]) || b.product;
  return order.slice(0, b.count).map((k, i) => ({
    id: `a${i + 1}`,
    name: t(`angle.${k}`),
    buyer: b.persona || "",
    promise: value(k),
    hook: value(k),
    points: [k],
  }));
}

/* --------------------------------------------------------------- results */

// still: re-render without the "hang" entry animation (after chat edits and
// undo), so the cards do not swing in again and the page does not flicker.
function renderResults({ still = false } = {}) {
  const r = state.results;
  const tabs = $("#tabs");
  const box = $("#results");
  tabs.innerHTML = "";
  box.innerHTML = "";
  box.classList.toggle("still", still);
  if (!r) {
    // Nothing for this product yet: back to the empty state.
    $("#angles").hidden = true;
    for (const el of EMPTY.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
    box.append(EMPTY);
    renderChat();
    return;
  }
  renderAngles(r);

  const ids = r.brief.platforms.filter((id) => r.byPlatform[id]);
  tabs.setAttribute("role", "tablist");
  for (const id of ids) {
    const p = PLATFORMS.find((x) => x.id === id);
    const tb = document.createElement("button");
    tb.className = "tab";
    tb.type = "button";
    tb.setAttribute("role", "tab");
    tb.setAttribute("aria-selected", String(id === state.tab));
    tb.style.setProperty("--c", p.color);
    tb.textContent = `${pName(p)} (${r.byPlatform[id].length})`;
    tb.dataset.id = id;
    tb.onclick = () => { state.tab = id; renderResults(); };
    tabs.append(tb);
  }

  if (ids.length > 1) {
    const all = button(t("copyAll"), "mini copy-all", () => {
      copy(allText(r, ids), t("toast.copiedN", { n: ids.length }));
    });
    tabs.append(all);
  }
  tabs.append(button(t("download"), "mini download", () => downloadText(r, ids)));
  // A free draft can be rewritten by the AI in one go, if the seller wants.
  if (r.source === "quick") tabs.append(aiButton(t("rewriteAllAi"), "mini rewrite-all", () => { applyBrief(r.brief); generate(); }));

  if (!r.byPlatform[state.tab]) state.tab = ids[0];
  const p = PLATFORMS.find((x) => x.id === state.tab);
  r.byPlatform[state.tab].forEach((v, i) => {
    const tag = renderTag(p, v, i);
    // Texts changed by the latest chat request keep a quiet "Edited" mark.
    if (still && (state.edited || []).includes(`${p.id}:${i}`)) {
      tag.classList.add("edited");
      const badge = document.createElement("span");
      badge.className = "edited-badge";
      badge.textContent = t("chat.edited");
      tag.append(badge);
    }
    box.append(tag);
  });
  // Write your own text for this platform and get the same checks.
  const own = button(`+ ${t("own.add")}`, "ghost own-add", () => {
    r.byPlatform[state.tab].push({ angle: null, text: "", hashtags: [], uses: [], invented: [] });
    renderResults({ still: true });
    const els = document.querySelectorAll("#results .tag .tag-text");
    els[els.length - 1]?.focus();
  });
  box.append(own);
  renderChat();
}

function downloadText(r, ids) {
  const blob = new Blob([allText(r, ids)], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${String(r.brief.product).replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "copy"}.txt`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(t("toast.downloaded"));
}

let EMPTY = null; // the empty-state element, kept to show again
const angleOf = (r, v) => (r.angles || []).find((a) => a.id === v.angle);

function renderAngles(r) {
  const box = $("#angle-list");
  box.innerHTML = "";
  $("#angles").hidden = !(r.angles && r.angles.length);
  for (const a of r.angles || []) {
    const card = document.createElement("article");
    card.className = "angle";
    const name = document.createElement("h3");
    name.textContent = a.name;
    const who = document.createElement("p");
    who.className = "angle-who";
    who.textContent = t("angle.for", { who: a.buyer });
    who.hidden = !a.buyer;
    const promise = document.createElement("p");
    promise.className = "angle-promise";
    promise.textContent = a.promise;
    card.append(name, who, promise);
    box.append(card);
  }
}

// An action that calls the AI carries a small "AI" badge.
function aiButton(label, cls, fn) {
  const b = button("", `${cls} ai`, fn);
  const badge = document.createElement("span");
  badge.className = "ai-badge";
  badge.textContent = "AI";
  b.append(badge, document.createTextNode(` ${label}`));
  return b;
}

let saveSoonTimer;
function saveHistorySoon() {
  clearTimeout(saveSoonTimer);
  saveSoonTimer = setTimeout(() => save(KEYS.history, state.history), 700);
}

function usesLine(v, cliches = []) {
  const wrap = document.createElement("div");
  wrap.className = "uses";
  if (v.uses?.length) {
    const label = document.createElement("span");
    label.className = "uses-label";
    label.textContent = t("uses.label");
    wrap.append(label);
    for (const f of v.uses) {
      const chip = document.createElement("span");
      chip.className = "use";
      chip.textContent = t(`field.${f}`);
      wrap.append(chip);
    }
  }
  if (v.invented?.length) {
    const warn = document.createElement("span");
    warn.className = "use warn";
    warn.textContent = t("check.numbers", { nums: v.invented.join(", ") });
    wrap.append(warn);
  }
  if (cliches.length) {
    const warn = document.createElement("span");
    warn.className = "use warn";
    warn.textContent = t("check.cliches", { words: cliches.slice(0, 3).join(", ") });
    wrap.append(warn);
  }
  return wrap;
}

function fullText(v) {
  return v.hashtags.length ? `${v.text}\n\n${v.hashtags.map((h) => "#" + h).join(" ")}` : v.text;
}

function allText(r, ids) {
  return ids.map((id) => {
    const p = PLATFORMS.find((x) => x.id === id);
    const variants = r.byPlatform[id].map((v, i) => `${angleOf(r, v)?.name || t("variant", { i: i + 1 })}\n${fullText(v)}`).join("\n\n");
    return `===== ${pName(p)} =====\n\n${variants}`;
  }).join("\n\n\n");
}

/* Sharing. X and LinkedIn open a pre-filled post; Instagram, TikTok and
   Pinterest have no way to pre-fill text from a link, so the text is copied
   and the site opens for the user to paste it next to their photo or video. */
const enc = encodeURIComponent;
const SHARE = {
  x:         { label: () => t("share.x"),        prefill: true,  url: (s) => `https://x.com/intent/tweet?text=${enc(s)}` },
  linkedin:  { label: () => t("share.linkedin"), prefill: true,  url: (s) => `https://www.linkedin.com/feed/?shareActive=true&text=${enc(s)}` },
  instagram: { label: () => t("share.open", { platform: "Instagram" }), prefill: false, url: () => "https://www.instagram.com/" },
  tiktok:    { label: () => t("share.open", { platform: "TikTok" }),    prefill: false, url: () => "https://www.tiktok.com/upload" },
  pinterest: { label: () => t("share.open", { platform: "Pinterest" }), prefill: false, url: () => "https://www.pinterest.com/pin-builder/" },
};

function share(p, v) {
  const s = SHARE[p.id];
  const text = fullText(v);
  // Open first, inside the click, so the browser treats it as user-initiated.
  window.open(s.url(text), "_blank", "noopener,noreferrer");
  copy(text, t(s.prefill ? "toast.sharePrefill" : "toast.shareCopy", { platform: pName(p) }));
}

function renderTag(p, v, index) {
  const el = document.createElement("article");
  el.className = "tag";
  el.style.setProperty("--c", p.color);
  el.style.animationDelay = `${index * 70}ms`;

  // Every text and its hashtags can be edited in place; the length meter
  // and the checks follow as you type, and edits are saved. No AI needed.
  const text = document.createElement("p");
  text.className = "tag-text";
  text.textContent = v.text;
  text.contentEditable = "plaintext-only";
  text.spellcheck = true;
  text.dataset.placeholder = t("own.ph");
  text.setAttribute("aria-label", t("edit.aria", { platform: pName(p), n: index + 1 }));

  const tags = document.createElement("div");
  tags.className = "tags-line";
  if (p.hashtags) {
    tags.contentEditable = "plaintext-only";
    tags.dataset.placeholder = t("own.tagsPh");
    tags.textContent = v.hashtags.map((h) => "#" + h).join(" ");
    tags.setAttribute("aria-label", t("edit.tagsAria"));
  }

  const meter = document.createElement("div");
  meter.innerHTML = `<div class="meter-bar"><div class="meter-fill"></div></div><div class="meter-label"></div>`;
  const updateMeter = () => {
    const len = [...fullText(v)].length;
    meter.className = "meter" + (len > p.limit ? " over" : "");
    meter.querySelector(".meter-fill").style.width = `${Math.min(100, (len / p.limit) * 100)}%`;
    const extra = [];
    if (len > p.limit) extra.push(t("meter.over", { platform: pName(p) }));
    if (p.hashtags && v.hashtags.length > p.hashtags) extra.push(t("meter.tags", { n: v.hashtags.length, max: p.hashtags }));
    if (p.id === "instagram" && [...v.text.split("\n")[0]].length > 125) extra.push(t("meter.firstLine"));
    meter.querySelector(".meter-label").textContent = t("meter", { len, limit: p.limit }) + extra.join("");
  };
  updateMeter();
  const refreshChecks = () => {
    const r = state.results;
    const c = checkVariant({ ...v, uses: [] }, r.brief);
    v.invented = c.invented;
    const cl = clichesIn(v.text);
    const old = el.querySelector(".uses");
    const line = usesLine(v, cl);
    if (old) old.replaceWith(line); else meter.before(line);
    updateMeter();
    applyLengthLimits(actions, p, v);
  };
  text.addEventListener("input", () => { v.text = text.innerText.replace(/\n{3,}/g, "\n\n").trim(); refreshChecks(); saveHistorySoon(); });
  tags.addEventListener("input", () => { v.hashtags = parseTags(tags.innerText); updateMeter(); saveHistorySoon(); });
  tags.addEventListener("blur", () => { tags.textContent = v.hashtags.map((h) => "#" + h).join(" "); });

  const actions = document.createElement("div");
  actions.className = "tag-actions";
  const shorten = aiButton(t("btn.shorter"), "mini shorten", () => rewrite(el, p, index, "shorter"));
  const lengthen = aiButton(t("btn.longer"), "mini lengthen", () => rewrite(el, p, index, "longer"));

  if (SHARE[p.id]) {
    const sh = button(SHARE[p.id].label(), "mini share", () => share(p, v));
    sh.title = t(SHARE[p.id].prefill ? "share.titlePrefill" : "share.titleCopy", { platform: pName(p) });
    actions.append(sh);
  }
  actions.append(
    button(t("copy"), "mini copy", () => copy(fullText(v))),
    shorten,
    lengthen,
    aiButton(t("btn.warmer"), "mini", () => rewrite(el, p, index, "warmer")),
    aiButton(t("btn.cta"), "mini", () => rewrite(el, p, index, "cta")),
    button(t("btn.delete"), "mini del", () => {
      const list = state.results.byPlatform[p.id];
      list.splice(list.indexOf(v), 1);
      renderResults({ still: true });
      save(KEYS.history, state.history);
    }),
  );
  applyLengthLimits(actions, p, v);

  const angle = state.results ? angleOf(state.results, v) : null;
  if (angle) {
    const a = document.createElement("p");
    a.className = "tag-angle";
    a.textContent = angle.name;
    el.append(a);
  }
  el.append(text);
  if (p.hashtags) el.append(tags);
  const cl = clichesIn(v.text);
  if (v.uses?.length || v.invented?.length || cl.length) el.append(usesLine(v, cl));
  el.append(meter, actions);
  return el;
}

// Switch off Shorter/Longer when a text can't move further in that direction.
function applyLengthLimits(scope, p, v) {
  const s = scope.querySelector(".mini.shorten");
  const l = scope.querySelector(".mini.lengthen");
  if (s) {
    s.disabled = !canShorten(v);
    s.title = s.disabled ? t("limit.short") : "";
  }
  if (l) {
    l.disabled = !canLengthen(p, v);
    l.title = l.disabled ? t("limit.long", { platform: pName(p) }) : "";
  }
}

function button(label, cls, fn) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.textContent = label;
  b.onclick = fn;
  return b;
}

/* ------------------------------------------------------------- rewrites */

const charLen = (s) => [...String(s)].length;

// Chinese, Japanese and Korean pack far more meaning into one character.
const isDense = (s) => (String(s).match(/[぀-ヿ㐀-鿿가-힯]/g) || []).length > charLen(s) * 0.3;

// Below this a text has no room left to shorten without losing its point.
const minLength = (s) => (isDense(s) ? 20 : 50);

const canShorten = (v) => charLen(v.text) > minLength(v.text);

// Longest text (hashtags excluded) that still reads well on each platform,
// and never past the platform's hard limit once the hashtags are added.
const COMFORT_MAX = { shop: 1500, instagram: 1200, tiktok: 600, pinterest: 500, linkedin: 1500, x: 280 };

function maxLength(p, v) {
  const hashtagChars = charLen(fullText(v)) - charLen(v.text);
  return Math.min(COMFORT_MAX[p.id] || p.limit, p.limit - hashtagChars);
}

// Enough room left to add at least a short sentence.
const canLengthen = (p, v) => maxLength(p, v) - charLen(v.text) >= (isDense(v.text) ? 10 : 30);

// The platform guide without its word ranges ("40–90 words"). Sending the
// range made the model grow an already-short text back to the minimum.
const styleOnly = (guide) => guide.replace(/\s*\d+\s*[–-]\s*\d+\s*words\.?/gi, "").trim();

const REWRITES = {
  shorter: "Make it shorter. Cut whole phrases rather than rewording. Keep the strongest idea and the call to action.",
  longer: "Make it longer and richer. Add concrete detail from the selling points above, a sensory moment or a use case. Keep the same voice, the same opening idea and the call to action. Never invent facts (prices, materials, sizes, awards, discounts) that are not in the brief.",
  warmer: "Make it warmer and more personal, as if the maker is talking. Keep about the same length.",
  cta: "Keep the idea but end with a clearer, more compelling call to action. Keep about the same length.",
};

function rewritePrompt(brand, p, brief, v, kind, maxChars) {
  const cur = charLen(v.text);
  const length = kind === "longer"
    ? `The new text must be longer than the current ${cur} characters, ideally around ${maxChars} characters, and at most ${maxChars} characters long, hashtags not included. The current text is ${cur} characters.`
    : `The new text must be at most ${maxChars} characters long, hashtags not included. The current text is ${cur} characters.`;
  return `${langRule(brief.language)}

${brandBlock(brand)}

${briefBlock(brief)}
${refsBlock(brief)}
Platform: ${p.name}
Style: ${styleOnly(p.guide)}
Language: ${brief.language}. If the current text is in another language, write the new one in ${brief.language}.

Rewrite this ${p.name} text. ${REWRITES[kind]}
${length}
Use at most ${v.hashtags.length} hashtags.
Return exactly 1 variant, with "uses": the selling points the new text uses (${POINTS.join(", ")}) and the exact phrase from the new text that carries each.
Shape: {"variants":[{"text":"...","hashtags":["word"],"uses":[{"field":"pain","phrase":"..."}]}]}

Text:
${v.text}

Hashtags: ${v.hashtags.join(", ") || "(none)"}`;
}

async function rewrite(el, p, index, kind) {
  if (el.classList.contains("busy")) return;
  const r = state.results;
  const v = r.byPlatform[p.id][index];
  const brand = state.brands.find((b) => b.name === r.brand) || activeBrand();
  const cur = charLen(v.text);

  if (kind === "shorter" && !canShorten(v)) {
    toast(t("toast.atMin"));
    return;
  }
  if (kind === "longer" && !canLengthen(p, v)) {
    toast(t("toast.atMax", { platform: pName(p) }));
    return;
  }

  el.classList.add("busy");
  el.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try {
    let next;
    if (kind === "shorter") {
      // Aim for about two thirds of the current length, then check the
      // result: one stricter retry, and never accept a text that got longer.
      const target = Math.max(minLength(v.text), Math.round(cur * 0.65));
      for (const maxChars of [target, Math.max(minLength(v.text), Math.round(cur * 0.5))]) {
        const [cand] = parseVariants(await ask(rewritePrompt(brand, p, r.brief, v, kind, maxChars), 700));
        if (charLen(cand.text) < cur && !wrongLanguage(cand.text, r.brief.language)) { next = cand; break; }
      }
      if (!next) throw new Error(t("err.noShorter"));
    } else if (kind === "longer") {
      // Mirror of Shorter: aim for about 1.4× the current length within the
      // platform's comfortable maximum, then check the result. One stricter
      // retry; never accept a text that got shorter or runs past the limit.
      const max = maxLength(p, v);
      const target = Math.min(max, Math.round(cur * 1.4) + 10);
      for (const maxChars of [target, Math.min(max, Math.round(cur * 1.25) + 10)]) {
        const [cand] = parseVariants(await ask(rewritePrompt(brand, p, r.brief, v, kind, maxChars), 900));
        const len = charLen(cand.text);
        if (len > cur && len <= max && !wrongLanguage(cand.text, r.brief.language)) { next = cand; break; }
      }
      if (!next) throw new Error(t("err.noLonger"));
    } else {
      const maxChars = Math.min(maxLength(p, v), Math.round(cur * 1.15) + 20);
      for (let tries = 0; tries < 2 && !next; tries++) {
        const [cand] = parseVariants(await ask(rewritePrompt(brand, p, r.brief, v, kind, maxChars), 700));
        if (!wrongLanguage(cand.text, r.brief.language)) next = cand;
      }
      if (!next) throw new Error(t("err.wrongLang", { language: r.brief.language }));
    }

    const hashtags = p.hashtags === 0 ? [] : (next.hashtags.length ? next.hashtags : v.hashtags).slice(0, Math.max(v.hashtags.length, 1));
    const check = checkVariant(next, r.brief);
    r.byPlatform[p.id][index] = { angle: v.angle, text: next.text, hashtags, uses: check.uses.length ? check.uses : v.uses, invented: check.invented };
    save(KEYS.history, state.history);
    const fresh = renderTag(p, r.byPlatform[p.id][index], index);
    fresh.style.animationDelay = "0ms";
    el.replaceWith(fresh);
  } catch (err) {
    el.classList.remove("busy");
    el.querySelectorAll("button").forEach((b) => (b.disabled = false));
    applyLengthLimits(el, p, v);
    const action = { shorter: t("btn.shorter"), longer: t("btn.longer") }[kind] || t("action.rewrite");
    toast(t("toast.failed", { action, reason: friendlyError(err) }));
  }
}

async function copy(text, message = t("toast.copied")) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
  toast(message);
}

let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
}

/* ------------------------------------------------------- product manager */
//
// One place to manage every product: facts, target audience, selling points,
// call to action and a swipe file of the seller's best past posts. Saved to
// the user's Anna account with the same profiles the brief uses.

const pm = { id: null }; // product shown in the editor; null = a new one
const pmFields = () => [...PRODUCT_FIELDS, "refs", "hashtags"];
const parseTags = (s) => [...new Set(String(s || "").split(/[\s,，]+/).map((h) => h.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "")).filter((h) => h.length >= 2))].slice(0, 30);

// Hashtag ideas from the product's details, without AI; click to add.
function renderPmIdeas() {
  const box = $("#pm-ideas");
  box.innerHTML = "";
  const have = new Set(parseTags($("#pm-hashtags").value).map((h) => h.toLowerCase()));
  const ideas = hashtagIdeas({ product: $("#pm-product").value, details: $("#pm-details").value, unique: $("#pm-unique").value }, 14)
    .filter((h) => !have.has(h.toLowerCase()));
  for (const h of ideas) {
    box.append(button(`+ #${h}`, "tag-idea", () => {
      const cur = parseTags($("#pm-hashtags").value);
      $("#pm-hashtags").value = [...cur, h].map((x) => `#${x}`).join(" ");
      renderPmIdeas();
    }));
  }
}

function openProductManager() {
  pm.id = currentProduct()?.id || state.products[0]?.id || null;
  renderPm();
  $("#pm-dialog").showModal();
}

function renderPm() {
  const ul = $("#pm-items");
  ul.innerHTML = "";
  const list = [...state.products].sort((a, b) => (b.updated || 0) - (a.updated || 0));
  if (!list.length) {
    const li = document.createElement("li");
    li.className = "field-hint";
    li.textContent = t("pm.empty");
    ul.append(li);
  }
  for (const x of list) {
    const li = document.createElement("li");
    const b = button("", "", () => { pm.id = x.id; renderPm(); });
    b.append(document.createTextNode(x.product));
    const small = document.createElement("small");
    const n = splitRefs(x.refs).length;
    small.textContent = [t("pm.generations", { n: historyFor(x).length }), n ? t("pm.refsCount", { n }) : ""].filter(Boolean).join(" · ");
    b.append(small);
    b.setAttribute("aria-current", String(x.id === pm.id));
    li.append(b);
    ul.append(li);
  }
  const prod = state.products.find((x) => x.id === pm.id) || null;
  for (const f of pmFields()) $(`#pm-${f}`).value = prod ? prod[f] || "" : "";
  $("#pm-ideas").innerHTML = "";
  const del = $("#pm-delete");
  del.hidden = !prod;
  del.textContent = t("pm.delete");
  delete del.dataset.armed;
  $("#pm-status").textContent = "";
  $("#pm-status").classList.remove("error");
}

async function pmSave() {
  const name = $("#pm-product").value.trim();
  if (!name) {
    $("#pm-status").textContent = t("pm.needName");
    $("#pm-status").classList.add("error");
    $("#pm-product").focus();
    return null;
  }
  let prod = state.products.find((x) => x.id === pm.id);
  // A new product with the name of an existing one updates that one.
  if (!prod) prod = state.products.find((x) => sameName(x.product, name));
  if (!prod) {
    prod = { id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` };
    state.products.unshift(prod);
  }
  for (const f of pmFields()) prod[f] = $(`#pm-${f}`).value.trim();
  prod.hashtags = parseTags(prod.hashtags).map((h) => `#${h}`).join(" ");
  prod.updated = Date.now();
  pm.id = prod.id;
  await save(KEYS.products, state.products);
  // Keep the brief in step when the product open there was edited.
  if (prod.id === state.productId) for (const f of PRODUCT_FIELDS) $(`#${f}`).value = prod[f] || "";
  renderPm();
  renderProducts();
  renderHistory();
  renderStrength();
  $("#pm-status").textContent = t("pm.saved");
  return prod;
}

async function pmUse() {
  const prod = await pmSave();
  if (!prod) return;
  $("#pm-dialog").close();
  pickProduct(prod.id);
  toast(t("toast.productLoaded", { product: prod.product }));
}

async function pmDelete() {
  const del = $("#pm-delete");
  const prod = state.products.find((x) => x.id === pm.id);
  if (!prod) return;
  if (!del.dataset.armed) {
    del.dataset.armed = "1";
    del.textContent = t("products.confirm");
    setTimeout(() => { if (del.dataset.armed) { delete del.dataset.armed; del.textContent = t("pm.delete"); } }, 4000);
    return;
  }
  state.products = state.products.filter((x) => x.id !== prod.id);
  if (state.productId === prod.id) state.productId = null;
  pm.id = state.products[0]?.id || null;
  await save(KEYS.products, state.products);
  renderPm();
  renderProducts();
  renderHistory();
  toast(t("toast.productDeleted", { product: prod.product }));
}

/* ------------------------------------------------------------ chat edits */
//
// "Make the first one 30% shorter", "sound more authoritative": the user
// polishes the generated copy in their own words instead of starting over.
// Requests go to one Anna agent session per generation (anna.agent.session),
// which keeps the conversation on the server; its id is saved with the
// generation, so the same session is attached and refreshed when the
// generation is reopened from the history. Every message carries the current
// copy, so rewrites made with the buttons are never lost. If no agent session
// is available, the same prompt goes to anna.llm.complete with recent turns.
// The model answers with changes; the app checks each one in code (platform
// limit, language, invented numbers), applies the good ones, highlights them
// and keeps an undo for the latest change.

const CHAT_SYSTEM = `You are the copy editor inside the Caption Studio app. The user is a small seller polishing social media and shop copy that the app wrote for one product.
You have no tools: do not try to browse, search or read files. Work only from the brief and the current copy in each message.
${SYSTEM.split("\n").slice(1, 6).join("\n")}
For every request, change only the texts the request is about and keep every other text exactly as it is. "The first text" means variant 1 of the platform the user is looking at, unless they name another. Keep each platform's format and stay under its character limit, hashtags included. Keep the copy language. If a request is unclear, ask a short question instead of changing anything.
Answer with JSON only, no markdown fences:
{"reply":"one or two sentences to the user","changes":[{"platform":"instagram","variant":1,"text":"...","hashtags":["word"]}]}
"variant" counts from 1 within its platform. Leave out "hashtags" to keep them. Use "changes": [] when nothing should change.`;

const chat = { busy: false, cancelled: false, mode: "agent", session: null, runId: null };
const chatSessions = new Map(); // generation time → AgentSession

class RunError extends Error {
  constructor(message, extra = {}) { super(message); Object.assign(this, extra); }
}

function copySnapshot(r) {
  const ids = r.brief.platforms.filter((id) => r.byPlatform[id]);
  return ids.map((id) => {
    const p = PLATFORMS.find((x) => x.id === id);
    return `[${id}] ${p.name}, limit ${p.limit} characters incl. hashtags, ${p.hashtags ? `${p.hashtags} hashtags max` : "no hashtags"}\n` +
      r.byPlatform[id].map((v, i) => `  variant ${i + 1}${angleOf(r, v) ? ` (angle: ${angleOf(r, v).name})` : ""}:\n  text: ${JSON.stringify(v.text)}\n  hashtags: ${JSON.stringify(v.hashtags)}`).join("\n");
  }).join("\n\n");
}

function chatPrompt(r, request, withRecent) {
  const brand = state.brands.find((b) => b.name === r.brand) || activeBrand();
  const recent = withRecent
    ? (r.chat || []).filter((m) => !m.pending).slice(-7, -1).map((m) => `${m.role === "user" ? "User" : "You"}: ${m.text}`).join("\n")
    : "";
  const looking = PLATFORMS.find((x) => x.id === state.tab);
  return `${langRule(r.brief.language)}

${brandBlock(brand)}

BRIEF:
${briefBlock(r.brief)}
${refsBlock(r.brief)}
CURRENT COPY (this is the latest version; it may have been rewritten since your last answer):
${copySnapshot(r)}
${recent ? `\nEARLIER IN THIS CONVERSATION:\n${recent}\n` : ""}
The user is looking at: ${looking ? `[${looking.id}] ${looking.name}` : "the first platform"}.
Copy language: ${r.brief.language}. Write "reply" in ${COPY_LANG_FOR_UI[uiLang()] || "English"}.

USER REQUEST:
${request}`;
}

async function chatSession(r, fresh) {
  const key = r.at;
  if (!fresh && chatSessions.has(key)) return chatSessions.get(key);
  let s = null;
  // Reuse the session this generation already had (after a reload or from the history).
  if (!fresh && r.chatSession && state.anna.agent.session.attach) {
    try {
      s = state.anna.agent.session.attach(r.chatSession);
      if (s.refresh) await s.refresh();
    } catch {
      s = null;
    }
  }
  if (!s) {
    s = await state.anna.agent.session({ submode: "auto", system_prompt: CHAT_SYSTEM });
    r.chatSession = s.app_session_uuid || null;
    save(KEYS.history, state.history);
  }
  chatSessions.set(key, s);
  return s;
}

// Read one run's stream into text; every terminal state is handled.
async function runAgent(session, content) {
  let text = "";
  chat.session = session;
  for await (const f of session.run({ content })) {
    if (f.run_id) chat.runId = f.run_id;
    if (f.event === "sse") {
      if (f.error) throw new RunError(f.error, { code: f.error_type || "run_error" });
      const d = f.choices?.[0]?.delta;
      if (typeof d?.content === "string") text += d.content;
      else if (d?.task_cancelled) throw new RunError("cancelled", { cancelled: true });
    } else if (f.event === "error") {
      throw new RunError(f.message || "run error", { code: f.code || "run_error" });
    } else if (f.event === "end") {
      break;
    }
  }
  return text;
}

async function askChat(r, request) {
  if (!state.anna) return JSON.stringify({ reply: "Preview mode: connect to Anna to edit by chat.", changes: [] });
  if (chat.mode === "agent" && state.anna.agent?.session) {
    for (let attempt = 0; attempt < 2; attempt++) {
      let session;
      try {
        session = await chatSession(r, attempt > 0);
      } catch (e) {
        console.info("[caption-studio] no agent session, using llm.complete:", e?.code || e?.message);
        chat.mode = "llm";
        break;
      }
      try {
        const text = await runAgent(session, `${chatPrompt(r, request, false)}\n\nAnswer with the JSON described in your instructions.`);
        if (text.trim()) return text;
        throw new RunError(t("chat.empty"), { code: "empty_completion" });
      } catch (e) {
        if (e.cancelled || chat.cancelled) throw new RunError("cancelled", { cancelled: true });
        // An expired session is replaced once; an empty answer is retried once.
        const code = `${e.code || ""}`;
        if (attempt === 0 && /session_(revoked|expired|not_found)|expired|not_found|revoked|empty_completion/i.test(code)) {
          if (!/empty_completion/i.test(code)) { chatSessions.delete(r.at); r.chatSession = null; }
          continue;
        }
        if (/not_granted|permission|denied|disabled|unavailable|no_agent|queue_timeout/i.test(code)) chat.mode = "llm";
        console.info("[caption-studio] agent session failed, answering with llm.complete:", code || e.message);
        break;
      }
    }
    if (chat.cancelled) throw new RunError("cancelled", { cancelled: true });
  }
  return complete({
    systemPrompt: CHAT_SYSTEM,
    messages: [{ role: "user", content: { type: "text", text: chatPrompt(r, request, true) } }],
    maxTokens: 3000,
    temperature: 0.5,
  });
}

function parseChat(raw) {
  let data = null;
  try { data = extractJson(raw, ["reply", "changes"]); } catch { data = null; }
  // Plain text: show it as the answer and change nothing. JSON of another shape: nothing to apply.
  if (!data) return { reply: String(raw || "").trim().slice(0, 600), changes: [] };
  if (!("reply" in data) && !("changes" in data)) return { reply: "", changes: [] };
  return {
    reply: String(data.reply || "").trim(),
    changes: (Array.isArray(data.changes) ? data.changes : []).filter((c) => c && typeof c === "object"),
  };
}

// Apply the changes that pass the checks; report the others.
function applyChatChanges(r, changes) {
  const before = JSON.parse(JSON.stringify(r.byPlatform));
  const applied = [], refused = [];
  for (const c of changes) {
    const id = String(c.platform || "").toLowerCase();
    const list = r.byPlatform[id];
    const p = PLATFORMS.find((x) => x.id === id);
    const i = Number(c.variant) - 1;
    if (!list || !p || !list[i]) continue;
    const old = list[i];
    const text = String(c.text ?? "").trim() || old.text;
    let hashtags = Array.isArray(c.hashtags)
      ? c.hashtags.map((h) => String(h).replace(/^#+/, "").replace(/\s+/g, "").trim()).filter(Boolean)
      : old.hashtags;
    if (p.hashtags === 0) hashtags = [];
    hashtags = hashtags.slice(0, Math.max(p.hashtags, 0));
    if (text === old.text && hashtags.join() === old.hashtags.join()) continue;
    const label = `${pName(p)} ${i + 1}`;
    const cand = { ...old, text, hashtags };
    if (charLen(fullText(cand)) > p.limit) { refused.push(t("chat.tooLong", { item: label, platform: pName(p) })); continue; }
    if (wrongLanguage(`${text} ${hashtags.join(" ")}`, r.brief.language)) { refused.push(t("chat.wrongLang", { item: label, language: r.brief.language })); continue; }
    const check = checkVariant(cand, r.brief);
    list[i] = { angle: old.angle, text, hashtags, uses: check.uses.length ? check.uses : old.uses, invented: check.invented };
    applied.push({ id, index: i, label });
  }
  return { before, applied, refused };
}

/* A request about length ("30% shorter", "kürzer", "更短") is checked in code:
   the model often trims only a few words. Targets that are missed get one
   rewrite with an explicit character limit, the same way the Shorter button works. */
const SHORTER_RE = /short|concise|tighten|trim|cut|kürz|kurz|knapp|korot|корот|сократ|сжат|短|缩|精简|छोटा|संक्षिप्त/i;
const LONGER_RE = /longer|expand|lengthen|läng|ausführlich|длинн|подробн|长|扩|लंबा|विस्तार/i;
const FIRST_RE = /first|1st|erste|ersten|第一|перв|पहल/i;
const ALL_RE = /\ball\b|every|each|alle|jede|所有|每|все|кажд|सभी|हर/i;

function lengthIntent(request) {
  const pct = Number((request.match(/(\d{1,2})\s*%/) || [])[1]) || 0;
  if (SHORTER_RE.test(request) && !LONGER_RE.test(request)) return { kind: "shorter", ratio: pct ? 1 - pct / 100 : 0.7 };
  if (LONGER_RE.test(request) && !SHORTER_RE.test(request)) return { kind: "longer", ratio: pct ? 1 + pct / 100 : 1.3 };
  return null;
}

async function enforceLength(r, intent, request, before, applied) {
  // Which texts the request is about: what the model changed, or else the
  // first text (or all texts) of the platform the user is looking at.
  let targets = applied.map((a) => ({ id: a.id, index: a.index }));
  if (!targets.length && r.byPlatform[state.tab]) {
    targets = ALL_RE.test(request) && !FIRST_RE.test(request)
      ? r.byPlatform[state.tab].map((_, index) => ({ id: state.tab, index }))
      : [{ id: state.tab, index: 0 }];
  }
  const notes = [], done = [];
  const brand = state.brands.find((b) => b.name === r.brand) || activeBrand();
  for (const { id, index } of targets) {
    const p = PLATFORMS.find((x) => x.id === id);
    const old = before[id]?.[index];
    const cur = r.byPlatform[id]?.[index];
    if (!p || !old || !cur) continue;
    const from = charLen(old.text);
    const goal = intent.kind === "shorter"
      ? Math.max(minLength(old.text), Math.round(from * intent.ratio))
      : Math.min(maxLength(p, old), Math.round(from * intent.ratio));
    const ok = (len) => (intent.kind === "shorter" ? len <= goal * 1.08 + 3 : len >= goal * 0.92 && len <= maxLength(p, old));
    let best = cur;
    if (!ok(charLen(cur.text))) {
      for (let attempt = 0; attempt < 2 && !ok(charLen(best.text)); attempt++) {
        try {
          const limit = intent.kind === "shorter" ? Math.round(goal * (attempt ? 0.9 : 1)) : goal;
          const [cand] = parseVariants(await ask(rewritePrompt(brand, p, r.brief, old, intent.kind, limit), intent.kind === "shorter" ? 700 : 900));
          if (wrongLanguage(cand.text, r.brief.language)) continue;
          const len = charLen(cand.text), bestLen = charLen(best.text);
          const better = intent.kind === "shorter" ? len < bestLen : len > bestLen && len <= maxLength(p, old);
          if (better) best = { ...cand, hashtags: p.hashtags === 0 ? [] : (cand.hashtags.length ? cand.hashtags : old.hashtags).slice(0, Math.max(old.hashtags.length, 1)) };
        } catch {
          break;
        }
      }
      if (best !== cur) {
        const check = checkVariant(best, r.brief);
        r.byPlatform[id][index] = { angle: old.angle, text: best.text, hashtags: best.hashtags, uses: check.uses.length ? check.uses : old.uses, invented: check.invented };
      }
    }
    const to = charLen(r.byPlatform[id][index].text);
    if (to === from) continue;
    const pct = Math.round(((to - from) / from) * 100);
    notes.push(t("chat.length", { item: `${pName(p)} ${index + 1}`, from, to, pct: `${pct > 0 ? "+" : ""}${pct}%` }));
    done.push({ id, index, label: `${pName(p)} ${index + 1}` });
  }
  return { notes, done };
}

async function sendChat(text) {
  const r = state.results;
  const request = String(text || "").trim();
  if (!r || chat.busy || state.busy || !request) return;
  r.chat = r.chat || [];
  r.chat.push({ role: "user", text: request });
  const pending = { role: "ai", text: t("chat.thinking"), pending: true };
  r.chat.push(pending);
  chat.busy = true;
  chat.cancelled = false;
  chat.runId = null;
  $("#chat-input").value = "";
  renderChat();

  let flash = [];
  try {
    const raw = await askChat(r, request);
    if (chat.cancelled) throw new RunError("cancelled", { cancelled: true });
    const parsed = parseChat(raw);
    const before = JSON.parse(JSON.stringify(r.byPlatform));
    const res = parsed.changes.length ? applyChatChanges(r, parsed.changes) : { before, applied: [], refused: [] };
    const intent = lengthIntent(request);
    let lengthNotes = [];
    if (intent) {
      const { notes, done } = await enforceLength(r, intent, request, before, res.applied);
      lengthNotes = notes;
      for (const d of done) if (!res.applied.some((a) => a.id === d.id && a.index === d.index)) res.applied.push(d);
    }
    if (chat.cancelled) { r.byPlatform = before; throw new RunError("cancelled", { cancelled: true }); }
    const msg = { role: "ai", text: parsed.reply || (res.applied.length ? "" : t("chat.none")) };
    if (res.applied.length) {
      msg.changed = res.applied.map((a) => a.label);
      msg.undo = before;
      if (lengthNotes.length) msg.lengths = lengthNotes;
      flash = res.applied;
      for (const m of r.chat) delete m.undo; // only the latest change can be undone
    }
    if (res.refused.length) msg.refused = res.refused;
    r.chat[r.chat.indexOf(pending)] = msg;
  } catch (e) {
    r.chat[r.chat.indexOf(pending)] = { role: "ai", error: !e.cancelled, text: e.cancelled ? t("chat.cancelled") : t("chat.error", { reason: friendlyError(e) }) };
  } finally {
    chat.busy = false;
    r.chat = r.chat.slice(-30);
    if (flash.length && !r.byPlatform[state.tab]?.length) state.tab = flash[0].id;
    if (flash.length && !flash.some((f) => f.id === state.tab)) state.tab = flash[0].id;
    state.edited = flash.map((f) => `${f.id}:${f.index}`);
    renderResults({ still: true });
    save(KEYS.history, state.history);
  }
}

function undoChat(msg) {
  const r = state.results;
  if (!msg.undo) return;
  r.byPlatform = msg.undo;
  delete msg.undo;
  msg.undone = true;
  r.chat.push({ role: "ai", text: t("chat.undone") });
  state.edited = [];
  renderResults({ still: true });
  save(KEYS.history, state.history);
}

function stopChat() {
  if (!chat.busy) return;
  chat.cancelled = true;
  if (chat.session && chat.runId) chat.session.cancel(chat.runId).catch(() => {});
}

function renderChat() {
  const r = state.results;
  $("#chat").hidden = !r;
  if (!r) return;
  const log = $("#chat-log");
  log.innerHTML = "";
  const msgs = r.chat || [];
  $("#chat-suggestions").hidden = msgs.length > 0;
  for (const m of msgs) {
    const li = document.createElement("li");
    li.className = `msg ${m.role}${m.error ? " error" : ""}${m.pending ? " pending" : ""}`;
    const who = document.createElement("span");
    who.className = "who";
    who.textContent = m.role === "user" ? t("chat.you") : "Caption Studio";
    li.append(who);
    if (m.text) li.append(document.createTextNode(m.text));
    if (m.changed?.length) {
      const sum = document.createElement("span");
      sum.className = "sum";
      sum.textContent = t("chat.changed", { list: m.changed.join(", ") });
      li.append(sum);
    }
    if (m.lengths?.length) {
      const sum = document.createElement("span");
      sum.className = "sum";
      sum.textContent = m.lengths.join(" · ");
      li.append(sum);
    }
    if (m.refused?.length) {
      const sum = document.createElement("span");
      sum.className = "sum bad";
      sum.textContent = t("chat.refused", { list: m.refused.join("; ") });
      li.append(sum);
    }
    if (m.undo) {
      const u = button(t("chat.undo"), "mini undo", () => undoChat(m));
      li.append(document.createElement("br"), u);
    }
    log.append(li);
  }
  $("#chat-send").hidden = chat.busy;
  $("#chat-stop").hidden = !chat.busy;
  $("#chat-input").disabled = chat.busy;
}

/* -------------------------------------------------------------- products */

// A product profile is the reusable part of a brief: name, facts, selling
// points and call to action. It is saved to the user's Anna account, so a
// product is described once and reused for every later generation.
const PRODUCT_FIELDS = ["product", "details", "persona", "pain", "unique", "proof", "objection", "cta"];
const sameName = (a, b) => norm(a || "") === norm(b || "");
const currentProduct = () => state.products.find((x) => x.id === state.productId) || null;
const historyFor = (prod) => state.history.filter((h) => (h.productId ? h.productId === prod.id : sameName(h.brief.product, prod.product)));

function renderProducts() {
  const sel = $("#product-pick");
  sel.innerHTML = "";
  sel.add(new Option(t("products.new"), ""));
  for (const x of [...state.products].sort((a, b) => (b.updated || 0) - (a.updated || 0))) sel.add(new Option(x.product, x.id));
  sel.value = currentProduct() ? state.productId : "";
  const del = $("#product-delete");
  del.hidden = !currentProduct();
  del.textContent = t("products.delete");
  delete del.dataset.armed;
  const cur = currentProduct();
  $("#product-hint").textContent = cur
    ? t("products.hintSaved", { n: historyFor(cur).length })
    : t(state.products.length ? "products.hintPick" : "products.hintNew");
}

// Switching products updates the whole view: the brief, and below it the
// product's latest saved copy, or the empty state if it has none yet. The
// photo, the selling-point questions and the chat belong to the old product.
function pickProduct(id) {
  const prod = state.products.find((x) => x.id === id) || null;
  state.productId = prod ? prod.id : null;
  state.historyAll = false;
  for (const f of PRODUCT_FIELDS) $(`#${f}`).value = prod ? prod[f] || "" : "";
  resetPhoto();
  closeInterview();
  const latest = prod ? historyFor(prod)[0] || null : null;
  state.results = latest;
  if (latest) {
    state.tab = latest.brief.platforms.find((x) => latest.byPlatform[x]);
    for (const i of document.querySelectorAll("#platforms input")) i.checked = latest.brief.platforms.includes(i.value);
  }
  setStatus(null);
  if (!prod) $("#product").focus({ preventScroll: true });
  renderStrength();
  renderProducts();
  renderResults();
  renderHistory();
}

// Save the form as a product profile. The loaded profile is updated when its
// name still matches; another name updates the profile with that name or
// creates a new one, so typing a new product never overwrites an old one.
async function saveProduct({ quiet = false } = {}) {
  const b = readBrief();
  if (!b.product) {
    if (!quiet) setStatus("status.needProduct", {}, true);
    return null;
  }
  let prod = currentProduct();
  if (!prod || !sameName(prod.product, b.product)) prod = state.products.find((x) => sameName(x.product, b.product)) || null;
  if (!prod) {
    prod = { id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` };
    state.products.unshift(prod);
  }
  for (const f of PRODUCT_FIELDS) prod[f] = b[f];
  prod.updated = Date.now();
  state.products = state.products.slice(0, 60);
  state.productId = prod.id;
  await save(KEYS.products, state.products);
  renderProducts();
  renderHistory();
  if (!quiet) toast(t("toast.productSaved", { product: prod.product }));
  return prod;
}

// Two clicks, no confirm(): blocking dialogs are unreliable inside the host frame.
async function deleteProduct() {
  const del = $("#product-delete");
  const prod = currentProduct();
  if (!prod) return;
  if (!del.dataset.armed) {
    del.dataset.armed = "1";
    del.textContent = t("products.confirm");
    setTimeout(() => { if (del.dataset.armed) { delete del.dataset.armed; del.textContent = t("products.delete"); } }, 4000);
    return;
  }
  state.products = state.products.filter((x) => x.id !== prod.id);
  state.productId = null;
  await save(KEYS.products, state.products);
  renderProducts();
  renderHistory();
  toast(t("toast.productDeleted", { product: prod.product }));
}

/* --------------------------------------------------------------- history */

function renderHistory() {
  const ul = $("#history");
  ul.innerHTML = "";
  const cur = currentProduct();
  // Only this product's entries, unless it has none yet or the user asked for all.
  const filtered = cur && !state.historyAll && historyFor(cur).length > 0;
  const list = filtered ? historyFor(cur) : state.history;
  $("#history-title").textContent = filtered ? t("history.titleFor", { product: cur.product }) : t("history.title");
  $("#history-all").hidden = !cur || state.historyAll || list.length === state.history.length;
  const when = (ts) => {
    try { return new Date(ts).toLocaleString(uiLang(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); } catch { return ""; }
  };
  for (const h of list) {
    const li = document.createElement("li");
    const names = h.brief.platforms
      .filter((id) => h.byPlatform[id])
      .map((id) => pName(PLATFORMS.find((p) => p.id === id)))
      .join(", ");
    const open = button("", "h-open", () => {
      state.results = h;
      state.tab = h.brief.platforms.find((id) => h.byPlatform[id]);
      applyBrief(h.brief);
      const prod = state.products.find((x) => x.id === h.productId) || state.products.find((x) => sameName(x.product, h.brief.product));
      state.productId = prod ? prod.id : null;
      renderProducts();
      renderResults();
      renderHistory();
      showResults();
    });
    if (h === state.results) open.classList.add("current");
    open.append(document.createTextNode(h.brief.product), document.createElement("br"));
    const small = document.createElement("small");
    small.textContent = [names, h.at ? when(h.at) : ""].filter(Boolean).join(" · ");
    open.append(small);
    const del = button("×", "h-del", () => {
      state.history = state.history.filter((x) => x !== h);
      save(KEYS.history, state.history);
      renderHistory();
      renderProducts();
    });
    del.setAttribute("aria-label", t("history.delete", { product: h.brief.product }));
    del.title = t("history.delete", { product: h.brief.product });
    li.append(open, del);
    ul.append(li);
  }
}

// Bring the results into view only when they are not already visible.
function showResults() {
  const rack = document.querySelector(".rack");
  const top = rack.getBoundingClientRect().top;
  if (top < 0 || top > window.innerHeight * 0.5) rack.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ------------------------------------------------------------------ boot */

async function boot() {
  EMPTY = $("#results .empty");
  renderForm();
  applyStaticText();
  $("#ui-lang").value = uiLang();
  applyTheme($("#theme").dataset.theme || "auto");

  $("#theme").addEventListener("click", () => {
    const next = THEMES[$("#theme").dataset.theme || "auto"].next;
    save(KEYS.theme, applyTheme(next));
  });
  $("#ui-lang").addEventListener("change", (e) => changeUiLang(e.target.value));
  $("#language").addEventListener("change", () => { state.copyLangPicked = true; });
  wirePhoto();

  await connect();
  applyTheme(await load(KEYS.theme, $("#theme").dataset.theme || "auto"));

  // A language saved in the user's Anna account wins over this browser's guess.
  const savedLang = await load(KEYS.uiLang, null);
  if (savedLang && savedLang !== uiLang()) {
    setUiLang(savedLang);
    try { localStorage.setItem(KEYS.uiLang, uiLang()); } catch {}
  }

  state.brands = await load(KEYS.brands, [DEFAULT_BRAND]);
  if (!Array.isArray(state.brands) || !state.brands.length) state.brands = [DEFAULT_BRAND];
  state.activeBrandId = await load(KEYS.activeBrand, state.brands[0].id);
  state.history = (await load(KEYS.history, [])) || [];
  state.products = (await load(KEYS.products, [])) || [];
  if (!Array.isArray(state.products)) state.products = [];
  if (!Array.isArray(state.history)) state.history = [];

  const last = await load(KEYS.last, null);
  if (last) {
    applyBrief(last);
    const prod = state.products.find((x) => sameName(x.product, last.product));
    state.productId = prod ? prod.id : null;
    // Show this product's latest copy again (no model call).
    const latest = prod ? historyFor(prod)[0] : null;
    if (latest) {
      state.results = latest;
      state.tab = latest.brief.platforms.find((x) => latest.byPlatform[x]);
    }
  } else {
    document.querySelector('#platforms input[value="instagram"]').checked = true;
    $("#language").value = COPY_LANG_FOR_UI[uiLang()] || $("#language").value;
  }

  if (!state.anna) setStatus("status.preview");
  renderUi();

  // The main button is the free workflow; AI is the optional second button.
  $("#brief").addEventListener("submit", (e) => { e.preventDefault(); quickDraft(); });
  $("#product-pick").addEventListener("change", (e) => pickProduct(e.target.value));
  $("#product-save").addEventListener("click", () => saveProduct());
  $("#product-delete").addEventListener("click", deleteProduct);
  $("#product-manage").addEventListener("click", openProductManager);
  $("#go-ai").addEventListener("click", (e) => generate(e));
  $("#language").addEventListener("change", renderGoHint);
  $("#pm-suggest").addEventListener("click", renderPmIdeas);
  $("#pm-close").addEventListener("click", () => $("#pm-dialog").close());
  $("#pm-new").addEventListener("click", () => { pm.id = null; renderPm(); $("#pm-product").focus(); });
  $("#pm-save").addEventListener("click", pmSave);
  $("#pm-use").addEventListener("click", pmUse);
  $("#pm-delete").addEventListener("click", pmDelete);
  $("#pm-form").addEventListener("submit", (e) => e.preventDefault());
  $("#chat-form").addEventListener("submit", (e) => { e.preventDefault(); sendChat($("#chat-input").value); });
  $("#chat-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendChat($("#chat-input").value); }
  });
  $("#chat-stop").addEventListener("click", stopChat);
  for (const b of document.querySelectorAll("#chat-suggestions .sugg")) b.addEventListener("click", () => sendChat(b.textContent));
  $("#history-all").addEventListener("click", () => { state.historyAll = true; renderHistory(); });
  $("#interview-btn").addEventListener("click", startInterview);
  $("#interview-add").addEventListener("click", addInterviewAnswers);
  $("#interview-close").addEventListener("click", () => { $("#interview-panel").hidden = true; });
  for (const id of ["product", "details", "persona", "pain", "unique", "proof", "objection"]) $(`#${id}`).addEventListener("input", renderStrength);

  $("#brand").addEventListener("change", (e) => {
    if (e.target.value === "__new") {
      e.target.value = state.activeBrandId;
      openBrandDialog(null);
      return;
    }
    state.activeBrandId = e.target.value;
    save(KEYS.activeBrand, state.activeBrandId);
  });
  $("#edit-brand").addEventListener("click", () => openBrandDialog(activeBrand()));
  $("#brand-form").addEventListener("submit", (e) => { e.preventDefault(); commitBrand(false); });
  $("#b-new").addEventListener("click", () => commitBrand(true));
  $("#b-cancel").addEventListener("click", () => $("#brand-dialog").close());
  $("#b-delete").addEventListener("click", async () => {
    const id = $("#brand-dialog").dataset.editing;
    state.brands = state.brands.filter((b) => b.id !== id);
    state.activeBrandId = state.brands[0].id;
    await save(KEYS.brands, state.brands);
    await save(KEYS.activeBrand, state.activeBrandId);
    renderBrands();
    $("#brand-dialog").close();
    toast(t("toast.brandDeleted"));
  });
}

boot();
