#!/usr/bin/env node
/*
 * Sözün tarixi – hər söz üçün ayrıca statik səhifə yaradır.
 *
 * İstifadə:  node tools/soz-sehifeleri.js <çıxış_qovluğu>
 *
 * 1) Saytın bütün fayllarını çıxış qovluğuna köçürür (.git, .github, tools xaric).
 * 2) data/*.json lüğət fayllarından hər baş söz üçün /soz/<söz>/index.html yaradır.
 * 3) Hərflər üzrə siyahı səhifələri (/soz/, /soz/herf/<hərf>/) yaradır.
 * 4) sitemap.xml faylını bütün səhifələrlə yenidən yazır.
 *
 * Lüğətlərin adları, cildləri və istinad mətnləri index.html-dəki DICTS
 * obyektindən götürülür, ona görə sayt dəyişəndə skripti dəyişmək lazım deyil.
 */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "_site"));
const SITE = "https://sozuntarixi.az";
const SKIP = new Set([".git", ".github", "tools", "_site", "node_modules"]);
if (path.relative(ROOT, OUT) === "") throw new Error("Çıxış qovluğu saytın özü ola bilməz");

/* ---------- 1. saytı köçür ---------- */
function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    if (SKIP.has(name)) continue;
    const s = path.join(src, name), d = path.join(dst, name);
    if (path.resolve(s) === OUT) continue;
    const st = fs.lstatSync(s);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
  }
}
fs.rmSync(OUT, { recursive: true, force: true });
copyDir(ROOT, OUT);
fs.rmSync(path.join(OUT, "soz"), { recursive: true, force: true });

/* ---------- 2. DICTS obyektini index.html-dən götür ---------- */
const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
function extractObject(src, marker) {
  const i = src.indexOf(marker);
  if (i < 0) throw new Error(marker + " tapılmadı");
  let k = i + marker.length, depth = 0, q = null;
  const start = k;
  for (; k < src.length; k++) {
    const c = src[k];
    if (q) { if (c === "\\") { k++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0) break; }
  }
  return src.slice(start, k + 1);
}
const DICTS = new Function("return " + extractObject(indexHtml, "var DICTS="))();
const ORDER = ["n", "o", "a", "c", "f", "h", "t"].filter((k) => DICTS[k]);
const DCOL = { n: "#1F4C7A", o: "#9B2C2C", h: "#1F5F55", t: "#8A6418", a: "#5B3F7E", c: "#7A3B2E", f: "#A33A6B" };

/* ---------- köməkçi funksiyalar ---------- */
const CYR = { "А": "A", "О": "O", "Е": "E", "а": "a", "о": "o", "е": "e", "С": "C", "с": "c", "Р": "P", "р": "p", "К": "K", "Х": "X", "х": "x", "М": "M", "Т": "T", "Н": "H", "В": "B", "у": "y" };
function fixCyr(s) { return s.replace(/[АОЕаоеСсРрКХхМТНВу]/g, (c) => CYR[c]); }
function azLower(s) { return fixCyr(s).replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase(); }
function azUpper1(s) { const c = s.charAt(0); return (c === "i" ? "İ" : c === "ı" ? "I" : c.toUpperCase()) + s.slice(1); }
function norm(s) {
  s = azLower(s).normalize("NFD").replace(/[̂́̀̇]/g, "").normalize("NFC");
  return s.replace(/[­’'`ʼʹ‘¹²³⁴⁵⁶⁷⁸⁹⁰“”"«»]/g, "").replace(/\s+/g, " ").trim();
}
function stripNum(s) { return s.replace(/\s*\((?:I|II|III|IV|V)\)\s*/g, " ").replace(/[¹²³⁴⁵⁶⁷⁸⁹⁰]/g, "").replace(/(\D)\d+$/, "$1").replace(/\s+/g, " ").trim(); }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }
function sup(h) { return h.replace(/(\D)(\d)$/, (m, a, d) => a + "¹²³⁴⁵⁶⁷⁸⁹".charAt(d - 1)); }
function pgs(p) { return p ? (p.length > 1 ? "s. " + p[0] + "–" + p[1] : "s. " + p[0]) : ""; }
const TR = { "ə": "e", "ı": "i", "ö": "o", "ü": "u", "ş": "sh", "ç": "ch", "ğ": "gh", "ŋ": "ng", "â": "a", "î": "i", "û": "u" };
function slugify(s) {
  s = norm(stripNum(s)).replace(/[əıöüşçğŋâîû]/g, (c) => TR[c]);
  s = s.normalize("NFD").replace(/[̀-ͯ]/g, "");
  return s.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "soz";
}
function plain(html) {
  return html.replace(/<br\s*\/?>/gi, " ").replace(/<\/p>/gi, " ").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/­/g, "").replace(/\s+/g, " ").trim();
}
function cut(s, n) { if (s.length <= n) return s; const t = s.slice(0, n); const i = t.lastIndexOf(" "); return (i > n * 0.6 ? t.slice(0, i) : t).replace(/[,;:–\-\s]+$/, "") + "…"; }

/* Azərbaycan əlifbası sırası */
const ALPHA = "a b c ç d e ə f g ğ h x ı i j k q l m n ŋ o ö p r s ş t u ü v y z".split(" ");
const RANK = {}; ALPHA.forEach((c, i) => (RANK[c] = i + 1));
function sortKey(s) { return Array.from(s).map((c) => String.fromCharCode(0x100 + (RANK[c] || (/[0-9]/.test(c) ? 0 : 60)))).join(""); }
function cmp(a, b) { const x = sortKey(a), y = sortKey(b); return x < y ? -1 : x > y ? 1 : 0; }
const LSLUG = { "a": "a", "b": "b", "c": "c", "ç": "ch", "d": "d", "e": "e", "ə": "ae", "f": "f", "g": "g", "ğ": "gh", "h": "h", "x": "x", "ı": "iy", "i": "i", "j": "j", "k": "k", "q": "q", "l": "l", "m": "m", "n": "n", "ŋ": "ng", "o": "o", "ö": "oe", "p": "p", "r": "r", "s": "s", "ş": "sh", "t": "t", "u": "u", "ü": "ue", "v": "v", "y": "y", "z": "z" };
function firstLetter(key) { const m = key.match(/[a-zçəğıöşüŋ]/); return m && LSLUG[m[0]] ? m[0] : null; }

/* ---------- 3. bütün maddələri oxu və baş sözlərə görə qruplaşdır ---------- */
const groups = new Map(); // norm açarı -> {key, items:[]}
let total = 0;
for (const dk of ORDER) {
  DICTS[dk].vols.forEach((v) => {
    const file = path.join(ROOT, v.file);
    if (!fs.existsSync(file)) return;
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    if (v.more) data.entries = data.entries.concat(JSON.parse(fs.readFileSync(path.join(ROOT, v.more), "utf8")).entries);
    (data.entries || []).forEach((e) => {
      if (!e || !e.h || !e.html) return;
      const first = String(e.h).split(" / ")[0];
      const key = norm(stripNum(first));
      if (!key || !/[a-zçəğıöşüŋ]/.test(key)) return;
      if (!groups.has(key)) groups.set(key, { key, items: [] });
      groups.get(key).items.push({ dk, vol: v.n, v, e });
      total++;
    });
  });
}
const list = Array.from(groups.values()).sort((a, b) => cmp(a.key, b.key));
const used = new Set();
list.forEach((g) => {
  let s = slugify(g.items[0].e.h.split(" / ")[0]), t = s, n = 2;
  while (used.has(t)) t = s + "-" + n++;
  used.add(t); g.slug = t;
  g.letter = firstLetter(g.key);
  g.items.sort((a, b) => ORDER.indexOf(a.dk) - ORDER.indexOf(b.dk) || a.vol - b.vol || a.e.id - b.e.id);
  const h = stripNum(fixCyr(g.items[0].e.h.split(" / ")[0])).replace(/^[“"«]|[”"»]$/g, "");
  g.disp = azUpper1(azLower(h));
});

/* ---------- 4. səhifə şablonu ---------- */
const GC = '<script data-goatcounter="https://sozuntarixi.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>';
const ICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%23102B4A'/%3E%3Ctext x='16' y='23' font-size='18' text-anchor='middle' fill='%23D4AF5A' font-family='serif'%3ES%3C/text%3E%3C/svg%3E";
function page({ url, title, desc, h1, crumbs, body, ld, ogType }) {
  return `<!doctype html>
<html lang="az"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="${ogType || "article"}"><meta property="og:url" content="${url}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${SITE}/og-image.jpg"><meta property="og:locale" content="az_AZ"><meta property="og:site_name" content="Sözün tarixi">
<link rel="icon" href="${ICON}">
<link rel="stylesheet" href="/soz/soz.css">
${ld ? '<script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, "\\u003c") + "</script>" : ""}
</head><body>
<header class="top"><div class="in"><a class="brand" href="/">Sözün <i>tarixi</i></a><nav><a href="/">Ana səhifə</a><a href="/soz/">Sözlər A–Z</a><a href="/#axtar">Axtarış</a></nav></div></header>
<main>
<p class="crumb">${crumbs.map((c) => (c[1] ? `<a href="${c[1]}">${esc(c[0])}</a>` : esc(c[0]))).join(" › ")}</p>
<h1>${h1}</h1>
${body}
</main>
<footer class="foot"><div class="in">© Xədicə Heydərova (Khadija Heydarova). Bütün hüquqlar qorunur. «Türk mənşəli arxaizmlər lüğəti»nin və «Cəfər Cabbarlının bədii dilinin izahlı lüğəti»nin müəllif hüququ AMEA Nəsimi adına Dilçilik İnstitutuna məxsusdur. · <a href="/">sozuntarixi.az</a></div></footer>
${GC}
</body></html>
`;
}
function citeOf(it) {
  const d = DICTS[it.dk], e = it.e;
  if (e.fix && d.vols[2]) return "Mənbə: " + d.cite(d.vols[2], e) + ", " + pgs(e.fix) + " («I və II cildlərdə olan səhvlərə düzəlişlər»). Maddə: " + esc(sup(e.h)) + ".";
  const v = it.v;
  return "Mənbə: " + d.cite(v, e) + (e.p ? ", " + pgs(e.p) : "") + ". Maddə: " + esc(sup(e.h)) + "." +
    (v.doi ? ' DOI: <a href="https://doi.org/' + v.doi + '" rel="noopener">' + v.doi + "</a>." : "") + (d.copy ? " " + d.copy : "");
}
function whereOf(it) {
  const v = it.v, p = it.e.fix || it.e.p;
  return [v.roman ? v.roman + " cild" : "", p ? pgs(p) : ""].filter(Boolean).join(", ");
}
const LETTER_NAMES = {}; ALPHA.forEach((c) => (LETTER_NAMES[c] = c === "i" ? "İ" : c === "ı" ? "I" : c.toUpperCase()));

/* Axtarış sistemləri üçün müəllif məlumatı (JSON-LD). Burada göstərilməyən lüğətlərin müəllifi X.Heydərovadır. */
const LD_XH = { "@type": "Person", "name": "Xədicə Heydərova", "alternateName": "Khadija Heydarova", "url": SITE + "/" };
const LD_INST = { "@type": "Organization", "name": "AMEA Nəsimi adına Dilçilik İnstitutu" };
const LD_WHO = {
  // Cabbarlı lüğəti: X.Heydərova məsul redaktordur, contributor – tərtibçilər
  c: {
    "editor": LD_XH,
    "contributor": ["İsmayıl Məmmədli", "Aydın Ələkbərli", "Nəriman Seyidəliyev", "Bəhruz Abdullayev", "Nigar Ağayeva"].map((n) => ({ "@type": "Person", "name": n })),
    "copyrightHolder": LD_INST
  },
  // Arxaizmlər lüğəti: elmi redaktor N.Məmmədli, contributor – tərtibçilər (X.Heydərova həm də layihənin rəhbəridir)
  a: {
    "editor": { "@type": "Person", "name": "Nadir Məmmədli" },
    "contributor": [{ "@type": "Role", "roleName": ["Layihənin rəhbəri", "Tərtibçi"], "contributor": LD_XH }].concat(["Teyyub Quliyev", "Reyhan Mədətova", "Aynur Paşayeva", "Vəfa Abdullayeva-Nəbiyeva", "Türkan Əsgərova", "Elnurə Abbasova", "Aynur Mahmud"].map((n) => ({ "@type": "Person", "name": n }))),
    "copyrightHolder": LD_INST
  }
};
/* ---------- 5. söz səhifələri ---------- */
const SOZ = path.join(OUT, "soz");
fs.mkdirSync(SOZ, { recursive: true });
fs.copyFileSync(path.join(__dirname, "soz.css"), path.join(SOZ, "soz.css"));
const urls = [];
list.forEach((g, i) => {
  const url = `${SITE}/soz/${g.slug}/`;
  const first = g.items[0];
  const dictNames = Array.from(new Set(g.items.map((it) => DICTS[it.dk].title)));
  const desc = cut(plain(first.e.html), 158);
  const arts = g.items.map((it) => {
    const d = DICTS[it.dk];
    return `<article class="entry" style="--dc:${DCOL[it.dk] || "#1F4C7A"}">
<p class="srcbar"><span class="srcdot"></span><span><b>${esc(d.title)}</b>${whereOf(it) ? " · " + whereOf(it) : ""}</span></p>
<div class="body">${it.e.html}</div>
<p class="cite">${citeOf(it)}</p>
<p class="acts"><a class="btn" href="/#${it.dk}${it.vol}-${it.e.id}">Lüğətdə aç →</a></p>
</article>`;
  }).join("\n");
  const prev = list[i - 1], next = list[i + 1];
  const nav = `<nav class="pn">${prev ? `<a href="/soz/${prev.slug}/">← ${esc(prev.disp)}</a>` : "<span></span>"}${g.letter ? `<a href="/soz/herf/${LSLUG[g.letter]}/">${LETTER_NAMES[g.letter]} hərfi</a>` : ""}${next ? `<a href="/soz/${next.slug}/">${esc(next.disp)} →</a>` : "<span></span>"}</nav>`;
  const intro = `<p class="lead">«${esc(g.disp)}» sözü ${dictNames.length > 1 ? "bu lüğətlərdə izah olunur" : "bu lüğətdə izah olunur"}: ${dictNames.map((n) => "«" + esc(n) + "»").join(", ")}.</p>`;
  const crumbs = [["Sözün tarixi", "/"], ["Sözlər", "/soz/"]];
  if (g.letter) crumbs.push([LETTER_NAMES[g.letter], `/soz/herf/${LSLUG[g.letter]}/`]);
  crumbs.push([g.disp, null]);
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "DefinedTerm", "name": g.disp, "description": desc, "url": url, "inLanguage": "az",
        "inDefinedTermSet": Array.from(new Set(g.items.map((it) => it.dk))).map((dk) => ({ "@type": "DefinedTermSet", "name": DICTS[dk].title, ...(LD_WHO[dk] || { "author": LD_XH }) })) },
      { "@type": "BreadcrumbList", "itemListElement": crumbs.map((c, k) => ({ "@type": "ListItem", "position": k + 1, "name": c[0], ...(c[1] ? { "item": SITE + c[1] } : { "item": url }) })) }
    ]
  };
  const html = page({ url, title: `${g.disp} – sözün mənası və izahı · Sözün tarixi`, desc, h1: esc(g.disp), crumbs, body: intro + "\n" + arts + "\n" + nav, ld });
  const dir = path.join(SOZ, g.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), html);
  urls.push(url);
});

/* ---------- 6. hərf səhifələri və /soz/ ---------- */
const byLetter = {};
list.forEach((g) => { if (g.letter) (byLetter[g.letter] = byLetter[g.letter] || []).push(g); });
const letters = ALPHA.filter((c) => byLetter[c]);
const letterBar = '<p class="letters">' + letters.map((c) => `<a href="/soz/herf/${LSLUG[c]}/">${LETTER_NAMES[c]}</a>`).join(" ") + "</p>";
letters.forEach((c) => {
  const url = `${SITE}/soz/herf/${LSLUG[c]}/`;
  const items = byLetter[c];
  const body = letterBar + `<p class="lead">${items.length} söz. Sözün üzərinə basın – onun izahı açılacaq.</p><ul class="words">` +
    items.map((g) => `<li><a href="/soz/${g.slug}/">${esc(g.disp)}</a></li>`).join("") + "</ul>";
  const html = page({ url, title: `${LETTER_NAMES[c]} hərfi ilə başlayan sözlər · Sözün tarixi`, desc: `${LETTER_NAMES[c]} hərfi ilə başlayan ${items.length} sözün izahı – Xədicə Heydərovanın lüğətləri: Nəsimi lüğəti, onomastik lüğət, arxaizmlər lüğəti, Cabbarlı lüğəti və başqaları.`, h1: `${LETTER_NAMES[c]} hərfi`, crumbs: [["Sözün tarixi", "/"], ["Sözlər", "/soz/"], [LETTER_NAMES[c], null]], body, ogType: "website" });
  const dir = path.join(SOZ, "herf", LSLUG[c]);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), html);
  urls.push(url);
});
{
  const url = `${SITE}/soz/`;
  const body = `<p class="lead">«Sözün tarixi» platformasındakı lüğətlərin bütün baş sözləri – ${list.length.toLocaleString("az")} söz, ${total.toLocaleString("az")} lüğət maddəsi. Hərfi seçin.</p>` + letterBar +
    '<ul class="dicts">' + ORDER.map((dk) => `<li><b>${esc(DICTS[dk].title)}</b>${DICTS[dk].sub ? " (" + esc(DICTS[dk].sub) + ")" : ""}</li>`).join("") + "</ul>";
  fs.writeFileSync(path.join(SOZ, "index.html"), page({ url, title: "Sözlər A–Z · Sözün tarixi · Xədicə Heydərova", desc: "Xədicə Heydərovanın lüğətlərindəki bütün sözlər əlifba sırası ilə: Nəsimi lüğəti, onomastik lüğət, türk mənşəli arxaizmlər lüğəti, Cabbarlı lüğəti, Heydər Əliyevin siyasi dilinin lüğəti.", h1: "Sözlər A–Z", crumbs: [["Sözün tarixi", "/"], ["Sözlər", null]], body, ogType: "website" }));
  urls.unshift(url);
}

/* ---------- 7. sitemap.xml ---------- */
const today = new Date().toISOString().slice(0, 10);
const main = ["/", "/nesimi-lugeti/", "/onomastik-lugeti/", "/heyder-aliyev-lugeti/", "/arxaizmler-lugeti/", "/cabbarli-lugeti/", "/musfiq-lugeti/", "/leksikoqrafiya-terminleri/", "/monoqrafiya/umumislek/", "/monoqrafiya/qedim/", "/monoqrafiya/omonimler/"]
  .filter((p) => fs.existsSync(path.join(ROOT, p, "index.html")));
const all = main.map((p) => SITE + p).concat(urls);
fs.writeFileSync(path.join(OUT, "sitemap.xml"),
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  all.map((u) => `  <url><loc>${u}</loc><lastmod>${today}</lastmod></url>`).join("\n") + "\n</urlset>\n");

console.log(`Söz səhifələri: ${list.length}, maddələr: ${total}, hərflər: ${letters.length}, sitemap: ${all.length} ünvan → ${OUT}`);
