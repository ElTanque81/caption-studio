/**
 * Caption Studio's free quick draft: copy for every platform built from the
 * seller's own brief with templates, on the device, with no AI call.
 * The seller's words are used as they typed them; the templates only add
 * structure (hook, body, call to action), platform format and length.
 * Also: hashtag suggestions from the brief, without AI.
 */

// Copy languages with templates.
export const QUICK_LANGS = ["English", "Deutsch", "中文", "Русский", "हिन्दी", "Español", "Français", "Italiano", "Português"];
export const hasQuick = (lang) => QUICK_LANGS.includes(lang);

const strip = (s) => String(s || "").trim().replace(/[.!?。！？…]+$/u, "");
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const low = (s) => (s && !/^[A-ZÄÖÜ]{2}/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

// Sentence building blocks per language. {x} = the seller's own phrase.
const P = {
  English: {
    end: ".", sep: " ",
    hook: {
      pain: (b) => `${cap(strip(b.pain))}? Not with ${b.product}.`,
      unique: (b) => `What makes ${b.product} different: ${low(strip(b.unique))}.`,
      persona: (b) => `Made for ${low(strip(b.persona))}: ${b.product}.`,
      proof: (b) => `${cap(strip(b.proof))}. That's ${b.product}.`,
      objection: (b) => `${cap(strip(b.objection))}.`,
      facts: (b) => `Meet ${b.product}: ${low(strip(b.details))}.`,
    },
    line: {
      facts: (b) => `${cap(strip(b.details))}.`,
      unique: (b) => `${cap(strip(b.unique))}.`,
      proof: (b) => `${cap(strip(b.proof))}.`,
      persona: (b) => `Made for ${low(strip(b.persona))}.`,
      pain: (b) => `No more: ${low(strip(b.pain))}.`,
      objection: (b) => `${cap(strip(b.objection))}.`,
    },
    why: "Why we made it",
    cta: { shop: "Add it to your cart today.", social: "Link in bio.", linkedin: "More in the comments.", x: "Link in bio." },
  },
  Deutsch: {
    end: ".", sep: " ",
    hook: {
      pain: (b) => `${cap(strip(b.pain))}? Nicht mit ${b.product}.`,
      unique: (b) => `Das ist anders an ${b.product}: ${strip(b.unique)}.`,
      persona: (b) => `Gemacht für ${strip(b.persona)}: ${b.product}.`,
      proof: (b) => `${cap(strip(b.proof))}. Das ist ${b.product}.`,
      objection: (b) => `${cap(strip(b.objection))}.`,
      facts: (b) => `Das ist ${b.product}: ${strip(b.details)}.`,
    },
    line: {
      facts: (b) => `${cap(strip(b.details))}.`,
      unique: (b) => `${cap(strip(b.unique))}.`,
      proof: (b) => `${cap(strip(b.proof))}.`,
      persona: (b) => `Gemacht für ${strip(b.persona)}.`,
      pain: (b) => `Schluss damit: ${strip(b.pain)}.`,
      objection: (b) => `${cap(strip(b.objection))}.`,
    },
    why: "Warum wir es gemacht haben",
    cta: { shop: "Jetzt in den Warenkorb legen.", social: "Link in der Bio.", linkedin: "Mehr in den Kommentaren.", x: "Link in der Bio." },
  },
  "中文": {
    end: "。", sep: "",
    hook: {
      pain: (b) => `${strip(b.pain)}？有了${b.product}就不会了。`,
      unique: (b) => `${b.product}的不同之处：${strip(b.unique)}。`,
      persona: (b) => `专为${strip(b.persona)}打造：${b.product}。`,
      proof: (b) => `${strip(b.proof)}。这就是${b.product}。`,
      objection: (b) => `${strip(b.objection)}。`,
      facts: (b) => `认识一下${b.product}：${strip(b.details)}。`,
    },
    line: {
      facts: (b) => `${strip(b.details)}。`,
      unique: (b) => `${strip(b.unique)}。`,
      proof: (b) => `${strip(b.proof)}。`,
      persona: (b) => `专为${strip(b.persona)}打造。`,
      pain: (b) => `告别${strip(b.pain)}。`,
      objection: (b) => `${strip(b.objection)}。`,
    },
    why: "我们为什么做它",
    cta: { shop: "今天就加入购物车。", social: "链接在主页。", linkedin: "更多内容见评论区。", x: "链接在主页。" },
  },
  "Русский": {
    end: ".", sep: " ",
    hook: {
      pain: (b) => `${cap(strip(b.pain))}? Только не с ${b.product}.`,
      unique: (b) => `Чем отличается ${b.product}: ${low(strip(b.unique))}.`,
      persona: (b) => `Создано для тех, кто: ${low(strip(b.persona))}. ${b.product}.`,
      proof: (b) => `${cap(strip(b.proof))}. Это ${b.product}.`,
      objection: (b) => `${cap(strip(b.objection))}.`,
      facts: (b) => `Знакомьтесь: ${b.product}. ${cap(strip(b.details))}.`,
    },
    line: {
      facts: (b) => `${cap(strip(b.details))}.`,
      unique: (b) => `${cap(strip(b.unique))}.`,
      proof: (b) => `${cap(strip(b.proof))}.`,
      persona: (b) => `Для тех, кто: ${low(strip(b.persona))}.`,
      pain: (b) => `Больше никаких проблем: ${low(strip(b.pain))}.`,
      objection: (b) => `${cap(strip(b.objection))}.`,
    },
    why: "Почему мы это сделали",
    cta: { shop: "Добавьте в корзину сегодня.", social: "Ссылка в профиле.", linkedin: "Подробнее в комментариях.", x: "Ссылка в профиле." },
  },
  "हिन्दी": {
    end: "।", sep: " ",
    hook: {
      pain: (b) => `${strip(b.pain)}? ${b.product} के साथ नहीं।`,
      unique: (b) => `${b.product} को क्या अलग बनाता है: ${strip(b.unique)}।`,
      persona: (b) => `${strip(b.persona)} के लिए बना: ${b.product}।`,
      proof: (b) => `${strip(b.proof)}। यही है ${b.product}।`,
      objection: (b) => `${strip(b.objection)}।`,
      facts: (b) => `मिलिए ${b.product} से: ${strip(b.details)}।`,
    },
    line: {
      facts: (b) => `${strip(b.details)}।`,
      unique: (b) => `${strip(b.unique)}।`,
      proof: (b) => `${strip(b.proof)}।`,
      persona: (b) => `${strip(b.persona)} के लिए बना।`,
      pain: (b) => `अब और नहीं: ${strip(b.pain)}।`,
      objection: (b) => `${strip(b.objection)}।`,
    },
    why: "हमने इसे क्यों बनाया",
    cta: { shop: "आज ही कार्ट में जोड़ें।", social: "लिंक बायो में है।", linkedin: "ज़्यादा जानकारी कमेंट्स में।", x: "लिंक बायो में है।" },
  },
  "Español": {
    end: ".", sep: " ",
    hook: {
      pain: (b) => `¿${cap(strip(b.pain))}? Con ${b.product}, no.`,
      unique: (b) => `Lo que hace diferente a ${b.product}: ${low(strip(b.unique))}.`,
      persona: (b) => `Pensado para ${low(strip(b.persona))}: ${b.product}.`,
      proof: (b) => `${cap(strip(b.proof))}. Así es ${b.product}.`,
      objection: (b) => `${cap(strip(b.objection))}.`,
      facts: (b) => `Te presentamos ${b.product}: ${low(strip(b.details))}.`,
    },
    line: {
      facts: (b) => `${cap(strip(b.details))}.`,
      unique: (b) => `${cap(strip(b.unique))}.`,
      proof: (b) => `${cap(strip(b.proof))}.`,
      persona: (b) => `Pensado para ${low(strip(b.persona))}.`,
      pain: (b) => `Se acabó: ${low(strip(b.pain))}.`,
      objection: (b) => `${cap(strip(b.objection))}.`,
    },
    why: "Por qué lo hicimos",
    cta: { shop: "Añádelo hoy a tu carrito.", social: "Enlace en la bio.", linkedin: "Más en los comentarios.", x: "Enlace en la bio." },
  },
  "Français": {
    end: ".", sep: " ",
    hook: {
      pain: (b) => `${cap(strip(b.pain))} ? Pas avec ${b.product}.`,
      unique: (b) => `Ce qui rend ${b.product} différent : ${low(strip(b.unique))}.`,
      persona: (b) => `Pensé pour ${low(strip(b.persona))} : ${b.product}.`,
      proof: (b) => `${cap(strip(b.proof))}. C'est ça, ${b.product}.`,
      objection: (b) => `${cap(strip(b.objection))}.`,
      facts: (b) => `Voici ${b.product} : ${low(strip(b.details))}.`,
    },
    line: {
      facts: (b) => `${cap(strip(b.details))}.`,
      unique: (b) => `${cap(strip(b.unique))}.`,
      proof: (b) => `${cap(strip(b.proof))}.`,
      persona: (b) => `Pensé pour ${low(strip(b.persona))}.`,
      pain: (b) => `Fini : ${low(strip(b.pain))}.`,
      objection: (b) => `${cap(strip(b.objection))}.`,
    },
    why: "Pourquoi nous l'avons fait",
    cta: { shop: "Ajoutez-le à votre panier dès aujourd'hui.", social: "Lien en bio.", linkedin: "Plus de détails en commentaire.", x: "Lien en bio." },
  },
  "Italiano": {
    end: ".", sep: " ",
    hook: {
      pain: (b) => `${cap(strip(b.pain))}? Non con ${b.product}.`,
      unique: (b) => `Cosa rende diverso ${b.product}: ${low(strip(b.unique))}.`,
      persona: (b) => `Pensato per ${low(strip(b.persona))}: ${b.product}.`,
      proof: (b) => `${cap(strip(b.proof))}. Questo è ${b.product}.`,
      objection: (b) => `${cap(strip(b.objection))}.`,
      facts: (b) => `Ecco ${b.product}: ${low(strip(b.details))}.`,
    },
    line: {
      facts: (b) => `${cap(strip(b.details))}.`,
      unique: (b) => `${cap(strip(b.unique))}.`,
      proof: (b) => `${cap(strip(b.proof))}.`,
      persona: (b) => `Pensato per ${low(strip(b.persona))}.`,
      pain: (b) => `Basta con questo: ${low(strip(b.pain))}.`,
      objection: (b) => `${cap(strip(b.objection))}.`,
    },
    why: "Perché l'abbiamo creato",
    cta: { shop: "Aggiungilo al carrello oggi.", social: "Link in bio.", linkedin: "Maggiori dettagli nei commenti.", x: "Link in bio." },
  },
  "Português": {
    end: ".", sep: " ",
    hook: {
      pain: (b) => `${cap(strip(b.pain))}? Com ${b.product}, não.`,
      unique: (b) => `O que torna ${b.product} diferente: ${low(strip(b.unique))}.`,
      persona: (b) => `Feito para ${low(strip(b.persona))}: ${b.product}.`,
      proof: (b) => `${cap(strip(b.proof))}. Isso é ${b.product}.`,
      objection: (b) => `${cap(strip(b.objection))}.`,
      facts: (b) => `Conheça ${b.product}: ${low(strip(b.details))}.`,
    },
    line: {
      facts: (b) => `${cap(strip(b.details))}.`,
      unique: (b) => `${cap(strip(b.unique))}.`,
      proof: (b) => `${cap(strip(b.proof))}.`,
      persona: (b) => `Feito para ${low(strip(b.persona))}.`,
      pain: (b) => `Chega disso: ${low(strip(b.pain))}.`,
      objection: (b) => `${cap(strip(b.objection))}.`,
    },
    why: "Por que o criamos",
    cta: { shop: "Adicione ao carrinho hoje.", social: "Link na bio.", linkedin: "Mais detalhes nos comentários.", x: "Link na bio." },
  },
};

const FIELD = { facts: "details" };
const filled = (b, k) => !!strip(b[FIELD[k] || k]);
const charLen = (s) => [...String(s)].length;

// Points in a useful order for the body, starting after the angle's own point.
function bodyPoints(b, lead) {
  return ["facts", "unique", "proof", "persona", "objection", "pain"].filter((k) => k !== lead && filled(b, k));
}

function ctaFor(b, L, kind) {
  const own = strip(b.cta);
  return own ? `${cap(own)}${L.end}` : L.cta[kind];
}

// Join parts with blank lines, dropping body parts from the end until it fits.
function fit(head, body, tail, limit, join = "\n\n") {
  const parts = [head, ...body, tail].filter(Boolean);
  while (charLen(parts.join(join)) > limit && parts.length > 2) parts.splice(parts.length - 2, 1);
  let out = parts.join(join);
  if (charLen(out) > limit) out = [...out].slice(0, limit - 1).join("").replace(/\s+\S*$/, "") + "…";
  return out;
}

/* ------------------------------------------------------------ hashtags */

const STOP = new Set(("the and with for you your this that from into made our are its not but all any per inch cm mm ml kg " +
  "der die das und mit für von aus ein eine einen ist sind nicht auch auf dem den des zum zur " +
  "los las del con para por una uno les des avec pour une dans della delle con per uno una dos das com para uma " +
  "и в с на для из не это как по").split(" "));

/** Hashtag ideas from the product name, facts and difference (no AI). */
export function hashtagIdeas(b, max = 12) {
  const words = (s) => (String(s || "").toLowerCase().match(/\p{L}[\p{L}\p{N}]*/gu) || []);
  const out = [];
  const add = (h) => { h = h.replace(/[^\p{L}\p{N}_]/gu, ""); if (h.length >= 3 && h.length <= 30 && !out.some((x) => x.toLowerCase() === h.toLowerCase())) out.push(h); };
  const nameWords = words(b.product).filter((w) => !STOP.has(w));
  // Han, kana, Hangul: the name itself is the tag.
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(b.product)) add(String(b.product).replace(/\s+/g, ""));
  if (nameWords.length > 1) add(nameWords.map(cap).join(""));
  for (const w of nameWords) if (w.length >= 4) add(w);
  for (const w of [...words(b.details), ...words(b.unique)]) if (w.length >= 5 && !STOP.has(w) && !/^\d/.test(w)) add(w);
  if (/[\p{Script=Han}]/u.test(`${b.details}${b.unique}`)) {
    for (const seg of `${b.details}，${b.unique}`.split(/[，,、；;。\s]+/)) if (seg.length >= 2 && seg.length <= 8) add(seg);
  }
  return out.slice(0, max);
}

/* --------------------------------------------------------------- drafts */

/**
 * Copy for one platform, one variant per angle, from templates.
 * angles: [{ id, points: [field] }] — the lead point decides the hook.
 * Returns [{ angle, text, hashtags, uses: [field] }].
 */
export function quickVariants(b, platform, angles, savedTags = []) {
  const L = P[b.language];
  if (!L) return [];
  const tags = [...savedTags, ...hashtagIdeas(b, 20)].filter((h, i, a) => a.indexOf(h) === i);
  return angles.map((a, i) => {
    const lead = filled(b, a.points?.[0]) ? a.points[0] : "facts";
    const hook = filled(b, lead) || lead === "facts" ? L.hook[lead](b.details ? b : { ...b, details: b.product }) : `${b.product}${L.end}`;
    const body = bodyPoints(b, lead).map((k) => L.line[k](b));
    const used = [lead, ...bodyPoints(b, lead)].filter((k) => filled(b, k));
    // Rotate the body so variants differ even with few points.
    const rot = body.length ? i % body.length : 0;
    const bodyR = [...body.slice(rot), ...body.slice(0, rot)];
    let text;
    // Saved hashtags first; the ideas rotate so variants differ.
    const fixed = savedTags.slice(0, platform.hashtags);
    const ideas = tags.filter((x) => !fixed.includes(x));
    const off = ideas.length > platform.hashtags ? (i * 2) % ideas.length : 0;
    const h = platform.hashtags ? [...fixed, ...ideas.slice(off), ...ideas.slice(0, off)].slice(0, platform.hashtags) : [];
    const room = platform.limit - (h.length ? charLen(h.map((x) => "#" + x).join(" ")) + 2 : 0);
    switch (platform.id) {
      case "shop": {
        const bullets = bodyR.slice(0, 5).map((s) => `• ${s}`);
        text = fit(`${b.product}\n\n${hook}`, [bullets.join("\n")], ctaFor(b, L, "shop"), room);
        break;
      }
      case "x":
        text = fit(hook, bodyR.slice(0, 1), ctaFor(b, L, "x"), Math.min(room, 270 - (h.length ? charLen(h.map((x) => "#" + x).join(" ")) + 2 : 0)), L.sep || " ");
        break;
      case "tiktok":
        text = fit(hook, bodyR.slice(0, 1), ctaFor(b, L, "social"), room, "\n");
        break;
      case "pinterest":
        text = fit(`${b.product}${b.details ? ` – ${strip(b.details)}` : ""}${L.end}`, bodyR.filter((s) => s !== L.line.facts(b)).slice(0, 2), ctaFor(b, L, "social"), room, L.sep || " ");
        break;
      case "linkedin": {
        const why = filled(b, "unique") && lead !== "unique" ? `${L.why}: ${low(strip(b.unique))}${L.end}` : "";
        text = fit(hook, [why, ...bodyR.filter((s) => s !== L.line.unique(b)).slice(0, 2)].filter(Boolean), ctaFor(b, L, "linkedin"), room);
        break;
      }
      default: // instagram and anything else
        text = fit(hook, bodyR.slice(0, 3), ctaFor(b, L, "social"), room);
    }
    return { angle: a.id, text, hashtags: h, uses: used.filter((k) => text.includes(strip(b[FIELD[k] || k]).slice(0, 12))).map((k) => k) };
  });
}
