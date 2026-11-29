// Blog kapak görselleri (dil bağımsız, yazısız illüstrasyonlar): node docs/blog/art.mjs
// SVG üretir (docs/blog/art/*.svg); render.ps1 / Chrome ile 1200x630 WebP + JPG'ye çevrilir.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "art");
fs.mkdirSync(DIR, { recursive: true });
const C = { cran: "#D41367", deep: "#A30C4D", soft: "#FCE6EF", gold: "#F7A81B", azure: "#0067C8", royal: "#17458F", sky: "#DCEBFA", ink: "#2A1A2E", cream: "#FFF8F2", mint: "#2BA88A", sun: "#FFD27A" };

// Ortak çerçeve: yumuşak zemin, köşe lekeleri, ince nokta deseni
function frame(bg, inner, accent = C.cran) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></linearGradient>
  <pattern id="dots" width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="2" fill="${accent}" opacity=".12"/></pattern>
  <filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#5A0A2E" flood-opacity=".18"/></filter>
  <radialGradient id="glow" cx=".5" cy=".42" r=".55"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
</defs>
<rect width="1200" height="630" fill="url(#bg)"/>
<rect width="1200" height="630" fill="url(#dots)"/>
<circle cx="-40" cy="660" r="260" fill="${accent}" opacity=".08"/>
<circle cx="1230" cy="-30" r="220" fill="${C.gold}" opacity=".12"/>
<ellipse cx="600" cy="300" rx="520" ry="300" fill="url(#glow)"/>
<g filter="url(#sh)">${inner}</g>
</svg>`;
}
const person = (x, y, s, fill, head = fill) => `<g transform="translate(${x} ${y}) scale(${s})"><circle cx="0" cy="-58" r="22" fill="${head}"/><path d="M-38 0 Q-38 -30 0 -30 Q38 -30 38 0 Z" fill="${fill}"/></g>`;
const gear = (x, y, R, teeth, fill, hole = "#fff") => { let d = ""; const r2 = R * .84; for (let i = 0; i < teeth * 2; i++) { const a0 = Math.PI * i / teeth, a1 = Math.PI * (i + 1) / teeth, rr = i % 2 ? r2 : R, m = (a1 - a0) * .18; d += `${i ? "L" : "M"}${(x + rr * Math.cos(a0 + m)).toFixed(1)} ${(y + rr * Math.sin(a0 + m)).toFixed(1)}L${(x + rr * Math.cos(a1 - m)).toFixed(1)} ${(y + rr * Math.sin(a1 - m)).toFixed(1)}`; } return `<path d="${d}Z" fill="${fill}"/><circle cx="${x}" cy="${y}" r="${R * .58}" fill="${hole}"/>`; };
const star = (x, y, r, fill) => { let d = ""; for (let i = 0; i < 10; i++) { const a = Math.PI / 5 * i - Math.PI / 2, rr = i % 2 ? r * .45 : r; d += `${i ? "L" : "M"}${(x + rr * Math.cos(a)).toFixed(1)} ${(y + rr * Math.sin(a)).toFixed(1)}`; } return `<path d="${d}Z" fill="${fill}"/>`; };
const confetti = (n, seed, box = [0, 0, 1200, 630], cols = [C.cran, C.gold, C.azure, C.mint]) => { let s = seed, r = () => (s = (s * 9301 + 49297) % 233280) / 233280, o = ""; for (let i = 0; i < n; i++) { const x = box[0] + r() * box[2], y = box[1] + r() * box[3], c = cols[i % cols.length]; o += i % 3 ? `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="14" height="6" rx="3" fill="${c}" transform="rotate(${(r() * 180).toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)})" opacity=".8"/>` : `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="5" fill="${c}" opacity=".8"/>`; } return o; };

const ART = {
  // Küresel ağ: dünya üzerinde birbirine bağlı insanlar
  "rotaract-nedir": () => {
    const pts = [[600, 150], [790, 230], [840, 420], [660, 520], [450, 470], [380, 280], [520, 300], [700, 360]];
    const lines = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [6, 7], [0, 6], [6, 4], [7, 2], [1, 7], [5, 6], [7, 3]];
    return frame([C.cream, C.soft], `
<circle cx="610" cy="340" r="235" fill="#fff" stroke="${C.cran}" stroke-width="3" opacity=".9"/>
<ellipse cx="610" cy="340" rx="235" ry="90" fill="none" stroke="${C.cran}" stroke-width="2" opacity=".25"/>
<ellipse cx="610" cy="340" rx="100" ry="235" fill="none" stroke="${C.cran}" stroke-width="2" opacity=".25"/>
${lines.map(([a, b]) => `<line x1="${pts[a][0]}" y1="${pts[a][1]}" x2="${pts[b][0]}" y2="${pts[b][1]}" stroke="${C.deep}" stroke-width="3" opacity=".35"/>`).join("")}
${pts.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i > 5 ? 30 : 24}" fill="${[C.cran, C.gold, C.azure, C.mint][i % 4]}"/>${person(x, y + 14, .32, "#fff")}`).join("")}
${star(250, 160, 26, C.gold)}${star(980, 500, 20, C.cran)}${star(1010, 170, 14, C.azure)}`, C.cran);
  },
  // Kesişen iki daire: Rotary (lacivert) ve Rotaract (pembe)
  "rotary-ve-rotaract-farki": () => frame([C.sky, C.soft], `
<circle cx="480" cy="320" r="210" fill="${C.royal}" opacity=".9"/>
<circle cx="720" cy="320" r="210" fill="${C.cran}" opacity=".85" style="mix-blend-mode:multiply"/>
${person(420, 360, 1.15, "#fff", C.gold)}${person(780, 360, 1.15, "#fff", C.gold)}${person(600, 380, .9, C.sun, "#fff")}
<path d="M540 470 Q600 510 660 470" stroke="#fff" stroke-width="8" fill="none" stroke-linecap="round"/>
${star(200, 140, 22, C.gold)}${star(1000, 480, 26, C.gold)}`, C.royal),
  // Yaş merdiveni: 12–18 Interact, 18+ Rotaract, Rotary
  "rotaract-uyelik-sartlari-ve-yas-siniri": () => frame([C.cream, "#FFE9D6"], `
<g font-family="Open Sans,Segoe UI,Arial" font-weight="800">
<rect x="230" y="400" width="240" height="120" rx="18" fill="${C.azure}"/><text x="350" y="480" font-size="54" fill="#fff" text-anchor="middle">12–18</text>
<rect x="480" y="300" width="240" height="220" rx="18" fill="${C.cran}"/><text x="600" y="430" font-size="72" fill="#fff" text-anchor="middle">18+</text>
<rect x="730" y="190" width="240" height="330" rx="18" fill="${C.royal}"/>${star(850, 340, 46, C.gold)}
</g>
${person(350, 395, .9, C.ink, C.gold)}${person(600, 295, 1, C.ink, C.gold)}${person(850, 185, 1.05, C.ink, C.gold)}
<path d="M300 200 Q520 80 760 130" stroke="${C.deep}" stroke-width="5" fill="none" stroke-dasharray="4 14" stroke-linecap="round"/>
<path d="M745 112 l28 18 -30 14" fill="none" stroke="${C.deep}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`, C.gold),
  // Filizlenen fidan ve okul: Interact
  "interact-nedir": () => frame([C.sky, "#E9F7F1"], `
<rect x="380" y="430" width="440" height="40" rx="20" fill="${C.royal}" opacity=".85"/>
<path d="M600 430 V250" stroke="${C.mint}" stroke-width="16" stroke-linecap="round"/>
<path d="M600 330 Q500 300 470 210 Q570 220 600 320Z" fill="${C.mint}"/>
<path d="M600 290 Q700 250 740 160 Q630 170 600 280Z" fill="#3CC29F"/>
<circle cx="600" cy="230" r="34" fill="${C.gold}"/>
${person(430, 425, .9, C.azure, C.sun)}${person(770, 425, .9, C.cran, C.sun)}
${star(260, 170, 20, C.gold)}${star(960, 260, 26, C.azure)}${star(900, 120, 14, C.cran)}`, C.azure),
  // Eller, kalp, balon ve bayrak: projeler
  "rotaract-ne-is-yapar-proje-ornekleri": () => frame([C.cream, C.soft], `
<path d="M600 520 C420 400 380 300 450 240 C510 190 580 220 600 270 C620 220 690 190 750 240 C820 300 780 400 600 520Z" fill="${C.cran}"/>
<path d="M600 300 v120 M540 360 h120" stroke="#fff" stroke-width="22" stroke-linecap="round"/>
<g><ellipse cx="300" cy="200" rx="52" ry="62" fill="${C.gold}"/><path d="M300 262 q-12 60 10 130" stroke="${C.ink}" stroke-width="3" fill="none"/>
<ellipse cx="380" cy="150" rx="44" ry="54" fill="${C.azure}"/><path d="M380 204 q10 70 -40 186" stroke="${C.ink}" stroke-width="3" fill="none"/></g>
<g transform="translate(860 170)"><rect x="0" y="0" width="8" height="300" rx="4" fill="${C.ink}"/><path d="M8 10 h190 l-30 50 30 50 h-190z" fill="#E30A17"/><circle cx="80" cy="60" r="28" fill="#fff"/><circle cx="90" cy="60" r="23" fill="#E30A17"/>${star(122, 60, 14, "#fff")}</g>
<rect x="430" y="530" width="340" height="16" rx="8" fill="${C.deep}" opacity=".25"/>`, C.cran),
  // Yükselen basamaklar ve yıldızlar: kariyer ve faydalar
  "rotaract-in-faydalari": () => frame([C.sky, C.cream], `
${[0, 1, 2, 3, 4].map(i => `<rect x="${300 + i * 120}" y="${470 - i * 70}" width="110" height="${60 + i * 70}" rx="14" fill="${[C.azure, C.mint, C.gold, C.cran, C.royal][i]}"/>`).join("")}
${person(895, 190, 1, C.ink, C.sun)}
<path d="M240 520 C420 470 640 330 900 120" stroke="${C.deep}" stroke-width="6" fill="none" stroke-linecap="round" stroke-dasharray="2 16"/>
${star(980, 110, 34, C.gold)}${star(250, 180, 20, C.cran)}${star(1040, 300, 16, C.azure)}`, C.azure),
  // Takvim: 13 Mart haftası
  "dunya-rotaract-haftasi": () => frame([C.cream, C.soft], `
<rect x="370" y="140" width="460" height="380" rx="30" fill="#fff" stroke="${C.cran}" stroke-width="4"/>
<path d="M370 170 a30 30 0 0 1 30 -30 h400 a30 30 0 0 1 30 30 v60 h-460z" fill="${C.cran}"/>
<rect x="450" y="110" width="16" height="60" rx="8" fill="${C.deep}"/><rect x="734" y="110" width="16" height="60" rx="8" fill="${C.deep}"/>
${Array.from({ length: 21 }, (_, i) => { const x = 405 + (i % 7) * 58, y = 260 + Math.floor(i / 7) * 80; return i >= 7 && i < 14 ? `<rect x="${x}" y="${y}" width="46" height="56" rx="10" fill="${i === 12 ? C.gold : C.soft}"/>` : `<rect x="${x}" y="${y}" width="46" height="56" rx="10" fill="#F4EEF1"/>`; }).join("")}
<text x="${405 + 5 * 58 + 23}" y="${260 + 80 + 38}" font-family="Open Sans,Segoe UI,Arial" font-weight="800" font-size="26" fill="${C.ink}" text-anchor="middle">13</text>
${confetti(40, 7, [120, 40, 960, 560])}`, C.cran),
  // Ankara silüeti ve konum iğnesi
  "rotaract-nedir-nasil-katilirim": () => frame([C.soft, C.cream], `
<path d="M0 520 L0 470 L120 470 L120 420 L200 420 L200 450 L300 450 L300 380 L360 380 L360 440 L460 440 L460 400 L540 400 L540 460 L640 460 L640 420 L700 420 L700 470 L820 470 L820 410 L900 410 L900 455 L1020 455 L1020 430 L1200 430 L1200 630 L0 630Z" fill="${C.deep}" opacity=".18"/>
<g transform="translate(860 120)"><rect x="-10" y="80" width="20" height="300" fill="${C.deep}" opacity=".55"/><ellipse cx="0" cy="80" rx="46" ry="24" fill="${C.deep}" opacity=".6"/><rect x="-4" y="0" width="8" height="60" fill="${C.deep}" opacity=".6"/></g>
<path d="M500 470 C500 470 380 330 380 250 a120 120 0 0 1 240 0 C620 330 500 470 500 470Z" fill="${C.cran}"/>
<circle cx="500" cy="250" r="52" fill="#fff"/>${person(500, 280, .62, C.cran, C.gold)}
${star(250, 150, 22, C.gold)}${star(1030, 160, 16, C.azure)}`, C.cran),
  // Zaman çizelgesi: 1905'ten bugüne
  "rotary-nin-hikayesi": () => frame([C.sky, C.cream], `
<line x1="160" y1="330" x2="1040" y2="330" stroke="${C.royal}" stroke-width="8" stroke-linecap="round"/>
${[200, 380, 560, 740, 920].map((x, i) => `<circle cx="${x}" cy="330" r="${i === 0 ? 40 : 26}" fill="${[C.gold, C.azure, C.royal, C.cran, C.mint][i]}"/><rect x="${x - 60}" y="${i % 2 ? 380 : 170}" width="120" height="${i % 2 ? 70 : 100}" rx="14" fill="#fff" stroke="${C.royal}" stroke-width="3" opacity=".9"/>`).join("")}
<text x="200" y="232" font-family="Open Sans,Segoe UI,Arial" font-weight="800" font-size="34" fill="${C.royal}" text-anchor="middle">1905</text>
${person(560, 260, .8, C.royal, C.gold)}${person(920, 260, .8, C.cran, C.gold)}${person(380, 445, .55, C.azure, C.gold)}${person(740, 445, .55, C.mint, C.gold)}`, C.royal),
  // Aşı damlası ve kalkan: çocuk felci
  "cocuk-felcine-son": () => frame([C.cream, "#FFF0D9"], `
<path d="M600 120 L780 190 V330 C780 440 700 510 600 545 C500 510 420 440 420 330 V190Z" fill="${C.royal}"/>
<path d="M600 230 C600 230 530 320 530 370 a70 70 0 0 0 140 0 C670 320 600 230 600 230Z" fill="${C.gold}"/>
<circle cx="580" cy="380" r="14" fill="#fff" opacity=".7"/>
${person(300, 470, .9, C.cran, C.sun)}${person(900, 470, .9, C.azure, C.sun)}
${star(240, 170, 20, C.cran)}${star(960, 180, 24, C.gold)}`, C.gold),
  // Yedi renkli karo: odak alanları
  "rotary-nin-calisma-alanlari": () => {
    const cols = ["#0067C8", "#E02927", "#00A2E0", "#FF7600", "#901F93", "#00ADBB", "#009739"];
    return frame([C.cream, C.sky], cols.map((c, i) => { const a = Math.PI * 2 / 7 * i - Math.PI / 2, x = 600 + 190 * Math.cos(a), y = 320 + 190 * Math.sin(a); return `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="62" fill="${c}"/>`; }).join("") + `<circle cx="600" cy="320" r="78" fill="#fff" stroke="${C.royal}" stroke-width="4"/>${person(600, 355, .8, C.royal, C.gold)}`, C.azure);
  },
  // Dört kollu pusula: Dört Yönlü Özdenetim
  "dort-yonlu-ozdenetim": () => frame([C.sky, "#EEF3FF"], `
<circle cx="600" cy="320" r="220" fill="#fff" stroke="${C.royal}" stroke-width="6"/>
<circle cx="600" cy="320" r="190" fill="none" stroke="${C.royal}" stroke-width="2" stroke-dasharray="3 12"/>
<path d="M600 130 L635 320 L600 510 L565 320Z" fill="${C.royal}"/><path d="M410 320 L600 285 L790 320 L600 355Z" fill="${C.azure}"/>
<path d="M600 130 L635 320 L565 320Z" fill="${C.gold}"/>
<circle cx="600" cy="320" r="22" fill="#fff" stroke="${C.royal}" stroke-width="6"/>
${[0, 1, 2, 3].map(i => `<circle cx="${[600, 840, 600, 360][i]}" cy="${[70, 320, 570, 320][i]}" r="22" fill="${[C.gold, C.cran, C.mint, C.azure][i]}"/>`).join("")}`, C.royal),
  // Merkezden çıkan beş yol: hizmet yolları
  "rotary-nin-amaci-ve-hizmet-yollari": () => frame([C.cream, C.sky], [0, 1, 2, 3, 4].map(i => { const a = Math.PI * 2 / 5 * i - Math.PI / 2, x = 600 + 230 * Math.cos(a), y = 320 + 210 * Math.sin(a), c = [C.cran, C.gold, C.azure, C.mint, C.royal][i]; return `<path d="M600 320 Q${(600 + x) / 2 + 40 * Math.sin(a)} ${(320 + y) / 2 - 40 * Math.cos(a)} ${x.toFixed(0)} ${y.toFixed(0)}" stroke="${c}" stroke-width="16" fill="none" stroke-linecap="round"/><circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="44" fill="${c}"/>${person(x, y + 22, .45, "#fff")}`; }).join("") + `<circle cx="600" cy="320" r="70" fill="#fff" stroke="${C.ink}" stroke-width="4"/>${star(600, 320, 36, C.gold)}`, C.azure),
  // 30 yıl kutlaması
  "anittepe-rotaract-ta-30-yil": () => frame([C.soft, C.cream], `
<text x="600" y="430" font-family="Open Sans,Segoe UI,Arial" font-weight="800" font-size="300" fill="${C.cran}" text-anchor="middle" letter-spacing="-10">30</text>
${confetti(70, 3)}
${person(330, 520, 1, C.deep, C.gold)}${person(870, 520, 1, C.azure, C.gold)}`, C.cran),
  // Rotary nedir: dişli çark içinde dünya, çevresinde bağlı kulüpler
  "rotary-nedir": () => {
    const pts = Array.from({ length: 8 }, (_, i) => { const t = Math.PI * 2 / 8 * i - Math.PI / 2; return [600 + 330 * Math.cos(t), 315 + 230 * Math.sin(t)]; });
    return frame([C.sky, C.cream], `<ellipse cx="600" cy="315" rx="330" ry="230" fill="none" stroke="${C.royal}" stroke-width="3" stroke-dasharray="2 14" stroke-linecap="round" opacity=".5"/>
${gear(600, 315, 170, 14, C.royal, "#fff")}
<circle cx="600" cy="315" r="82" fill="${C.sky}"/><ellipse cx="600" cy="315" rx="34" ry="82" fill="none" stroke="${C.azure}" stroke-width="6"/><line x1="518" y1="315" x2="682" y2="315" stroke="${C.azure}" stroke-width="6"/><circle cx="600" cy="315" r="82" fill="none" stroke="${C.azure}" stroke-width="7"/>
${pts.map(([x, y], i) => `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="34" fill="${[C.gold, C.cran, C.mint, C.azure][i % 4]}"/>${person(x, y + 16, .4, "#fff")}`).join("")}
${star(150, 120, 22, C.gold)}${star(1060, 520, 18, C.cran)}`, C.royal);
  },
  // Kurucular: 711 numaralı kapı ve dört portre
  "rotary-nin-kuruculari": () => frame([C.cream, "#F3E9DC"], `
<rect x="490" y="70" width="220" height="400" rx="16" fill="#7A4A2A"/><rect x="510" y="92" width="180" height="150" rx="10" fill="#F6E7C8" opacity=".9"/><rect x="510" y="262" width="180" height="186" rx="10" fill="#8F5A35"/>
<text x="600" y="190" font-family="Georgia,serif" font-weight="700" font-size="74" fill="#5A341C" text-anchor="middle">711</text><circle cx="676" cy="356" r="10" fill="${C.gold}"/>
${[[200, C.royal], [360, C.cran], [840, C.azure], [1000, C.mint]].map(([x, c]) => `<ellipse cx="${x}" cy="300" rx="92" ry="112" fill="#fff" stroke="${C.gold}" stroke-width="8"/><ellipse cx="${x}" cy="300" rx="76" ry="96" fill="${c}" opacity=".14"/>${person(x, 372, 1.25, c, "#E9C9A8")}<path d="M${x - 26} 318 l26 22 26 -22" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>`).join("")}
<rect x="380" y="500" width="440" height="56" rx="28" fill="${C.royal}"/><text x="600" y="539" font-family="Open Sans,Segoe UI,Arial" font-weight="800" font-size="32" fill="#fff" text-anchor="middle" letter-spacing="4">1905</text>`, C.gold),
  // Nasıl çalışır: kulüpten Rotary International'a katmanlar
  "rotary-nasil-calisir": () => frame([C.sky, "#EEF3FF"], `
${[[C.royal, 300, 90, "globe"], [C.azure, 420, 205, "pin"], [C.cran, 540, 320, "people"], [C.gold, 660, 435, "heart"]].map(([c, w, y, k], i) => { const x = 600 - w / 2; const ic = { globe: `<circle cx="0" cy="0" r="26" fill="none" stroke="#fff" stroke-width="6"/><ellipse cx="0" cy="0" rx="11" ry="26" fill="none" stroke="#fff" stroke-width="5"/><line x1="-26" y1="0" x2="26" y2="0" stroke="#fff" stroke-width="5"/>`, pin: `<path d="M0 30 C0 30 -24 4 -24 -8 a24 24 0 0 1 48 0 C24 4 0 30 0 30Z" fill="#fff"/><circle cx="0" cy="-8" r="9" fill="${c}"/>`, people: `${person(-20, 30, .5, "#fff")}${person(20, 30, .5, "#fff")}`, heart: `<path d="M0 26 C-36 4 -36 -22 -16 -26 C-6 -28 -1 -20 0 -14 C1 -20 6 -28 16 -26 C36 -22 36 4 0 26Z" fill="#fff"/>` }[k]; return `<rect x="${x}" y="${y}" width="${w}" height="96" rx="26" fill="${c}"/><g transform="translate(${x + 58} ${y + 48})">${ic}</g>${[0, 1, 2].map(j => `<rect x="${x + 110}" y="${y + 30 + j * 14}" width="${(w - 160) * [1, .75, .5][j]}" height="8" rx="4" fill="#fff" opacity=".55"/>`).join("")}`; }).join("")}
<path d="M1010 450 V130" stroke="${C.royal}" stroke-width="6" stroke-linecap="round" stroke-dasharray="2 14"/><path d="M992 150 l18 -22 18 22" fill="none" stroke="${C.royal}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`, C.azure),
  // Rotary Vakfı: kalpli bağış kavanozu ve yükselen paralar
  "rotary-vakfi": () => frame([C.cream, "#FFEFD9"], `
<path d="M470 210 h260 v40 c40 20 50 60 50 110 v110 a40 40 0 0 1 -40 40 h-280 a40 40 0 0 1 -40 -40 v-110 c0 -50 10 -90 50 -110z" fill="#fff" stroke="${C.royal}" stroke-width="8"/>
<rect x="480" y="180" width="240" height="40" rx="14" fill="${C.royal}"/>
<path d="M600 470 C520 420 510 360 550 345 C575 336 595 352 600 368 C605 352 625 336 650 345 C690 360 680 420 600 470Z" fill="${C.cran}"/>
${[[560, 140, 26], [640, 100, 30], [720, 60, 24], [470, 90, 22]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${C.gold}"/><circle cx="${x}" cy="${y}" r="${r * .62}" fill="none" stroke="#fff" stroke-width="4" opacity=".8"/>`).join("")}
${person(260, 520, 1.1, C.azure, C.sun)}${person(940, 520, 1.1, C.mint, C.sun)}${star(250, 160, 22, C.cran)}${star(960, 200, 26, C.gold)}`, C.gold),
  // Mottolar ve değerler: şerit üzerinde çark ve beş değer
  "rotary-mottolari-ve-degerleri": () => frame([C.sky, C.cream], `
${gear(600, 230, 120, 12, C.gold, C.sky)}${star(600, 230, 40, C.royal)}
<path d="M210 380 h780 l-40 55 40 55 h-780 l40 -55z" fill="${C.royal}"/><path d="M250 380 h700 v110 h-700z" fill="#1D56AB"/>
${[C.cran, C.gold, C.azure, C.mint, "#fff"].map((c, i) => `<circle cx="${380 + i * 110}" cy="435" r="26" fill="${c}"/>`).join("")}
${star(170, 140, 20, C.cran)}${star(1040, 150, 24, C.gold)}`, C.royal),
  // Türkiye'de Rotary: Ankara silüeti ve üç bölge
  "turkiyede-rotary": () => frame([C.soft, C.cream], `
<path d="M0 520 L0 470 L90 470 L90 430 L170 430 L170 455 L260 455 L260 395 L330 395 L330 440 L430 440 L430 410 L520 410 L520 455 L640 455 L640 420 L700 420 L700 470 L800 470 L800 430 L880 430 L880 460 L990 460 L990 425 L1200 425 L1200 630 L0 630Z" fill="${C.deep}" opacity=".2"/>
<g transform="translate(1040 150)" opacity=".7"><rect x="-10" y="80" width="20" height="300" fill="${C.deep}"/><ellipse cx="0" cy="80" rx="46" ry="24" fill="${C.deep}"/><rect x="-4" y="0" width="8" height="60" fill="${C.deep}"/></g>
${[[330, "2420", C.royal], [600, "2430", C.cran], [870, "2440", C.azure]].map(([x, n, c], i) => `<circle cx="${x}" cy="${i === 1 ? 250 : 290}" r="${i === 1 ? 120 : 100}" fill="${c}"/><text x="${x}" y="${(i === 1 ? 250 : 290) + 18}" font-family="Open Sans,Segoe UI,Arial" font-weight="800" font-size="${i === 1 ? 54 : 46}" fill="#fff" text-anchor="middle">${n}</text>`).join("")}
${star(160, 130, 20, C.gold)}`, C.cran),
  // Sözlük: açık kitap ve etiketler
  "rotary-sozlugu": () => frame([C.cream, C.sky], `
<path d="M600 200 C520 160 380 150 260 180 V500 C380 470 520 480 600 520Z" fill="#fff" stroke="${C.royal}" stroke-width="7"/>
<path d="M600 200 C680 160 820 150 940 180 V500 C820 470 680 480 600 520Z" fill="#fff" stroke="${C.royal}" stroke-width="7"/>
${[0, 1, 2, 3, 4].map(i => `<rect x="300" y="${230 + i * 46}" width="${240 - i * 20}" height="12" rx="6" fill="${C.royal}" opacity=".18"/><rect x="650" y="${230 + i * 46}" width="${240 - (4 - i) * 18}" height="12" rx="6" fill="${C.royal}" opacity=".18"/>`).join("")}
${[[330, 110, "A", C.cran], [470, 80, "GDB", C.gold], [760, 90, "PHF", C.azure], [880, 120, "Z", C.mint]].map(([x, y, t, c]) => `<rect x="${x - 50}" y="${y - 30}" width="100" height="56" rx="28" fill="${c}"/><text x="${x}" y="${y + 9}" font-family="Open Sans,Segoe UI,Arial" font-weight="800" font-size="26" fill="#fff" text-anchor="middle">${t}</text>`).join("")}`, C.azure),
  // ── Yazı içi bilgi görselleri (yazısız; yalnızca yıl ve rakam) ──
  // Zaman çizelgesi: 1905 Rotary · 1962 Interact · 1968 Rotaract · 2019 üyelik türü · 2020 yaş sınırı
  "info-tarihce": () => {
    const Y = [["1905", C.royal, "wheel"], ["1962", C.azure, "sprout"], ["1968", C.cran, "people"], ["2019", C.gold, "badge"], ["2020", C.mint, "open"]];
    const ic = (k, x, y) => ({
      wheel: `<circle cx="${x}" cy="${y}" r="26" fill="none" stroke="#fff" stroke-width="7"/><circle cx="${x}" cy="${y}" r="8" fill="#fff"/>${[0, 1, 2, 3, 4, 5].map(i => { const a = i * Math.PI / 3; return `<line x1="${x + 8 * Math.cos(a)}" y1="${y + 8 * Math.sin(a)}" x2="${x + 34 * Math.cos(a)}" y2="${y + 34 * Math.sin(a)}" stroke="#fff" stroke-width="6"/>`; }).join("")}`,
      sprout: `<path d="M${x} ${y + 26} V${y - 4}" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="M${x} ${y + 4} Q${x - 30} ${y} ${x - 32} ${y - 26} Q${x - 4} ${y - 22} ${x} ${y + 2}Z" fill="#fff"/><path d="M${x} ${y - 4} Q${x + 30} ${y - 10} ${x + 32} ${y - 34} Q${x + 4} ${y - 30} ${x} ${y - 6}Z" fill="#fff"/>`,
      people: `${person(x - 16, y + 30, .5, "#fff")}${person(x + 16, y + 30, .5, "#fff")}`,
      badge: `${star(x, y, 30, "#fff")}`,
      open: `<path d="M${x - 26} ${y} h40 m-14 -16 l16 16 -16 16" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${x + 24}" cy="${y}" r="6" fill="#fff"/>`,
    })[k];
    return frame([C.cream, C.soft], `<line x1="140" y1="330" x2="1060" y2="330" stroke="${C.ink}" stroke-width="6" stroke-linecap="round" opacity=".18"/>` +
      Y.map(([yr, c, k], i) => { const x = 160 + i * 220; return `<circle cx="${x}" cy="330" r="62" fill="${c}"/>${ic(k, x, 330)}<text x="${x}" y="${i % 2 ? 470 : 230}" font-family="Open Sans,Segoe UI,Arial" font-weight="800" font-size="46" fill="${C.ink}" text-anchor="middle">${yr}</text>`; }).join(""), C.cran);
  },
  // Interact rakamları: kulüp, üye, ülke
  "info-interact": () => {
    const N = [["14 911", C.azure, "club"], ["342 953", C.cran, "people"], ["145", C.mint, "globe"]];
    const ic = (k, x, y) => ({
      club: `<rect x="${x - 34}" y="${y - 10}" width="68" height="46" rx="6" fill="#fff"/><path d="M${x - 44} ${y - 8} L${x} ${y - 40} L${x + 44} ${y - 8}Z" fill="#fff"/>`,
      people: `${person(x - 22, y + 34, .55, "#fff")}${person(x + 22, y + 34, .55, "#fff")}${person(x, y + 40, .6, "#fff")}`,
      globe: `<circle cx="${x}" cy="${y}" r="36" fill="none" stroke="#fff" stroke-width="6"/><ellipse cx="${x}" cy="${y}" rx="14" ry="36" fill="none" stroke="#fff" stroke-width="5"/><line x1="${x - 36}" y1="${y}" x2="${x + 36}" y2="${y}" stroke="#fff" stroke-width="5"/>`,
    })[k];
    return frame([C.sky, "#E9F7F1"], N.map(([n, c, k], i) => { const x = 230 + i * 370; return `<rect x="${x - 150}" y="150" width="300" height="330" rx="34" fill="#fff" stroke="${c}" stroke-width="4"/><circle cx="${x}" cy="260" r="70" fill="${c}"/>${ic(k, x, 260)}<text x="${x}" y="420" font-family="Open Sans,Segoe UI,Arial" font-weight="800" font-size="${n.length > 5 ? 56 : 64}" fill="${C.ink}" text-anchor="middle">${n}</text>`; }).join(""), C.azure);
  },
  // Rotary International aidatı: üniversite tabanlı 5 $, topluluk tabanlı 8 $
  "info-aidat": () => frame([C.cream, "#FFE9D6"], `
<g font-family="Open Sans,Segoe UI,Arial" font-weight="800" text-anchor="middle">
<rect x="210" y="140" width="340" height="360" rx="36" fill="#fff" stroke="${C.azure}" stroke-width="5"/>
<path d="M380 190 L470 230 L380 270 L290 230Z" fill="${C.azure}"/><path d="M330 250 v40 q50 30 100 0 v-40" fill="${C.azure}"/><line x1="470" y1="230" x2="470" y2="285" stroke="${C.azure}" stroke-width="6"/>
<text x="380" y="420" font-size="110" fill="${C.ink}">$5</text>
<rect x="650" y="140" width="340" height="360" rx="36" fill="#fff" stroke="${C.cran}" stroke-width="5"/>
<path d="M700 300 V230 h50 v-40 h50 v60 h50 v50 h50 v0Z" fill="${C.cran}"/><rect x="700" y="290" width="200" height="12" fill="${C.cran}"/>
<text x="820" y="420" font-size="110" fill="${C.ink}">$8</text>
</g>`, C.gold),
  // Dört soru: doğruluk, adalet, iyi niyet ve dostluk, herkese yarar
  "info-dort-soru": () => {
    const S = [[C.royal, `<path d="M-26 0 l16 18 l34 -38" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`],
      [C.azure, `<line x1="0" y1="-34" x2="0" y2="30" stroke="#fff" stroke-width="7"/><line x1="-36" y1="-20" x2="36" y2="-20" stroke="#fff" stroke-width="7"/><path d="M-36 -20 l-14 30 h28z M36 -20 l-14 30 h28z" fill="#fff"/><rect x="-22" y="28" width="44" height="8" rx="4" fill="#fff"/>`],
      [C.cran, `<path d="M0 30 C-40 6 -40 -24 -18 -28 C-8 -30 -2 -22 0 -16 C2 -22 8 -30 18 -28 C40 -24 40 6 0 30Z" fill="#fff"/>`],
      [C.mint, `<path d="M-30 24 L-6 0 L8 12 L32 -14" stroke="#fff" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 -16 h20 v20" stroke="#fff" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`]];
    return frame([C.sky, "#EEF3FF"], S.map(([c, g], i) => { const x = 210 + i * 260; return `<rect x="${x - 110}" y="170" width="220" height="290" rx="30" fill="#fff" stroke="${c}" stroke-width="4"/><circle cx="${x}" cy="290" r="72" fill="${c}"/><g transform="translate(${x} 290)">${g}</g><text x="${x}" y="430" font-family="Open Sans,Segoe UI,Arial" font-weight="800" font-size="44" fill="${c}" text-anchor="middle">${i + 1}</text>`; }).join(""), C.royal);
  },
};

for (const [slug, fn] of Object.entries(ART)) fs.writeFileSync(path.join(DIR, slug + ".svg"), fn());
console.log(Object.keys(ART).length + " svg");
