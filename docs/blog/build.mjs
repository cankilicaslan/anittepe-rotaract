// Blog sayfalarını üretir: node docs/blog/build.mjs (depo kökünden ya da site/ içinden)
// Üretilenler: blog/index.html, blog/<slug>.html, en/blog/index.html, en/blog/<slug>.html,
// anasayfadaki Blog bölümü (<!-- BLOG:START --> … <!-- BLOG:END -->) ve sitemap.xml'deki blog adresleri.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { POSTS, SOURCES } from "./posts.mjs";
import { IMAGES } from "./images.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SITE = "https://anitteperotaract.org";
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const MONTHS = { tr: ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"], en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] };
const fmtDate = (iso, l) => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[l][m - 1]} ${y}`; };
for (const p of POSTS) { const f = `/assets/blog/${p.slug}`; if (p.hero === true || (!p.hero && fs.existsSync(path.join(ROOT, f + ".webp")))) { p.hero = f + ".webp"; p.og = p.og || f + ".jpg"; } }
// Yazı içi görseller (images.mjs): ilgili h2 bölümünün sonuna eklenir
for (const p of POSTS) for (const l of ["tr", "en"]) for (const [at, src, alt, cap] of (IMAGES[p.slug] || {})[l] || []) {
  const body = p[l].body, h2 = body.map((x, i) => x[0] === "h2" ? i : -1).filter(i => i >= 0);
  if (at === -1) { body.splice(h2[0] ?? body.length, 0, ["img", src, alt, cap]); continue; }
  const start = typeof at === "number" ? h2[at] : body.findIndex(x => x[0] === "h2" && x[1] === at);
  if (start == null || start < 0) throw new Error(`görsel yeri bulunamadı: ${p.slug} ${l} ${at}`);
  let end = body.findIndex((x, i) => i > start && x[0] === "h2"); if (end < 0) end = body.length;
  body.splice(end, 0, ["img", src, alt, cap]);
}
const posts = [...POSTS].sort((a, b) => b.date.localeCompare(a.date));
// Görsel boyutları (width/height yerleşim kaymasını önler): JPEG, PNG ve WebP başlıklarından okunur
function imgSize(file) {
  const b = fs.readFileSync(file);
  if (b[0] === 0x89) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.toString("ascii", 0, 4) === "RIFF") {
    const t = b.toString("ascii", 12, 16);
    if (t === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (t === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (t === "VP8L") { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)]; }
  }
  for (let i = 2; i < b.length;) { const m = b[i + 1], len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + len; }
  return [1200, 630];
}
const IMG_SIZE = {};
const LOGO = imgSize(path.join(ROOT, "assets/logo-cranberry.webp"));
const allImgs = POSTS.flatMap(p => [p.hero, ...["tr", "en"].flatMap(l => (p[l].body || []).filter(x => x[0] === "img").map(x => x[1]))]).filter(Boolean);
for (const src of allImgs) { const f = path.join(ROOT, src); if (!fs.existsSync(f)) throw new Error("görsel yok: " + src); IMG_SIZE[src] = imgSize(f); }
const T = {
  tr: { home: "Anasayfa", blog: "Blog", other: "EN", otherHref: "/en/blog/", title: "Rotaract Blogu: Rotaract nedir, üyelik, projeler ve Rotary", h1: "Rotaract ve Rotary rehberi", lead: "Rotaract nedir, kimler üye olabilir, Rotaract kulüpleri ne yapar? Rotary International ve My Rotary kaynaklı yazılar, rehberler ve Ankara Anıttepe Rotaract’ın kendi hikâyeleri.", all: "Tümü", read: "dk okuma", source: "Kaynak", back: "‹ Tüm yazılar", more: "Diğer yazılar", readMore: "Devamını oku", allPosts: "Tüm yazılar →", kicker: "Blog", secTitle: "Rotary ve Rotaract’tan yazılar", note: "Bu yazı, kaynaktaki bilgilerden Türkçe olarak derlenmiştir.", tldr: "Kısaca", toc: "Bu yazıda", faq: "Sık sorulan sorular", refs: "Kaynaklar", updated: "güncellendi", lang: "tr", locale: "tr_TR", base: "/blog/", homeHref: "/", desc: "Rotaract nedir, yaş sınırı ve üyelik şartları, Rotary ile farkı, Interact ve proje örnekleri: Anıttepe Rotaract’tan kaynaklı Rotaract rehberleri." },
  en: { home: "Home", blog: "Blog", other: "TR", otherHref: "/blog/", title: "Rotaract Blog: Rotaract, membership, projects, Rotary", h1: "A guide to Rotaract and Rotary", lead: "What is Rotaract, who can join and what do Rotaract clubs do? Guides and articles from Rotary International, My Rotary and Ankara Anıttepe Rotaract.", all: "All", read: "min read", source: "Source", back: "‹ All posts", more: "More posts", readMore: "Read more", allPosts: "All posts →", kicker: "Blog", secTitle: "Stories from Rotary and Rotaract", note: "This article is compiled from information on the source page.", tldr: "In short", toc: "In this article", faq: "Frequently asked questions", refs: "Sources", updated: "updated", lang: "en", locale: "en_US", base: "/en/blog/", homeHref: "/en/", desc: "What is Rotaract, age limit, Rotary vs Rotaract, Interact and project examples: sourced Rotaract guides from Ankara Anıttepe Rotaract Club." },
};
const chip = (s, l) => `<span class="src-chip" style="--c:${SOURCES[s].color}">${esc(SOURCES[s][l])}</span>`;

const CSS = `
:root{--cran:#D41367;--cran-deep:#A30C4D;--cran-soft:#FCE6EF;--gold:#F7A81B;--ink:#1E1420;--muted:#6E5F69;--line:#EFE3E9;--bg-2:#FBF6F8;
  --f:"Open Sans","Segoe UI",system-ui,-apple-system,sans-serif;--gl:max(16px,env(safe-area-inset-left,0px));--gr:max(16px,env(safe-area-inset-right,0px));color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:#fff;color:var(--ink);font-family:var(--f);font-size:17px;line-height:1.65;-webkit-font-smoothing:antialiased;min-height:100vh;display:flex;flex-direction:column}
a{color:inherit}
:focus-visible{outline:3px solid var(--gold);outline-offset:3px;border-radius:6px}
.wrap{width:100%;max-width:1100px;margin:0 auto;padding-left:var(--gl);padding-right:var(--gr)}
.narrow{max-width:760px}
.hdr{background:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:10}
.hdr .wrap{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:64px}
.lg{position:relative;aspect-ratio:1330/470;overflow:hidden;display:block;width:150px}
.lg img{position:absolute;max-width:none;width:150.38%;left:-38.72%;top:-6.38%;height:auto}
.hdr nav{display:flex;align-items:center;gap:6px}
.hdr nav a{font-weight:600;font-size:.95rem;text-decoration:none;color:var(--cran-deep);padding:10px 12px;border-radius:999px;min-height:44px;display:inline-flex;align-items:center}
.hdr nav a:hover{background:var(--cran-soft)}
.hdr nav a[aria-current=page]{background:var(--cran-soft)}
main{flex:1;padding:44px 0 72px}
.kicker{color:var(--cran);font-weight:700;font-size:.95rem}
h1{font-size:clamp(2rem,5vw,3rem);line-height:1.1;font-weight:800;letter-spacing:-.025em;margin:6px 0 12px;text-wrap:balance}
.lead{color:var(--muted);max-width:680px;margin:0}
.filters{display:flex;flex-wrap:wrap;gap:8px;margin:28px 0 8px}
.filters button{font:600 .9rem var(--f);border:1px solid var(--line);background:#fff;color:var(--ink);border-radius:999px;padding:9px 16px;min-height:44px;cursor:pointer}
.filters button[aria-pressed=true]{background:var(--ink);color:#fff;border-color:var(--ink)}
.cards{list-style:none;padding:0;margin:20px 0 0;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:22px}
.card a{display:flex;flex-direction:column;gap:10px;height:100%;padding:24px;border-radius:20px;border:1px solid var(--line);background:#fff;text-decoration:none;transition:transform .25s cubic-bezier(.2,.8,.2,1),box-shadow .25s}
.card a:hover{transform:translateY(-3px);box-shadow:0 14px 34px -18px rgba(80,0,35,.35)}
.card h2,.card h3{font-size:1.2rem;line-height:1.3;margin:0;letter-spacing:-.01em}
.card p{margin:0;color:var(--muted);font-size:.96rem}
.card .meta{margin-top:auto;font-size:.84rem;color:var(--muted)}
.src-chip{align-self:flex-start;display:inline-flex;align-items:center;gap:6px;font-size:.78rem;font-weight:700;color:var(--c);background:color-mix(in srgb,var(--c) 10%,#fff);border-radius:999px;padding:4px 11px}
.src-chip::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--c)}
article .meta{color:var(--muted);font-size:.9rem;margin:0 0 28px}
.back{display:inline-flex;font-weight:600;font-size:.95rem;text-decoration:none;color:var(--cran-deep);margin-bottom:20px;min-height:44px;align-items:center}
.prose h2{font-size:1.35rem;line-height:1.3;margin:36px 0 10px;letter-spacing:-.01em}
.prose p{margin:0 0 16px}
.prose ul,.prose ol{margin:0 0 18px;padding-left:22px}
.prose li{margin:0 0 8px}
.prose blockquote{margin:28px 0;padding:18px 22px;border-left:4px solid var(--cran);background:var(--bg-2);border-radius:0 16px 16px 0;font-size:1.12rem;font-style:italic}
.prose blockquote cite{display:block;margin-top:8px;font-size:.9rem;font-style:normal;color:var(--muted)}
.fourway{margin:24px 0;padding:24px;border-radius:20px;background:linear-gradient(135deg,#17458F,#0067C8);color:#fff}
.fourway p{margin:0 0 12px;font-weight:600;opacity:.9}
.fourway ol{margin:0;padding-left:24px;font-size:1.12rem;font-weight:700}
.fourway li{margin:6px 0}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:4px 0 18px}
.chips span{background:var(--cran-soft);color:var(--cran-deep);font-weight:700;border-radius:999px;padding:8px 16px}
.steps{list-style:none;padding:0;margin:8px 0 20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;counter-reset:s}
.steps li{counter-increment:s;background:var(--bg-2);border:1px solid var(--line);border-radius:16px;padding:14px;font-weight:700}
.steps li::before{content:counter(s);display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--cran);color:#fff;font-size:.85rem;margin-bottom:8px}
.source{margin:36px 0 0;padding:18px 20px;border-radius:16px;border:1px solid var(--line);background:var(--bg-2);font-size:.92rem}
.source b{display:block;margin-bottom:4px}
.source a{color:var(--cran-deep);font-weight:600;word-break:break-word}
.source small{display:block;color:var(--muted);margin-top:6px}
.btn{display:inline-flex;align-items:center;gap:8px;font:700 1rem var(--f);padding:12px 22px;border-radius:999px;text-decoration:none;background:var(--cran);color:#fff;margin-top:24px;min-height:48px}
.btn:hover{background:var(--cran-deep)}
.more{margin-top:56px}
.crumbs{font-size:.9rem;color:var(--muted);margin-bottom:18px}.crumbs a{color:var(--cran-deep);font-weight:600;text-decoration:none;display:inline-flex;min-height:44px;align-items:center}
figure{margin:28px 0}figure img{display:block;max-width:100%;max-height:560px;width:auto;margin:0 auto;height:auto;object-fit:contain;border-radius:18px;background:var(--bg-2)}figcaption{font-size:.88rem;color:var(--muted);margin-top:8px}
.hero{margin:6px 0 26px}.hero img{border-radius:22px;width:100%}
.tldr{margin:0 0 26px;padding:18px 22px;border-radius:18px;background:var(--cran-soft);border:1px solid #F6C9DC}.tldr b{color:var(--cran-deep)}.tldr p{margin:4px 0 0}
.toc{margin:0 0 28px;padding:18px 22px;border-radius:18px;border:1px solid var(--line)}.toc ol{margin:8px 0 0;padding-left:20px}.toc li{margin:4px 0}.toc a{color:var(--cran-deep);font-weight:600;text-decoration:none}.toc a:hover{text-decoration:underline}
.prose a{color:var(--cran-deep);font-weight:600;text-underline-offset:3px}
.prose h2{scroll-margin-top:84px}.prose h3{font-size:1.1rem;margin:24px 0 8px}
.note{padding:14px 18px;border-radius:14px;background:#FFF6E3;border:1px solid #F7DCA0}
.tblw{overflow-x:auto;margin:0 0 20px;border:1px solid var(--line);border-radius:16px}.tblw table{border-collapse:collapse;width:100%;min-width:480px;font-size:.95rem}.tblw th,.tblw td{text-align:left;padding:12px 14px;border-bottom:1px solid var(--line);vertical-align:top}.tblw thead th{background:var(--bg-2);font-size:.85rem}.tblw tbody tr:last-child>*{border-bottom:0}
.faq{margin-top:40px}.faq h2{font-size:1.35rem;margin:0 0 12px;scroll-margin-top:84px}.faq details{border:1px solid var(--line);border-radius:14px;margin:0 0 10px;padding:0 18px}.faq summary{cursor:pointer;font-weight:700;padding:14px 0;min-height:44px}.faq details p{margin:0 0 16px}.faq details a{color:var(--cran-deep);font-weight:600}
.source ul{margin:4px 0 0;padding-left:18px}
.card .thumb{width:calc(100% + 48px);max-width:none;margin:-24px -24px 6px;height:auto;aspect-ratio:1200/630;object-fit:cover;border-radius:20px 20px 0 0;display:block}
.more h2{font-size:1.3rem;margin:0 0 4px}
.ftr{border-top:1px solid var(--line);background:var(--bg-2);color:var(--muted);font-size:.88rem}
.ftr .wrap{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px 20px;padding-top:20px;padding-bottom:calc(20px + env(safe-area-inset-bottom,0px))}
.ftr a{color:var(--cran-deep);font-weight:600;text-decoration:none}
@media (max-width:600px){.card .thumb{width:calc(100% + 40px);margin:-20px -20px 6px}main{padding:28px 0 52px}.lg{width:120px}.cards{grid-template-columns:1fr;gap:14px}.card a{padding:20px}.hdr nav a{padding:10px 10px}body{font-size:16.5px}}
@media (prefers-reduced-motion:reduce){.card a{transition:none}}
`;

function head(l, { title, desc, url, alt, type = "website", image = "/assets/og-image.jpg", published, modified }) {
  return `<!doctype html>
<html lang="${l}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}${url}">
${alt ? `<link rel="alternate" hreflang="tr" href="${SITE}${alt.tr}">\n<link rel="alternate" hreflang="en" href="${SITE}${alt.en}">\n<link rel="alternate" hreflang="x-default" href="${SITE}${alt.tr}">\n` : ""}<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" type="image/png" sizes="192x192" href="/assets/icons/icon-192.png">
<link rel="apple-touch-icon" href="/assets/icons/apple-touch-icon.png">
<meta name="theme-color" content="#D41367">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="Ankara Anıttepe Rotaract Kulübü">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}${url}">
<meta property="og:image" content="${SITE}${image}">
<meta property="og:image:alt" content="${esc(title)}">
<meta property="og:locale" content="${T[l].locale}">
<meta property="og:locale:alternate" content="${l === "tr" ? "en_US" : "tr_TR"}">
${published ? `<meta property="article:published_time" content="${published}">\n<meta property="article:modified_time" content="${modified || published}">\n` : ""}<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">
<meta name="author" content="Ankara Anıttepe Rotaract Kulübü">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${SITE}${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Open+Sans:ital,wght@0,400;0,600;0,700;0,800;1,400&display=swap">
<style>${CSS}</style>
</head>
<body>
<header class="hdr"><div class="wrap">
  <a class="lg" href="${T[l].homeHref}" aria-label="${T[l].home}"><img src="/assets/logo-cranberry.webp" alt="Ankara Anıttepe Rotaract Kulübü logosu" width="${LOGO[0]}" height="${LOGO[1]}"></a>
  <nav aria-label="Site"><a href="${T[l].homeHref}">${T[l].home}</a><a href="${T[l].base}" aria-current="page">${T[l].blog}</a><a href="${alt ? (l === "tr" ? alt.en : alt.tr) : T[l].otherHref}" lang="${l === "tr" ? "en" : "tr"}">${T[l].other}</a></nav>
</div></header>
`;
}
const foot = l => `<footer class="ftr"><div class="wrap"><span>© 2026 Ankara Anıttepe Rotaract Kulübü · ${l === "tr" ? "1996'dan beri" : "since 1996"}</span><a href="${T[l].homeHref}">anitteperotaract.org</a></div></footer>
</body>
</html>
`;
const card = (p, l, h = "h2") => { const c = p[l]; return `<li class="card" data-src="${p.source}"><a href="${T[l].base}${p.slug}.html">${p.hero ? img(p.hero, "", { cls: "thumb" }) : ""}${chip(p.source, l)}<${h}>${esc(c.title)}</${h}><p>${esc(c.excerpt)}</p><span class="meta">${fmtDate(p.date, l)} · ${p.minutes} ${T[l].read}</span></a></li>`; };

const slugify = s => String(s).toLocaleLowerCase("tr").replace(/[çğıöşüâî]/g, c => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i" })[c]).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const img = (src, alt, { eager = false, cls = "" } = {}) => { const [w, h] = IMG_SIZE[src] || [1200, 630]; return `<img${cls ? ` class="${cls}"` : ""} src="${src}" alt="${esc(alt)}" width="${w}" height="${h}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`; };
function block([k, a, b, c]) {
  if (k === "p") return `<p>${a}</p>`;
  if (k === "h2") return `<h2 id="${slugify(a)}">${esc(a)}</h2>`;
  if (k === "h3") return `<h3>${esc(a)}</h3>`;
  if (k === "img") return `<figure>${img(a, b)}${c ? `<figcaption>${c}</figcaption>` : ""}</figure>`;
  if (k === "table") return `<div class="tblw"><table><thead><tr>${a.map(x => `<th scope="col">${esc(x)}</th>`).join("")}</tr></thead><tbody>${b.map(r => `<tr>${r.map((x, i) => i ? `<td>${x}</td>` : `<th scope="row">${x}</th>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  if (k === "note") return `<p class="note">${a}</p>`;
  if (k === "list") return `<ul>${a.map(x => `<li>${x}</li>`).join("")}</ul>`;
  if (k === "quote") return `<blockquote><p>“${esc(a)}”</p><cite>${esc(b)}</cite></blockquote>`;
  if (k === "test") return `<div class="fourway"><p>${esc(a)}</p><ol>${b.map(x => `<li>${esc(x)}</li>`).join("")}</ol></div>`;
  if (k === "chips") return `<div class="chips">${a.map(x => `<span>${esc(x)}</span>`).join("")}</div>`;
  if (k === "steps") return `<ol class="steps">${a.map(x => `<li>${esc(x)}</li>`).join("")}</ol>`;
  throw new Error("bilinmeyen blok " + k);
}

function listPage(l) {
  const t = T[l];
  const srcs = [...new Set(posts.map(p => p.source))];
  return head(l, { title: t.title, desc: t.desc, url: t.base, alt: { tr: "/blog/", en: "/en/blog/" } }) + `
<main id="main"><div class="wrap">
  <span class="kicker">${t.kicker}</span>
  <h1>${t.h1}</h1>
  <p class="lead">${t.lead}</p>
  <div class="filters" role="group" aria-label="${l === "tr" ? "Kaynağa göre süz" : "Filter by source"}"><button type="button" data-f="" aria-pressed="true">${t.all}</button>${srcs.map(s => `<button type="button" data-f="${s}" aria-pressed="false">${esc(SOURCES[s][l])}</button>`).join("")}</div>
  <ul class="cards">${posts.map(p => card(p, l)).join("\n")}</ul>
</div></main>
<script>
document.querySelectorAll(".filters button").forEach(b=>b.addEventListener("click",()=>{
  document.querySelectorAll(".filters button").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));
  document.querySelectorAll(".card").forEach(c=>{c.hidden=!!b.dataset.f&&c.dataset.src!==b.dataset.f});
}));
</script>
` + foot(l);
}

const strip = s => String(s).replace(/<[^>]+>/g, "");
function postPage(p, l) {
  const t = T[l], c = p[l], s = SOURCES[p.source], url = `${SITE}${t.base}${p.slug}.html`;
  // İlgili yazılar: önce elle seçilenler (iç link ağı), sonra farklı kaynaklardan
  const rel = (p.related || (p.slug === "rotaract-nedir" ? [] : ["rotaract-nedir"])).map(r => posts.find(x => x.slug === r)).filter(Boolean);
  const others = [...rel, ...posts.filter(x => x !== p && !rel.includes(x)).sort((a, b) => (b.source !== p.source) - (a.source !== p.source))].slice(0, 3);
  const h2s = c.body.filter(x => x[0] === "h2").map(x => x[1]);
  const image = p.og || "/assets/og-image.jpg";
  const org = { "@type": "Organization", "@id": SITE + "/#org", name: "Ankara Anıttepe Rotaract Kulübü", url: SITE + "/", logo: SITE + "/assets/icons/icon-192.png" };
  const graph = [
    { "@type": "BlogPosting", headline: c.title, description: c.excerpt, datePublished: p.date, dateModified: p.updated || p.date, inLanguage: l, url, mainEntityOfPage: url, image: [SITE + image], author: org, publisher: org, ...(c.keywords ? { keywords: c.keywords.join(", ") } : {}), ...(p.about ? { about: p.about.map(n => ({ "@type": "Thing", name: n })) } : {}), ...(p.refs ? { citation: p.refs.map(r => r[1]) } : { isBasedOn: p.link }) },
    { "@type": "BreadcrumbList", itemListElement: [[t.home, SITE + t.homeHref], [t.blog, SITE + t.base], [c.title, url]].map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) },
  ];
  if (c.faq) graph.push({ "@type": "FAQPage", mainEntity: c.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: strip(a) } })) });
  const refs = p.refs || [[s[l], p.link]];
  return head(l, { title: c.seoTitle || (c.title.length > 52 ? c.title : `${c.title} · Blog`), desc: c.desc || c.excerpt, url: `${t.base}${p.slug}.html`, alt: { tr: `/blog/${p.slug}.html`, en: `/en/blog/${p.slug}.html` }, type: "article", image, published: p.date, modified: p.updated }) + `
<main id="main"><div class="wrap narrow">
  <nav class="crumbs" aria-label="${l === "tr" ? "Konum" : "Breadcrumb"}"><a href="${t.homeHref}">${t.home}</a> › <a href="${t.base}">${t.blog}</a></nav>
  <article>
    ${chip(p.source, l)}
    <h1>${esc(c.title)}</h1>
    <p class="meta">${l === "tr" ? "Ankara Anıttepe Rotaract Kulübü" : "Ankara Anıttepe Rotaract Club"} · <time datetime="${p.date}">${fmtDate(p.date, l)}</time>${p.updated && p.updated !== p.date ? ` · ${t.updated} <time datetime="${p.updated}">${fmtDate(p.updated, l)}</time>` : ""} · ${p.minutes} ${t.read}</p>
    ${p.hero ? `<figure class="hero">${img(p.hero, c.heroAlt || c.title, { eager: true })}</figure>` : ""}
    ${c.tldr ? `<div class="tldr"><b>${t.tldr}</b><p>${c.tldr}</p></div>` : ""}
    ${h2s.length >= 3 ? `<nav class="toc" aria-labelledby="toc-h"><b id="toc-h">${t.toc}</b><ol>${h2s.map(h => `<li><a href="#${slugify(h)}">${esc(h)}</a></li>`).join("")}${c.faq ? `<li><a href="#sss">${t.faq}</a></li>` : ""}</ol></nav>` : ""}
    <div class="prose">${c.body.map(block).join("\n")}</div>
    ${c.faq ? `<section class="faq" aria-labelledby="sss"><h2 id="sss">${t.faq}</h2>${c.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join("")}</section>` : ""}
    ${c.cta ? `<a class="btn" href="${c.cta[1]}">${esc(c.cta[0])}</a>` : ""}
    <aside class="source"><b>${refs.length > 1 ? t.refs : `${t.source}: ${esc(refs[0][0])}`}</b>${refs.length > 1 ? `<ul>${refs.map(([n, u]) => `<li>${esc(n)}: <a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\/(www\.)?/, ""))}</a></li>`).join("")}</ul>` : `<a href="${esc(refs[0][1])}" target="_blank" rel="noopener">${esc(refs[0][1].replace(/^https:\/\//, ""))}</a>`}${p.source !== "aa" ? `<small>${t.note}</small>` : ""}</aside>
  </article>
  <section class="more" aria-labelledby="more-h"><h2 id="more-h">${t.more}</h2><ul class="cards">${others.map(x => card(x, l, "h3")).join("")}</ul></section>
</div></main>
<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph })}</script>
` + foot(l);
}

// Anasayfa bölümü: her kaynaktan en yeni yazı
function homeSection(l) {
  const t = T[l], pick = Object.keys(SOURCES).map(s => posts.find(p => p.source === s)).filter(Boolean);
  return `<!-- BLOG:START (docs/blog/build.mjs üretir; elle düzenleme) -->
  <section class="band alt" id="blog">
    <style>
      #blog .bl-cards{list-style:none;padding:0;margin:28px 0 0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}
      #blog .bl-cards a{display:flex;flex-direction:column;gap:10px;height:100%;padding:24px;border-radius:22px;background:#fff;border:1px solid var(--line);text-decoration:none;color:var(--ink);transition:transform .25s cubic-bezier(.2,.8,.2,1),box-shadow .25s}
      #blog .bl-cards a:hover{transform:translateY(-3px);box-shadow:0 14px 34px -18px rgba(80,0,35,.35)}
      #blog .bl-thumb{display:block;width:calc(100% + 48px);max-width:none;margin:-24px -24px 6px;height:auto;aspect-ratio:1200/630;object-fit:cover;border-radius:22px 22px 0 0}
      #blog .bl-cards a{overflow:hidden}
      #blog .bl-cards h3{font-size:1.15rem;line-height:1.3;margin:0}
      #blog .bl-cards p{margin:0;color:var(--muted);font-size:.95rem}
      #blog .bl-cards .more{margin-top:auto;font-weight:700;color:var(--cran-deep);font-size:.92rem}
      #blog .src-chip{align-self:flex-start;display:inline-flex;align-items:center;gap:6px;font-size:.78rem;font-weight:700;color:var(--c);background:color-mix(in srgb,var(--c) 10%,#fff);border-radius:999px;padding:4px 11px}
      #blog .src-chip::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--c)}
      #blog .bl-all{margin:24px 0 0}
      @media (max-width:860px){#blog .bl-cards{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:80vw;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:6px}#blog .bl-cards li{scroll-snap-align:start}}
    </style>
    <div class="wrap">
      <div class="sec-head rv">
        <span class="kicker">${t.kicker}</span>
        <h2>${t.secTitle}</h2>
      </div>
      <ul class="bl-cards">${pick.map(p => `<li><a href="${t.base}${p.slug}.html">${p.hero ? img(p.hero, "", { cls: "bl-thumb" }) : ""}${chip(p.source, l)}<h3>${esc(p[l].title)}</h3><p>${esc(p[l].excerpt)}</p><span class="more">${t.readMore} →</span></a></li>`).join("")}</ul>
      <p class="bl-all"><a class="btn btn-line" href="${t.base}">${t.allPosts}</a></p>
    </div>
  </section>
  <!-- BLOG:END -->`;
}

function injectHome(file, l) {
  const f = path.join(ROOT, file);
  if (!fs.existsSync(f)) return console.log("yok (atlandı):", file);
  let a = fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
  const sec = homeSection(l);
  if (a.includes("<!-- BLOG:START")) a = a.replace(/<!-- BLOG:START[\s\S]*?<!-- BLOG:END -->/, () => sec);
  else {
    const i = a.indexOf('<section class="band" id="haberler">'); if (i < 0) throw new Error("haberler yok: " + file);
    const j = a.indexOf("</section>", i) + "</section>".length;
    a = a.slice(0, j) + "\n\n  " + sec + a.slice(j);
  }
  fs.writeFileSync(f, a);
  console.log("anasayfa:", file);
}

const out = (rel, html) => { const f = path.join(ROOT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); };
for (const l of ["tr", "en"]) {
  const dir = l === "tr" ? "blog" : "en/blog";
  out(`${dir}/index.html`, listPage(l));
  posts.forEach(p => out(`${dir}/${p.slug}.html`, postPage(p, l)));
}
injectHome("index.html", "tr");
injectHome("en/index.html", "en");
// Yerel taslak kaynaklar (varsa) da aynı bölümü alır
injectHome("../anittepe-rotaract-taslak.html", "tr");
injectHome("../anittepe-rotaract-en.html", "en");

// Site haritası
const sm = path.join(ROOT, "sitemap.xml");
let x = fs.readFileSync(sm, "utf8").replace(/\r\n/g, "\n").replace(/\n  <!-- BLOG -->[\s\S]*?<!-- \/BLOG -->/, "");
const lm = p => p.updated || p.date, newest = posts.map(lm).sort().at(-1);
const urls = [["/blog/", newest], ["/en/blog/", newest], ...posts.flatMap(p => [[`/blog/${p.slug}.html`, lm(p)], [`/en/blog/${p.slug}.html`, lm(p)]])];
x = x.replace("</urlset>", `  <!-- BLOG -->\n${urls.map(([u, d]) => `  <url>\n    <loc>${SITE}${u}</loc>\n    <lastmod>${d}</lastmod>\n  </url>`).join("\n")}\n  <!-- /BLOG -->\n</urlset>`);
fs.writeFileSync(sm, x);

// llms.txt: yapay zekâ arama motorları için sitenin özeti ve rehber yazıların listesi
const llms = `# Ankara Anıttepe Rotaract Kulübü

> Ankara Anıttepe Rotaract Kulübü, Kasım 1996'dan beri Ankara'da çalışan, Rotary Bölge 2430'a bağlı topluluk tabanlı bir Rotaract kulübüdür. Sponsor kulübü Ankara Anıttepe Rotary Kulübü'dür. Rotaract, Rotary International'ın 18 yaş ve üzeri gençler için kurduğu gönüllü hizmet kulübüdür.

- Site: ${SITE}/
- İngilizce: ${SITE}/en/
- Misafir olarak katılım formu: ${SITE}/#basvuru
- Instagram: https://www.instagram.com/anitteperotaract/

## Rotaract rehberleri (Türkçe)
${posts.map(p => `- [${p.tr.title}](${SITE}/blog/${p.slug}.html): ${p.tr.excerpt}`).join("\n")}

## Guides (English)
${posts.map(p => `- [${p.en.title}](${SITE}/en/blog/${p.slug}.html): ${p.en.excerpt}`).join("\n")}
`;
fs.writeFileSync(path.join(ROOT, "llms.txt"), llms);
console.log(`${posts.length} yazı × 2 dil üretildi`);
