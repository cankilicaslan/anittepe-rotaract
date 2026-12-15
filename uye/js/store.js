// Veri katmanı. Aynı arayüzün iki uygulaması var:
//  - demo: localStorage (yalnızca bu tarayıcı, güvenlik yok, denemek için)
//  - supabase: gerçek kimlik doğrulama + Postgres RLS (asıl yetki sınırı orada)
import { CONFIG } from "./config.js?v=202612151415";
import { can, hasRole, hasAnyRole } from "./roles.js?v=202612151415";

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36));
// Yerel tarih (toISOString UTC verir; Türkiye UTC+3 olduğu için gece 03.00'ten önce bir önceki günü döndürürdü).
const localISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => localISO(new Date());
const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return localISO(d); };
const TYPE_TR = { toplanti: "toplantı", ocakbasi: "ocakbaşı", proje: "proje", etkinlik: "etkinlik" };
const MONTHS_TR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
export const trDate = iso => { if (!iso) return ""; const d = new Date(iso + "T12:00:00"); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };

// Yapay zekâ bağlı değilken kullanılan şablon. Gerçek modda Edge Function (Claude) yazar.
// Özel ada tamlayan eki ekler (Kılıçaslan’ın, Gözüpek’in, Oğuzkurt’un, Ayşe’nin).
function genitive(name) {
  const w = name.trim().split(/\s+/).pop().toLocaleLowerCase("tr");
  const vowels = "aıoueiöü";
  const last = [...w].reverse().find((c) => vowels.includes(c)) ?? "e";
  // ince L ile biten adlar (Kemal’in, Hilal’in, Meral’in)
  const soft = ["kemal", "cemal", "celal", "hilal", "bilal", "nihal", "meral", "iclal", "ikbal", "hayal", "cemil"].includes(w);
  const v = soft ? "i" : "aı".includes(last) ? "ı" : "ei".includes(last) ? "i" : "ou".includes(last) ? "u" : "ü";
  return `${name.trim()}’${vowels.includes(w.slice(-1)) ? "n" : ""}${v}n`;
}

// Yeni üye aidatı (sunucudaki karşılığı: new_member_charges, v57): BKP (yılbaşından önce 2000, sonra 1000) + 500 + (24 − üye alındığı
// toplantının numarası) × 350. Toplam 1 ay arayla 2 taksit; dönemin son 4 ayında (1 Mart'tan itibaren) tek ödeme.
// Üye alındığı toplantı: üyelik tarihine kadarki (o gün dahil) son toplantı.
export function newMemberFee(meetings, joined, termStart) {
  const ny = +String(termStart).slice(0, 4) + 1;
  const no = Math.max(0, ...(meetings || []).filter(m => m.date <= joined).map(m => m.term_no));
  const left = Math.max(24 - no, 0);
  const items = [{ label: "Bölge katkı payı", amount: joined < `${ny}-01-01` ? 2000 : 1000 }, { label: "Uluslararası Rotary aidatı", amount: 500 },
    { label: `Kalan toplantı ücreti: 24 − ${no} = ${left} toplantı × 350 TL`, amount: left * 350 }];
  const total = items.reduce((s, x) => s + x.amount, 0);
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const f = new Date(joined + "T12:00:00"); f.setDate(f.getDate() + 14);
  const last = new Date(f.getFullYear(), f.getMonth() + 2, 0).getDate(), n = new Date(f.getFullYear(), f.getMonth() + 1, Math.min(f.getDate(), last), 12);
  const parts = joined >= `${ny}-03-01` ? [{ kind: "yeni_tek", label: "Yeni üye aidatı · tek ödeme", amount: total, due_date: iso(f) }]
    : [{ kind: "yeni_1", label: "Yeni üye aidatı · 1. taksit", amount: Math.ceil(total / 2), due_date: iso(f) }, { kind: "yeni_2", label: "Yeni üye aidatı · 2. taksit", amount: Math.floor(total / 2), due_date: iso(n) }];
  return { items, total, parts };
}
// Misafir hesabı: panelde üyelerin gördüğünü görür ama görevi yoktur; her yerde "Misafir" olarak görünür.
export const guestAsMe = g => ({ id: g.user_id || "guest-" + g.id, guest_id: g.id, user_id: g.user_id || null, start_meeting_id: g.start_meeting_id || null, is_guest: true, status: "guest", roles: [], past_president: false, hide_roles: false, title: "Misafir",
  full_name: g.full_name, phone: g.phone || "", email: g.email || "", birth_date: g.birth_date || null, profession: g.profession || "", instagram: g.instagram || "", photo_url: g.photo_url || "" });

export function templateCaption({ type, term_no, club_no, ocakbasi_no, summary, date, hybridhub }) {
  // Özet "Başlık: …", "Ev sahibi: …", "Kısa açıklama: …" satırlarını içerebilir.
  const s = (summary || "").trim();
  const pick = l => ((s.match(new RegExp("^" + l + ":\\s*(.+)$", "m")) || [])[1] || "").trim();
  const title = pick("Başlık"), host = pick("Ev sahibi");
  const notes = s.replace(/^Başlık:.*$/m, "").replace(/^Ev sahibi:.*$/m, "").replace(/^Kısa açıklama:\s*/m, "").trim();
  const ord = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
  const when = date ? `${trDate(date)} tarihinde ` : "";
  let tr, en;
  if (type === "toplanti") {
    tr = `Ankara Anıttepe Rotaract Kulübü olarak ${club_no || "?"}. kulüp toplantımızı, dönemimizin ${term_no || "?"}. toplantısını ${hybridhub ? "HybridHub’da (@hybridhub.tr) " : ""}gerçekleştirdik.`;
    en = `Ankara Anıttepe Rotaract Club held its ${club_no ? ord(+club_no) : "?"} club meeting${hybridhub ? " at HybridHub (@hybridhub.tr)" : ""}, marking the ${term_no ? ord(+term_no) : "?"} meeting of the term.`;
  } else if (type === "ocakbasi") {
    tr = `Ankara Anıttepe Rotaract Kulübü olarak dönemimizin ${ocakbasi_no || "?"}. Ocakbaşı buluşmasını ${host ? `${genitive(host)} ev sahipliğinde ` : ""}gerçekleştirdik.`;
    en = `Ankara Anıttepe Rotaract Club held the ${ocakbasi_no ? ord(+ocakbasi_no) : "?"} Ocakbaşı gathering of the term${host ? `, hosted by ${host}` : ""}.`;
  } else {
    tr = `Ankara Anıttepe Rotaract Kulübü olarak ${title ? `${title} ` : ""}${type === "proje" ? "projemizi" : "etkinliğimizi"} ${when}gerçekleştirdik.`;
    en = `Ankara Anıttepe Rotaract Club carried out its ${title ? `“${title}” ` : ""}${type === "proje" ? "project" : "event"}.`;
  }
  // Yapay zekâ yokken notlar çevrilmez; İngilizce bölümde yalnızca açılış ve kapanış bulunur
  return [tr, notes, "30 yıldır hizmet yoluyla dostluk.", "______", "🇬🇧EN🇬🇧", en, "30 Years of Fellowship Through Service."].filter(Boolean).join("\n\n");
}

// Mektup yapay zekâsı bağlı değilken: notları kullanarak şablon paragraf (uydurma bilgi yok).
function letterTemplate(i) {
  const label = (i.label || i.title || "").trim(), notes = (i.notes || "").trim();
  if (!label) return notes;
  return notes ? `${label}: ${notes}` : `${label} gerçekleşti.`;
}

async function sha(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("ar-panel:" + s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}

/* ------------------------------ DEMO ------------------------------ */
const KEY = "ar-panel-demo-v1";
const SEED_PEOPLE = [
  ["Simay Oğuzkurt", "Başkan", ["baskan"], false, "simay-oguzkurt"],
  ["Selva Tuluy", "Asbaşkan", ["asbaskan"], false, "selva-tuluy"],
  ["Oğulcan Görgülü", "Sekreter", ["sekreter"], false, "ogulcan-gorgulu"],
  ["Umut Ekin Akkuş", "Sayman", ["sayman"], false, "umut-ekin-akkus"],
  ["Can Kılıçaslan", "Yönetim Kurulu Üyesi", [], true, "can-kilicaslan"],
  ["Begüm Gözüpek", "Geçmiş Dönem Başkanı", [], true, "begum-gozupek"],
  ["Melishan Özkan Ağca", "Hizmet Projeleri Komitesi Başkanı", ["hizmet"], false, "melishan-ozkan-agca"],
  ["Muhammed Alperen Çelik", "Halkla İlişkiler ve Tanıtım Komitesi Başkanı", ["pr"], false, "muhammed-alperen-celik"],
  ["Ezgi Erdoğan", "Kulüp Hizmetleri Komitesi Başkanı", [], false, "ezgi-erdogan"],
  ["Gizem Hanoğlu", "Meslek Hizmetleri Komitesi Başkanı", [], false, "gizem-hanoglu"],
  ["Zehra Cansu Taşanlar", "Afet Komitesi Başkanı", [], false, "zehra-cansu-tasanlar"],
  ["Metehan Can Çırak", "Üye", [], false, "metehan-can-cirak"]
];
// Demo: gelecek dönem planı için örnek kayıtlar (gerçek içerik veritabanındadır)
const demoPlanItems = () => [
  { kind: "gorev", grp: "Yönetim", title: "Örnek görev: ekip listesini hazırla", data: { link: "#plan" } },
  { kind: "gorev", grp: "Yönetim", title: "Örnek görev: tanışma toplantısını planla", done: true },
  { kind: "gorev", grp: "Toplantılar", title: "Örnek görev: toplantı takvimini çıkar", data: { link: "#plan/takvim" } },
  { kind: "gun", title: "Zafer Bayramı", d1: "2027-08-30" },
  { kind: "gun", title: "Cumhuriyet Bayramı", d1: "2027-10-29", note: "Örnek fikir: story" },
  { kind: "fikir", grp: "Çevreyi Koruma ve Destekleme", title: "Örnek fikir: fidan dikimi", note: "Seçilen bölgede fidan dikilir.", data: { ek: ["Bir süre sonra bakım ziyareti yapılır."] } },
  { kind: "parti", title: "Örnek parti", data: { konseptler: [{ ad: "Örnek konsept", tema: "Yaz akşamı", palet: "Mavi, beyaz, sarı" }], secili: null, mekan: "", oduller: ["En kalabalık kulüp"] } }
].map((x, i) => ({ id: uid(), grp: null, note: null, d1: null, d2: null, done: false, status: "", data: {}, sort: i + 1, ...x }));
const DEMO_PASSWORD = "rotaract2430";

function seed() {
  const term = { id: uid(), name: "2026-27", start_date: "2026-07-02", meeting_count: 24, club_meeting_offset: 600, opening_balance: 5000, is_current: true };
  const profiles = SEED_PEOPLE.map(([full_name, title, roles, past, slug]) => ({
    id: uid(), full_name, title, roles, past_president: past, status: "active",
    email: slug.split("-")[0] + "@demo.anitteperotaract", phone: "", photo_url: `../assets/uyeler/${slug}.jpg`,
    birth_date: null, profession: "", joined_at: "2025-10-01", created_at: new Date().toISOString()
  }));
  const meetings = Array.from({ length: 24 }, (_, i) => ({ id: uid(), term_id: term.id, term_no: i + 2, club_no: 601 + i, date: addDays(term.start_date, 14 * i), note: "" }));
  // Örnek yoklama: geçmiş toplantılar için belirlenimci, gerçekçi bir dağılım.
  const attendance = [];
  let r = 7;
  const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  meetings.filter(m => m.date < today()).forEach(m => profiles.forEach(p => {
    const x = rnd(); attendance.push({ meeting_id: m.id, member_id: p.id, status: x < 0.74 ? "geldi" : x < 0.88 ? "mazeretli" : "gelmedi", note: "" });
  }));
  const dues = [], charges = [];
  [["2026-09", "Eylül 2026 aidatı", "2026-09-15"], ["2026-10", "Ekim 2026 aidatı", "2026-10-15"], ["2026-11", "Kasım 2026 aidatı", "2026-11-15"]].forEach(([period, label, due_date], k) => {
    const d = { id: uid(), term_id: term.id, label, period, amount: 250, due_date, created_at: new Date().toISOString() };
    dues.push(d);
    profiles.forEach((p, i) => charges.push({ id: uid(), due_id: d.id, member_id: p.id, amount: 250, paid_at: (k < 2 && (i + k) % 5 !== 0) ? addDays(due_date, -3) : null }));
  });
  const transactions = [
    { id: uid(), term_id: term.id, date: "2026-07-10", kind: "gider", category: "Etkinlik gideri", group_name: "Döneme Merhaba Partisi", person: "Umut Ekin Akkuş", description: "Salon kirası", amount: 3500 },
    { id: uid(), term_id: term.id, date: "2026-07-10", kind: "gelir", category: "Etkinlik geliri", group_name: "Döneme Merhaba Partisi", description: "Bilet gelirleri", amount: 6200 },
    { id: uid(), term_id: term.id, date: "2026-08-01", kind: "gider", category: "Bölge katkı payı (BKP)", person: "Umut Ekin Akkuş", description: "Üyelerin toplu BKP ödemesi", amount: 2800 },
    { id: uid(), term_id: term.id, date: "2026-08-15", kind: "gider", category: "Toplantı yeri", person: "Umut Ekin Akkuş", description: "Hybrid Hub 1. taksit", amount: 3000 },
    { id: uid(), term_id: term.id, date: "2026-09-10", kind: "gelir", category: "Misafir toplantı ücreti", person: "Doruk Tahan", meeting_no: 605, description: "Misafir toplantı ücreti", amount: 450 },
    { id: uid(), term_id: term.id, date: "2026-09-24", kind: "gelir", category: "Misafir toplantı ücreti", person: "Doruk Tahan", meeting_no: 606, description: "Misafir toplantı ücreti", amount: 450 },
    { id: uid(), term_id: term.id, date: "2026-09-24", kind: "gelir", category: "Misafir toplantı ücreti", person: "Ecem Gökgöz", meeting_no: 606, description: "Misafir toplantı ücreti", amount: 450 },
    { id: uid(), term_id: term.id, date: "2026-10-24", kind: "gider", category: "Proje gideri", group_name: "Dünya Polio Günü standı", person: "Melishan Özkan Ağca", description: "Stant malzemeleri", amount: 850 }
  ];
  const projects = [
    { id: uid(), title: "Dünya Polio Günü standı", kind: "hizmet", date: "2026-10-24", time: "12:00", location: "Kızılay", description: "Polio farkındalığı için bilgilendirme standı.", plan: "Broşür baskısı, stant izni, iki vardiya gönüllü.", owner: "Melishan Özkan Ağca", status: "tamamlandi", public: true, created_at: new Date().toISOString() },
    { id: uid(), title: "Kitap toplama kampanyası", kind: "hizmet", date: "2026-12-05", time: "14:00", location: "Hybrid Hub", description: "Köy okulu kütüphanesi için kitap toplama.", plan: "1) Okulla iletişim 2) Toplama kutuları 3) Teslim günü organizasyonu", owner: "Melishan Özkan Ağca", status: "planlandi", public: true, created_at: new Date().toISOString() }
  ];
  return { profiles, passwords: {}, term, meetings, attendance, dues, charges, transactions, projects, posts: [], session: null };
}

function demoStore() {
  let S;
  try { S = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { S = null; }
  if (!S) S = seed();
  // v2 alanları (eski demo verisi olan tarayıcılar için de)
  if (!S.clubEvents) S.clubEvents = [
    { id: uid(), club: "Bölge 2430 Rotaract", title: "Bölge Rotaract buluşması (örnek)", date: addDays(today(), 12), time: "14:00", location: "Ankara", description: "Bölgedeki kulüplerle tanışma ve ortak proje fikirleri.", link: "", created_by: null, created_at: new Date().toISOString() }
  ];
  if (!S.rsvps) S.rsvps = [];
  if (!S.announcements) S.announcements = [];
  if (!S.privates) S.privates = {};
  if (!S.monthlyDues) {
    // Demo: dönemin kalan ayları için de aidat günleri (takvimde her ay görünsün)
    const have = new Set(S.dues.map(d => d.period));
    const [sy, sm] = S.term.start_date.split("-").map(Number);
    for (let i = 0; i < 12; i++) {
      const d = new Date(sy, sm - 1 + i, 1), period = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      if (have.has(period) || period < "2026-09") continue;
      const due = { id: uid(), term_id: S.term.id, label: `${MONTHS_TR[d.getMonth()]} ${d.getFullYear()} aidatı`, period, amount: 250, due_date: `${period}-15`, created_at: new Date().toISOString() };
      S.dues.push(due);
      S.profiles.filter(p => p.status === "active").forEach(p => S.charges.push({ id: uid(), due_id: due.id, member_id: p.id, amount: 250, paid_at: null }));
    }
    S.monthlyDues = true;
  }
  if (!S.albums) { S.albums = []; S.albumPhotos = []; }
  if (!S.donations) S.donations = [];
  if (!S.kgroups) { S.kgroups = []; (S.transactions || []).filter(t => t.group_name).forEach(t => { const kind = String(t.category).startsWith("Proje") ? "proje" : "etkinlik"; if (!S.kgroups.some(g => g.kind === kind && g.name === t.group_name)) S.kgroups.push({ id: uid(), kind, name: t.group_name, created_at: t.date }); }); }
  if (!S.guests) {
    // Demo: 6. toplantıdan beri gelen bir misafir ve 9. toplantıda üye alınmış biri
    const g = { id: uid(), full_name: "Deniz Yılmaz (örnek misafir)", phone: "", email: "", note: "", created_at: new Date().toISOString() };
    S.guests = [g]; S.guestAtt = [];
    S.meetings.filter(m => m.term_no >= 6 && m.date < today()).forEach((m, i) => S.guestAtt.push({ meeting_id: m.id, guest_id: g.id, status: i % 4 === 3 ? "gelmedi" : "geldi", note: "" }));
    const late = S.profiles.find(p => p.full_name === "Metehan Can Çırak"), m9 = S.meetings.find(m => m.term_no === 9);
    if (late && m9) { late.start_meeting_id = m9.id; S.attendance = S.attendance.filter(a => !(a.member_id === late.id && S.meetings.find(m => m.id === a.meeting_id)?.term_no < 9)); }
  }
  if (!S.letters) {
    // Demo: dönemin yayında bir örnek mektubu (Başkan Mektubu)
    const ph = f => ({ path: "demo", url: `../assets/haberler/${f}`, pos: { x: 0.5, y: 0.5 }, zoom: 1 });
    const pages = [
      { id: uid(), layout: "kapak", fields: { issue: "1", period: "Temmuz 2026", title: "Başkan Mektubu", photo: ph("606-toplanti.webp") } },
      { id: uid(), layout: "kunye", fields: { rows: [{ title: "Başkan", name: "Simay Oğuzkurt" }, { title: "Sekreter", name: "Oğulcan Görgülü" }, { title: "Sayman", name: "Umut Ekin Akkuş" }] } },
      { id: uid(), layout: "baskan", fields: { photo: ph("baskan-mektubu-1.webp"), body: "Sevgili Rotaractçılar, yeni dönemimize birlikte başladık. Bu mektup örnek bir metindir.", name: "Simay Oğuzkurt", club: "Ankara Anıttepe Rotaract Kulübü", role: "Başkan" } },
      { id: uid(), layout: "neler-2", fields: { label1: "Döneme Merhaba Partisi", photo1: ph("doneme-merhaba-partisi.webp"), body1: "Dönemi bir partiyle açtık.", label2: "606. Toplantı", photo2: ph("606-toplanti.webp"), body2: "Toplantımızda gündemi konuştuk." } }
    ];
    const now = new Date().toISOString();
    S.letters = [{ id: uid(), term_id: S.term.id, issue_no: 1, period: "Temmuz 2026", status: "yayinda", pages, folders: [], published_pages: JSON.parse(JSON.stringify(pages)), published_at: now, updated_at: now, updated_by: null }];
  }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { throw new Error("Tarayıcı depolaması dolu. Daha küçük bir fotoğraf deneyin."); } };
  save();
  const me = () => S.profiles.find(p => p.id === S.session) || null;
  const need = (panel, mode = "edit") => { if (!can(me(), panel, mode)) throw new Error("Bu işlem için yetkiniz yok."); };
  // Görünüm dönemi: null = aktif dönem; plan modunda 2027-28 taslak dönemi
  let VT = null;
  const curT = () => VT || S.term;
  const inT = x => (x.term_id || S.term.id) === curT().id;
  const planner = () => hasRole(me(), "asbaskan");
  const PLAN_PANELS = ["aidat", "kasa", "projeler"];
  const needT = (panel, mode = "edit") => { if (VT && planner() && PLAN_PANELS.includes(panel)) return; need(panel, mode); };
  const needAlbums = () => { if (!(can(me(), "arsiv-yonetim", "edit") || hasAnyRole(me()))) throw new Error("Bu işlem için yetkiniz yok."); };
  const clone = x => JSON.parse(JSON.stringify(x));

  return {
    mode: "demo",
    async demoAccounts() { return S.profiles.map(p => ({ email: p.email, label: p.full_name, title: p.title })); },
    demoPassword: DEMO_PASSWORD,
    resetDemo() { localStorage.removeItem(KEY); },
    async signUp({ full_name, phone, birth_date, email, password }) {
      email = (email || "").trim().toLowerCase();
      if (!full_name || !email || !password) throw new Error("Ad, e-posta ve şifre zorunlu.");
      if (password.length < 8) throw new Error("Şifre en az 8 karakter olmalı.");
      if (S.profiles.some(p => p.email === email)) throw new Error("Bu e-posta ile zaten bir hesap var.");
      const p = { id: uid(), full_name, phone, email, photo_url: "", title: "Üye", roles: [], past_president: false, status: "pending", birth_date: birth_date || null, profession: "", joined_at: today(), created_at: new Date().toISOString() };
      S.profiles.push(p); S.passwords[email] = await sha(password); S.session = p.id; save(); return clone(p);
    },
    async signIn(email, password) {
      email = (email || "").trim().toLowerCase();
      const p = S.profiles.find(x => x.email === email);
      const ok = p && (S.passwords[email] ? S.passwords[email] === await sha(password) : password === DEMO_PASSWORD);
      if (!ok) throw new Error("E-posta ya da şifre hatalı.");
      S.session = p.id; save(); return clone(p);
    },
    async signOut() { S.session = null; save(); },
    async resetPassword() { throw new Error("Demo modunda şifre sıfırlama yok. Demo hesaplarına giriş ekranındaki isimlere tıklayarak girebilirsin."); },
    async updatePassword(password) {
      if ((password || "").length < 8) throw new Error("Şifre en az 8 karakter olmalı.");
      const m = me(); if (!m) throw new Error("Önce giriş yap."); S.passwords[m.email] = await sha(password); save();
    },
    onRecovery() {},
    async me() { return me() ? clone(me()) : null; },

    async listMembers() { return clone(S.profiles); },

    // Fotoğraf arşivi (demo: küçük resimler bu tarayıcıda saklanır; tam boy da küçük resimdir)
    async listAlbums() {
      if (!me() || me().status !== "active") return [];
      return clone(S.albums).map(a => ({ ...a, photo_count: S.albumPhotos.filter(p => p.album_id === a.id).length, cover_url: a.cover_path || null }));
    },
    async getAlbum(id) { const a = S.albums.find(x => x.id === id); return a ? clone(a) : null; },
    async createAlbum({ type, name, date }) {
      needAlbums();
      if (!(name || "").trim() || !date) throw new Error("Etkinlik adı ve tarihi zorunlu.");
      const a = { id: uid(), type, name: name.trim(), date, cover_path: null, created_by: me().id, created_at: new Date().toISOString() };
      S.albums.push(a); save(); return clone(a);
    },
    async updateAlbum(id, patch) { needAlbums(); Object.assign(S.albums.find(a => a.id === id), patch); save(); },
    async deleteAlbum(id) { needAlbums(); if (!["pr", "baskan", "sekreter"].some(r => hasRole(me(), r))) throw new Error("Klasörü yalnızca HİTK, Başkan ya da Sekreter silebilir."); S.albums = S.albums.filter(a => a.id !== id); S.albumPhotos = S.albumPhotos.filter(p => p.album_id !== id); save(); },
    async listPhotos(albumId) {
      return clone(S.albumPhotos.filter(p => p.album_id === albumId)).map(p => ({ ...p, thumb_url: p.data, url: p.data, uploader: S.profiles.find(x => x.id === p.uploaded_by)?.full_name || "" }));
    },
    async uploadAlbumPhoto(albumId, file) {
      if (me()?.status !== "active") throw new Error("Fotoğraf yüklemek için aktif üye olmalısın.");
      const p = await preparePhoto(file);
      const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(p.thumb); });
      const row = { id: uid(), album_id: albumId, path: "", thumb_path: "", data, width: p.width, height: p.height, uploaded_by: me().id, created_at: new Date().toISOString() };
      S.albumPhotos.push(row);
      const a = S.albums.find(x => x.id === albumId); if (a && !a.cover_path) a.cover_path = data;
      save(); return clone(row);
    },
    async deleteAlbumPhoto(photo) {
      const m = me(); if (!(photo.uploaded_by === m?.id || ["pr", "baskan", "sekreter"].some(r => hasRole(m, r)))) throw new Error("Bu fotoğrafı yalnızca yükleyen kişi, HİTK, Başkan ya da Sekreter silebilir.");
      S.albumPhotos = S.albumPhotos.filter(p => p.id !== photo.id);
      const a = S.albums.find(x => x.id === photo.album_id); if (a && a.cover_path === photo.data) a.cover_path = S.albumPhotos.find(p => p.album_id === a.id)?.data || null;
      save();
    },
    // Demo: kendi şifresini belirleyenler + örnek olarak listenin ilk yarısı "şifre oluşturdu" sayılır.
    async listAccounts() {
      const m = me(); if (!(hasRole(m, "baskan") || m?.past_president || hasRole(m, "sekreter"))) return null;
      return S.profiles.map((p, i) => ({ id: p.id, has_password: !!S.passwords[p.email] || i % 2 === 0, last_sign_in_at: null }));
    },
    async updateMember(id, patch) {
      const m = me(), p = S.profiles.find(x => x.id === id);
      { const cur = S.profiles.find(p => p.id === id), m = me();
        if (cur && !m?.is_owner && ((patch.roles && ["baskan", "asbaskan"].some(r => patch.roles.includes(r) !== (cur.roles || []).includes(r))) || (patch.past_president !== undefined && !!patch.past_president !== !!cur.past_president)))
          throw new Error("Başkan, asbaşkan ve geçmiş dönem başkanı görevlerini yalnızca site sahibi değiştirebilir."); }
      if (!p) throw new Error("Üye bulunamadı.");
      const admin = hasRole(m, "baskan");
      if (!admin && m?.id !== id) throw new Error("Bu işlem için yetkiniz yok.");
      const allowed = admin ? Object.keys(patch) : ["full_name", "phone", "photo_url", "birth_date", "profession", "instagram"];
      allowed.forEach(k => { if (k in patch && k !== "blood_type") p[k] = patch[k]; });
      if ("blood_type" in patch) S.privates[id] = { ...(S.privates[id] || {}), blood_type: patch.blood_type };
      save(); return clone(p);
    },
    async addMember(d) {
      if (!hasRole(me(), "baskan")) throw new Error("Bu işlem için yetkiniz yok.");
      const email = (d.email || "").trim().toLowerCase();
      if (!d.full_name) throw new Error("Ad soyad zorunlu.");
      if (email && S.profiles.some(p => p.email === email)) throw new Error("Bu e-posta ile zaten bir üye var.");
      const p = { id: uid(), full_name: d.full_name.trim(), phone: d.phone || "", email, photo_url: "", title: d.title || "Üye", roles: [], past_president: false, status: "active", birth_date: d.birth_date || null, profession: d.profession || "", instagram: d.instagram || "", joined_at: d.joined_at || today(), created_at: new Date().toISOString() };
      S.profiles.push(p);
      if (d.blood_type) S.privates[p.id] = { blood_type: d.blood_type };
      save(); return clone(p);
    },
    async getPrivate(id) {
      const m = me();
      if (!(m?.id === id || hasRole(m, "baskan") || (m?.status === "active" && m.past_president))) return {};
      return clone(S.privates[id] || {});
    },
    async approveMember(id) { return this.updateMember(id, { status: "active" }); },
    async uploadPhoto(id, file) {
      const url = await squareDataUrl(file, 360);
      await this.updateMember(id, { photo_url: url }); return url;
    },

    async getTerm() { return clone(curT()); },
    async updateTerm(patch) {
      if (!(VT && planner()) && !(can(me(), "kasa", "edit") || can(me(), "yoklama", "edit"))) throw new Error("Bu işlem için yetkiniz yok.");
      Object.assign(curT(), patch); save(); return clone(curT());
    },
    setViewTerm(t) { VT = t ? (S.planTerm && S.planTerm.id === t.id ? S.planTerm : null) : null; },
    getViewTerm() { return VT ? clone(VT) : null; },
    async ensurePlanTerm() {
      if (!planner()) throw new Error("Planlama yalnızca asbaşkana açık.");
      S.planTerm ||= { id: uid(), name: "2027-28", start_date: "2027-07-01", meeting_count: 24, club_meeting_offset: (S.term.club_meeting_offset || 599) + (S.term.meeting_count || 24), opening_balance: 0, is_current: false };
      save(); return clone(S.planTerm);
    },
    async getPlanNotes() { if (!planner() || !S.planTerm) throw new Error("Bu işlem için yetkiniz yok."); return ((S.planNotes ||= {})[S.planTerm.id]) || ""; },
    async savePlanNotes(text) { if (!planner() || !S.planTerm) throw new Error("Bu işlem için yetkiniz yok."); (S.planNotes ||= {})[S.planTerm.id] = String(text || ""); save(); },
    async listPlanItems(kind) {
      if (!planner() || !S.planTerm) throw new Error("Bu işlem için yetkiniz yok.");
      if (!S.planItems) { S.planItems = demoPlanItems(); save(); }
      return clone(S.planItems.filter(i => !kind || i.kind === kind)).sort((a, b) => a.sort - b.sort);
    },
    async savePlanItem(it) {
      if (!planner() || !S.planTerm) throw new Error("Bu işlem için yetkiniz yok.");
      S.planItems ||= demoPlanItems();
      if (it.id) Object.assign(S.planItems.find(x => x.id === it.id), clone(it));
      else { it = { grp: null, note: null, d1: null, d2: null, done: false, status: "", data: {}, sort: 9999, ...clone(it), id: uid() }; S.planItems.push(it); }
      save(); return clone(S.planItems.find(x => x.id === it.id));
    },
    async deletePlanItem(id) { if (!planner()) throw new Error("Bu işlem için yetkiniz yok."); S.planItems = (S.planItems || []).filter(x => x.id !== id); save(); },
    async getBoardPlanView() {
      const m = me(); if (!(planner() || (m?.status === "active" && m.past_president))) throw new Error("Bu işlem için yetkiniz yok.");
      return { slots: clone(((S.boardPlans ||= {})[S.planTerm?.id]) || {}) };
    },
    async getBoardPlan() { if (!planner()) throw new Error("Bu işlem için yetkiniz yok."); const t = S.planTerm; return { slots: clone(((S.boardPlans ||= {})[t?.id]) || {}) }; },
    async saveBoardPlan(slots) { if (!planner() || !S.planTerm) throw new Error("Bu işlem için yetkiniz yok."); (S.boardPlans ||= {})[S.planTerm.id] = clone(slots); save(); },
    async listMeetings() { return clone(S.meetings.filter(m => (m.term_id || S.term.id) === curT().id)).sort((a, b) => a.term_no - b.term_no); },
    async updateMeeting(id, patch) { need("yoklama"); Object.assign(S.meetings.find(m => m.id === id), patch); save(); },
    async addMeeting(m) {
      need("yoklama");
      const list = S.meetings.filter(x => (x.term_id || S.term.id) === curT().id), last = list.sort((a, b) => a.term_no - b.term_no).at(-1);
      const n = { id: uid(), term_id: curT().id, term_no: (last?.term_no || 0) + 1, club_no: (last?.club_no || 0) + 1, note: "", ...m };
      S.meetings.push(n); save(); return clone(n);
    },
    async listAttendance() {
      const m = me();
      return clone(can(m, "yoklama") ? S.attendance : S.attendance.filter(a => a.member_id === m?.id));
    },
    async setAttendance(meeting_id, member_id, status, note = "") {
      need("yoklama");
      S.attendance = S.attendance.filter(a => !(a.meeting_id === meeting_id && a.member_id === member_id));
      if (status) S.attendance.push({ meeting_id, member_id, status, note, updated_at: new Date().toISOString() });
      save();
    },
    // Misafir iletişim bilgileri: yoklama/duyuru görevlileri ve tüm komite başkanları.
    async listGuests() { const m = me(); return can(m, "yoklama") || can(m, "duyuru") || ["hizmet", "uyelik", "uluslararasi", "pr", "kulup", "meslek", "afet", "hobi", "interact"].some(r => hasRole(m, r)) ? clone(S.guests) : []; },
    async listGuestNames() { return (S.guests || []).map(g => g.full_name); },
    async getSetting(key) { return (S.settings ||= {})[key] ?? null; },
    async setSetting(key, value) {
      const m = me(), k = String(key);
      if (k.startsWith("komite_notes_")) { if (!(hasRole(m, k.slice(13)) || hasRole(m, "baskan"))) throw new Error("Bu komitenin notlarını yalnızca komite başkanı düzenler."); }
      else if (k === "letter_kunye") need("mektup");
      else need("wa-aidat");
      (S.settings ||= {})[key] = value; save();
    },
    async listNews() {
      if (S.news) return clone(S.news);
      const get = async u => new DOMParser().parseFromString(await (await fetch(u)).text(), "text/html");
      const [tr, en] = await Promise.all([get("../index.html"), get("../en/index.html")]);
      const TRM = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
      const iso = t => { const m = String(t).trim().match(/^(\d{1,2})\s+(\S+)\s+(\d{4})$/); const i = m ? TRM.indexOf(m[2]) : -1; return i < 0 ? "" : `${m[3]}-${String(i + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`; };
      const E = [...en.querySelectorAll(".news .post")];
      return [...tr.querySelectorAll(".news .post")].map((p, i) => { const img = p.querySelector("img"), e = E[i];
        return { date: iso(p.querySelector("time")?.textContent), title_tr: p.querySelector("h3")?.textContent || "", text_tr: p.querySelector("p")?.textContent || "", alt_tr: img?.alt || "",
          title_en: e?.querySelector("h3")?.textContent || "", text_en: e?.querySelector("p")?.textContent || "", alt_en: e?.querySelector("img")?.alt || "",
          link: p.getAttribute("href") || "", img: (img?.getAttribute("src") || "").replace(/^(\.\.\/)+/, ""), pos: +((img?.getAttribute("style") || "").match(/50%\s+(\d+)%/)?.[1] ?? 50),
          bg: ((p.querySelector(".art")?.getAttribute("style") || "").match(/background:(linear-gradient\([^;]*\))/) || [])[1] || "" }; });
    },
    async quizPool() { throw new Error("Canlı quiz demo modunda çalışmaz; gerçek panelde dene."); },
    async publishNews(items) { if (!hasRole(me(), "pr")) throw new Error("Haberleri yalnızca Halkla İlişkiler ve Tanıtım görevlisi düzenler."); S.news = items.map(({ image_data, image_ext, preview, ...it }) => ({ ...it, img: image_data ? "" : it.img })).sort((a, b) => b.date.localeCompare(a.date)); save(); return { status: "yayinlandi" }; },
    async listSiteEdits() { return clone((S.siteEdits ||= []).slice().sort((a, b) => b.created_at.localeCompare(a.created_at))); },
    async siteEdit(body) {
      const list = (S.siteEdits ||= []), m = me(), now = new Date().toISOString();
      const find = id => { const x = list.find(r => r.id === id); if (!x) throw new Error("Kayıt bulunamadı."); return x; };
      if (body.action === "propose") {
        const q = body.prompt.match(/["“](.+?)["”].*?["“](.+?)["”]/);
        const row = { id: uid(), created_at: now, session_id: body.session_id, user_id: m.id, user_name: m.full_name, prompt: body.prompt, model: "demo",
          reply: q ? "Demo: metni değiştiren bir öneri hazırladım. Gerçek panelde yapay zekâ sitedeki karşılığını bulur." : "Demo modunda yapay zekâ çalışmaz. Değiştirmek istediğin metni ve yenisini tırnak içinde yazarsan örnek bir öneri gösteririm.",
          edits: q ? [{ file: "index.html", old_str: q[1], new_str: q[2] }] : [], status: q ? "onerildi" : "yanit" };
        list.push(row); save(); return clone(row);
      }
      if (body.action === "direct") {
        const row = { id: uid(), created_at: now, session_id: uid(), user_id: m.id, user_name: m.full_name, model: "dogrudan", prompt: `Doğrudan düzenleme (${body.edits.length} metin)${body.note ? ": " + body.note : ""}`,
          reply: body.note || null, edits: body.edits, status: "yayinlandi", published_at: now, commit_urls: [] };
        list.push(row); save(); return clone(row);
      }
      const row = find(body.id);
      if (body.action === "publish") { Object.assign(row, { status: "yayinlandi", published_at: now, commit_urls: [] }); }
      else if (body.action === "reject") { row.status = "reddedildi"; }
      else if (body.action === "revert") { const n = { ...row, id: uid(), created_at: now, revert_of: row.id, prompt: "Geri al: " + row.prompt, reply: "Önceki değişikliğin tersi hazır.", status: "onerildi", published_at: null, edits: row.edits.map(e => ({ file: e.file, old_str: e.new_str, new_str: e.old_str })) }; list.push(n); save(); return clone(n); }
      save(); return clone(row);
    },
    async saveGuest(g) {
      need("yoklama");
      if (!(g.full_name || "").trim()) throw new Error("Misafirin adını yaz.");
      const ex = g.id && S.guests.find(x => x.id === g.id);
      if (ex) { Object.assign(ex, g); save(); return clone(ex); }
      const n = { id: uid(), full_name: g.full_name.trim(), phone: g.phone || "", email: g.email || "", note: g.note || "", created_at: new Date().toISOString() };
      S.guests.push(n); save(); return clone(n);
    },
    // Misafiri üye yap (demo): profil + devam aktarımı + üyelik tarihinden sonraki taksitler borç + misafir silinir.
    async convertGuest({ guest_id, full_name, email, phone, joined_at }) {
      if (!hasRole(me(), "baskan")) throw new Error("Üye almak için Başkan yetkisi gerekiyor.");
      const g = S.guests.find(x => x.id === guest_id); if (!g) throw new Error("Misafir bulunamadı.");
      const p = await this.addMember({ full_name, email, phone, joined_at, title: "Üye" });
      const atts = S.guestAtt.filter(a => a.guest_id === guest_id);
      atts.forEach(a => { if (!S.attendance.some(x => x.meeting_id === a.meeting_id && x.member_id === p.id)) S.attendance.push({ meeting_id: a.meeting_id, member_id: p.id, status: a.status, note: a.note || "", updated_at: new Date().toISOString() }); });
      const firstMeet = atts.map(a => S.meetings.find(m => m.id === a.meeting_id)).filter(Boolean).sort((x, y) => String(x.date).localeCompare(String(y.date)))[0]
        || S.meetings.filter(m => m.date >= joined_at).sort((x, y) => String(x.date).localeCompare(String(y.date)))[0];
      const prof = S.profiles.find(x => x.id === p.id); prof.joined_at = joined_at; if (firstMeet) prof.start_meeting_id = firstMeet.id;
      const fee = newMemberFee(S.meetings.filter(m => (m.term_id || S.term.id) === S.term.id), joined_at, S.term.start_date);
      fee.parts.forEach(x => {
        let d = S.dues.find(y => y.kind === x.kind && (y.term_id || S.term.id) === S.term.id);
        if (!d) S.dues.push(d = { id: uid(), term_id: S.term.id, label: x.label, period: null, amount: 0, due_date: null, kind: x.kind, created_at: new Date().toISOString() });
        S.charges.push({ id: uid(), due_id: d.id, member_id: p.id, amount: x.amount, due_date: x.due_date, detail: { items: fee.items, total: fee.total, parts: fee.parts.length }, paid_at: null });
      });
      S.guests = S.guests.filter(x => x.id !== guest_id); S.guestAtt = S.guestAtt.filter(a => a.guest_id !== guest_id);
      save(); return { profile: clone(prof), attendance: atts.length, charges: fee.parts.length, total: fee.total };
    },
    async updateGuestInfo(id, patch) {
      need("yoklama");
      const g = S.guests.find(x => x.id === id); if (!g) throw new Error("Misafir bulunamadı.");
      const { blood_type, ...rest } = patch;
      if (!(rest.full_name || g.full_name || "").trim()) throw new Error("Misafirin adını yaz.");
      Object.assign(g, rest);
      if (blood_type !== undefined) (S.guestPrivates ||= {})[id] = { blood_type };
      save(); return clone(g);
    },
    async setGuestStart(id, meetingId) { need("yoklama"); const g = S.guests.find(x => x.id === id); if (!g) throw new Error("Misafir bulunamadı."); g.start_meeting_id = meetingId || null; save(); },
    async listBloodTypes() { if (!hasRole(me(), "baskan")) return { members: {}, guests: {} }; const pick = o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, v?.blood_type || ""])); return { members: pick(S.privates), guests: pick(S.guestPrivates) }; },
    async sendLoginMails(ids, gids = []) { if (!(hasRole(me(), "baskan") || hasRole(me(), "sekreter"))) throw new Error("Bu işlem için Başkan ya da Sekreter yetkisi gerekiyor."); const ps = [...S.profiles.filter(p => ids.includes(p.id)), ...S.guests.filter(g => gids.includes(g.id)).map(g => ({ ...g, full_name: g.full_name + " (misafir)" }))]; S.guests.filter(g => gids.includes(g.id) && g.email && !g.user_id).forEach(g => { g.user_id = "demo-" + uid(); }); save(); return { ok: true, sent: ps.filter(p => p.email).map(p => p.full_name), skipped: ps.filter(p => !p.email).map(p => ({ name: p.full_name, reason: "e-posta adresi yok" })) }; },
    async inviteGuest(guest_id) { if (!(hasRole(me(), "baskan") || hasRole(me(), "sekreter"))) throw new Error("Misafir davet etmek için Başkan ya da Sekreter yetkisi gerekiyor."); const g = S.guests.find(x => x.id === guest_id); if (!g) throw new Error("Misafir bulunamadı."); if (!g.email) throw new Error("Önce misafirin e-posta adresini kaydedin."); g.user_id = "demo-" + uid(); save(); return { ok: true }; },
    async updateMyGuest() { throw new Error("Demo modunda misafir hesabıyla giriş yok."); },
    async uploadGuestPhoto() { throw new Error("Demo modunda misafir hesabıyla giriş yok."); },
    async getGuestPrivate(id) { return can(me(), "yoklama") ? clone((S.guestPrivates || {})[id] || {}) : {}; },
    async deleteMember(id) {
      if (!hasRole(me(), "baskan")) throw new Error("Üyeyi yalnızca Başkan silebilir.");
      if (id === me().id) throw new Error("Kendi hesabını silemezsin.");
      S.profiles = S.profiles.filter(m => m.id !== id); save();
    },
    async deleteGuest(id) { need("yoklama"); S.guests = S.guests.filter(g => g.id !== id); S.guestAtt = S.guestAtt.filter(a => a.guest_id !== id); save(); },
    async listGuestAttendance() { return can(me(), "yoklama") ? clone(S.guestAtt) : []; },
    async listGuestPhotos() { return (S.guests || []).filter(g => g.photo_url).map(g => ({ id: g.id, full_name: g.full_name, photo_url: g.photo_url })); },
    async setGuestAttendance(meeting_id, guest_id, status) {
      need("yoklama");
      S.guestAtt = S.guestAtt.filter(a => !(a.meeting_id === meeting_id && a.guest_id === guest_id));
      if (status) S.guestAtt.push({ meeting_id, guest_id, status, note: "", updated_at: new Date().toISOString() });
      save();
    },

    async listDues() { return clone(S.dues.filter(inT)); },
    async createDue({ label, period, amount, due_date, member_ids }) {
      needT("aidat");
      const d = { id: uid(), term_id: curT().id, label, period, amount: +amount, due_date, created_at: new Date().toISOString() };
      S.dues.push(d);
      // Taslak dönemde taksit kimseye borç yazılmaz (dönem aktif olunca üretilir)
      (VT ? [] : member_ids).forEach(mid => S.charges.push({ id: uid(), due_id: d.id, member_id: mid, amount: +amount, paid_at: null }));
      save(); return clone(d);
    },
    async deleteDue(id) { needT("aidat"); S.dues = S.dues.filter(d => d.id !== id); S.charges = S.charges.filter(c => c.due_id !== id); save(); },
    async listCharges() { const m = me(), ids = new Set(S.dues.filter(inT).map(d => d.id)); return clone((can(m, "aidat") || (VT && planner()) ? S.charges : S.charges.filter(c => c.member_id === m?.id)).filter(c => ids.has(c.due_id))); },
    async setChargePaid(id, paid_at) { need("aidat"); S.charges.find(c => c.id === id).paid_at = paid_at; save(); },

    async listTransactions() { needT("kasa", "view"); return clone(S.transactions.filter(inT)); },
    async addTransaction(t) {
      needT("kasa"); const x = { id: uid(), term_id: curT().id, ...t, amount: +t.amount }; S.transactions.push(x);
      // Kasaya "Bağış" kategorisinde gider girilince bağış listesine aktarılır (canlıda veritabanı tetikleyicisi yapar)
      if (!VT && x.kind === "gider" && (x.category === "Bağış" || String(x.category).startsWith("Bağış – "))) S.donations.push({ id: uid(), tx_id: x.id, date: x.date, fund: x.donation_fund || null, on_behalf: x.donation_for || null, amount: x.amount, note: x.description, district_form_at: null, created_at: new Date().toISOString() });
      save(); return clone(x);
    },
    async deleteTransaction(id) { needT("kasa"); S.transactions = S.transactions.filter(t => t.id !== id); S.donations = S.donations.filter(d => d.tx_id !== id); save(); },
    async listKasaGroups() { needT("kasa", "view"); return clone(S.kgroups.filter(inT)); },
    async addKasaGroup(kind, name) { needT("kasa"); if (S.kgroups.some(g => inT(g) && g.kind === kind && g.name === name)) throw new Error("Bu adla bir kayıt zaten var."); const g = { id: uid(), term_id: curT().id, kind, name, created_at: new Date().toISOString() }; S.kgroups.push(g); save(); return clone(g); },
    async deleteKasaGroup(id) { needT("kasa"); const g = S.kgroups.find(x => x.id === id); S.kgroups = S.kgroups.filter(x => x.id !== id); if (g) S.transactions = S.transactions.filter(t => t.group_name !== g.name); save(); },
    async listDonations() { need("bagis", "view"); return clone(S.donations).sort((a, b) => b.date.localeCompare(a.date)); },
    async updateDonation(id, patch) { need("bagis"); Object.assign(S.donations.find(d => d.id === id), patch); save(); },
    async updateProjectForm(id, patch) { need("proje-form"); Object.assign(S.projects.find(p => p.id === id), patch); save(); },
    async createProjectForm(d) { need("proje-form"); const p = { id: uid(), kind: "hizmet", status: "tamamlandi", public: false, owner: me().full_name, created_at: new Date().toISOString(), ...d }; S.projects.push(p); save(); return clone(p); },

    async listProjects() { if (!(VT && planner()) && !can(me(), "proje-form", "view")) need("projeler", "view"); return clone(S.projects.filter(inT)); },
    async saveProject(p) {
      needT("projeler");
      if (p.id) Object.assign(S.projects.find(x => x.id === p.id), p);
      else { p = { ...p, id: uid(), term_id: curT().id, created_at: new Date().toISOString() }; S.projects.push(p); }
      save(); return clone(p);
    },
    async deleteProject(id) { needT("projeler"); S.projects = S.projects.filter(p => p.id !== id); save(); },
    // Ortak takvim: her aktif üye tüm projeleri görür
    async listCalendarProjects() { if (me()?.status !== "active") return []; return clone(S.projects.filter(inT)); },

    // Diğer kulüplerin etkinlikleri
    async listClubEvents() { return clone(S.clubEvents).sort((a, b) => a.date.localeCompare(b.date)); },
    async saveClubEvent(e) {
      const m = me(); if (m?.status !== "active") throw new Error("Bu işlem için yetkiniz yok.");
      if (e.id) {
        const x = S.clubEvents.find(z => z.id === e.id);
        if (x.created_by !== m.id && !hasRole(m, "baskan")) throw new Error("Bu etkinliği yalnızca ekleyen kişi ya da başkan düzenleyebilir.");
        Object.assign(x, e);
      } else { e = { ...e, id: uid(), created_by: m.id, created_at: new Date().toISOString() }; S.clubEvents.push(e); }
      save(); return clone(e);
    },
    async deleteClubEvent(id) {
      const m = me(), x = S.clubEvents.find(z => z.id === id);
      if (!x || (x.created_by !== m?.id && !hasRole(m, "baskan"))) throw new Error("Bu etkinliği yalnızca ekleyen kişi ya da başkan silebilir.");
      S.clubEvents = S.clubEvents.filter(z => z.id !== id); S.rsvps = S.rsvps.filter(r => r.event_id !== id); save();
    },
    async listRsvps() { return clone(S.rsvps); },
    async setRsvp(event_id, status, note = "") {
      const m = me(); if (m?.status !== "active") throw new Error("Bu işlem için yetkiniz yok.");
      S.rsvps = S.rsvps.filter(r => !(r.event_id === event_id && r.member_id === m.id));
      if (status) S.rsvps.push({ event_id, member_id: m.id, status, note, updated_at: new Date().toISOString() });
      save();
    },

    // Duyurular
    async listAnnouncements() { need("duyuru", "view"); return clone(S.announcements).sort((a, b) => b.created_at.localeCompare(a.created_at)); },
    async saveAnnouncement(a) { need("duyuru"); const x = { id: uid(), created_by: S.session, created_at: new Date().toISOString(), ...a }; S.announcements.push(x); save(); return clone(x); },
    async sendAnnouncement() { need("duyuru"); return { ok: false, demo: true }; },

    async listPosts() { need("instagram", "view"); return clone(S.posts); },
    async savePost(p) {
      need("instagram");
      const x = { id: uid(), created_by: S.session, created_at: new Date().toISOString(), ...p, image_url: "" };
      S.posts.push(x); save(); return clone(x);
    },
    async generateCaption(input) { need("instagram"); return { caption: templateCaption(input), source: "sablon" }; },
    async publishInstagram() { need("instagram"); return { ok: false, demo: true }; },

    // Başkan Mektubu
    async listLetters() {
      need("mektup", "view");
      return clone(S.letters.filter(l => l.term_id === S.term.id)).sort((a, b) => b.issue_no - a.issue_no)
        .map(({ id, issue_no, period, status, published_at, updated_at }) => ({ id, issue_no, period, status, published_at, updated_at }));
    },
    async getLetter(id) {
      need("mektup", "view");
      const l = S.letters.find(x => x.id === id); if (!l) throw new Error("Mektup bulunamadı."); return clone(l);
    },
    async deleteLetter(id) {
      if (!hasRole(me(), "baskan")) throw new Error("Sayıları yalnızca Başkan silebilir.");
      const i = S.letters.findIndex(x => x.id === id); if (i < 0) throw new Error("Mektup bulunamadı.");
      S.letters.splice(i, 1); save();
    },
    async createLetter({ issue_no, period }) {
      need("mektup");
      if (S.letters.some(l => l.term_id === S.term.id && l.issue_no === Number(issue_no))) throw new Error("Bu sayı numarası bu dönemde zaten var.");
      const l = { id: uid(), term_id: S.term.id, issue_no: Number(issue_no), period: period || "", status: "taslak", pages: [], folders: [], published_pages: null, published_at: null, updated_at: new Date().toISOString(), updated_by: S.session };
      S.letters.push(l); save(); return clone(l);
    },
    async saveLetter(letter, prevUpdatedAt) {
      need("mektup");
      const l = S.letters.find(x => x.id === letter.id);
      if (!l) throw new Error("Mektup bulunamadı.");
      if (l.updated_at !== prevUpdatedAt) throw conflictError();
      if (S.letters.some(x => x.id !== l.id && x.term_id === l.term_id && x.issue_no === Number(letter.issue_no))) throw new Error("Bu sayı numarası bu dönemde zaten var.");
      Object.assign(l, clone({ period: letter.period, issue_no: letter.issue_no, pages: letter.pages, folders: letter.folders }));
      // Aynı milisaniyede ikinci kayıt olursa damga değişmeyip çakışma kaçmasın
      let ts = new Date().toISOString(); if (ts <= l.updated_at) ts = new Date(Date.parse(l.updated_at) + 1).toISOString();
      l.updated_at = ts; l.updated_by = S.session;
      save(); return clone(l);
    },
    async publishLetter(id) {
      if (!hasRole(me(), "baskan") && !me()?.is_owner) throw new Error("Yalnızca Başkan yayınlayabilir");
      const l = S.letters.find(x => x.id === id); if (!l) throw new Error("Mektup bulunamadı.");
      const now = new Date().toISOString();
      l.status = "yayinda"; l.published_pages = clone(l.pages); l.published_at = l.published_at || now; l.updated_at = now; save(); return clone(l);
    },
    async unpublishLetter(id) {
      if (!hasRole(me(), "baskan") && !me()?.is_owner) throw new Error("Yalnızca Başkan yayınlayabilir");
      const l = S.letters.find(x => x.id === id); if (!l) throw new Error("Mektup bulunamadı.");
      l.status = "taslak"; l.published_pages = null; l.published_at = null; l.updated_at = new Date().toISOString(); save(); return clone(l);
    },
    // Demo: görsel veri adresi olarak saklanır (yenilemeden sonra da görünsün)
    async uploadLetterPhoto(letterId, blob) {
      need("mektup");
      const url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(new Error("Fotoğraf okunamadı.")); fr.readAsDataURL(blob); });
      return { path: "demo/" + uid(), url };
    },
    async copyAvatarToLetter(letterId, photoUrl) { need("mektup"); return { path: "demo/" + uid(), url: photoUrl }; },
    async letterAi(items) {
      need("mektup");
      return { texts: items.map(i => letterTemplate(i)), source: "sablon" };
    }
  };
}

/* ---------------------------- SUPABASE ---------------------------- */
async function supabaseStore() {
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/+esm");
  // Oturum yalnızca bu sekmede tutulur (sessionStorage): sekme kapatılınca üyelik oturumu da kapanır.
  // Eskiden localStorage'da kalmış oturum anahtarları temizlenir.
  try { Object.keys(localStorage).filter(k => /^sb-.*-auth-token/.test(k)).forEach(k => localStorage.removeItem(k)); } catch {}
  let authStorage; try { sessionStorage.setItem("ar-t", "1"); sessionStorage.removeItem("ar-t"); authStorage = sessionStorage; } catch { authStorage = undefined; }
  const sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { storage: authStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  const ok = ({ data, error }) => { if (error) throw new Error(trError(error.message)); return data; };
  let cachedTerm = null, viewTerm = null;
  const term = async () => viewTerm || cachedTerm || (cachedTerm = ok(await sb.from("terms").select("*").eq("is_current", true).single()));
  // Dönem süzgeci (dönemi boş eski satırlar aktif döneme aittir)
  const byTerm = (q, t) => viewTerm ? q.eq("term_id", t.id) : q.or(`term_id.is.null,term_id.eq.${t.id}`);
  const fn = async (name, body) => {
    const { data: { session } } = await sb.auth.getSession();
    const res = await fetch(`${CONFIG.SUPABASE_URL}/functions/v1/${name}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}`, apikey: CONFIG.SUPABASE_ANON_KEY },
      body: JSON.stringify(body)
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || "Sunucu isteği başarısız oldu.");
    return j;
  };
  const meId = async () => (await sb.auth.getUser()).data.user?.id;

  return {
    mode: "supabase",
    async signUp({ full_name, phone, birth_date, email, password }) {
      ok(await sb.auth.signUp({ email, password, options: { data: { full_name, phone, birth_date }, emailRedirectTo: location.href.split("#")[0] } }));
      return this.me();
    },
    async signIn(email, password) { ok(await sb.auth.signInWithPassword({ email, password })); return this.me(); },
    async signOut() { await sb.auth.signOut(); },
    async resetPassword(email) { ok(await sb.auth.resetPasswordForEmail((email || "").trim(), { redirectTo: location.origin + location.pathname })); },
    async updatePassword(password) { if ((password || "").length < 8) throw new Error("Şifre en az 8 karakter olmalı."); ok(await sb.auth.updateUser({ password })); },
    onRecovery(cb) { sb.auth.onAuthStateChange(ev => { if (ev === "PASSWORD_RECOVERY") cb(); }); },
    async me() {
      const id = await meId(); if (!id) return null;
      const { data } = await sb.from("profiles").select("*").eq("id", id).maybeSingle();
      if (!data) { const { data: g } = await sb.from("guests").select("*").eq("user_id", id).maybeSingle(); if (g) return guestAsMe(g); }
      const p = data || { id, full_name: "", status: "pending", roles: [] };
      try { const { data: o } = await sb.rpc("is_owner"); if (o === true) p.is_owner = true; } catch {}
      return p;
    },
    async listMembers() { return ok(await sb.from("profiles").select("*").order("full_name")); },

    // Fotoğraf arşivi: "photos" özel deposu; görseller 1 saatlik imzalı adreslerle gösterilir.
    async listAlbums() {
      const rows = ok(await sb.from("albums").select("*, album_photos(count)").order("date", { ascending: false }));
      const covers = rows.map(a => a.cover_path).filter(Boolean);
      const urls = covers.length ? ok(await sb.storage.from("photos").createSignedUrls(covers, 3600)) : [];
      const map = new Map(urls.map(u => [u.path, u.signedUrl]));
      return rows.map(({ album_photos, ...a }) => ({ ...a, photo_count: album_photos?.[0]?.count ?? 0, cover_url: map.get(a.cover_path) || null }));
    },
    async getAlbum(id) { const { data } = await sb.from("albums").select("*").eq("id", id).maybeSingle(); return data; },
    async createAlbum({ type, name, date }) {
      if (!(name || "").trim() || !date) throw new Error("Etkinlik adı ve tarihi zorunlu.");
      return ok(await sb.from("albums").insert({ type, name: name.trim(), date }).select().single());
    },
    async updateAlbum(id, patch) { ok(await sb.from("albums").update(patch).eq("id", id)); },
    async deleteAlbum(id) {
      const photos = ok(await sb.from("album_photos").select("path, thumb_path").eq("album_id", id));
      const paths = photos.flatMap(p => [p.path, p.thumb_path]);
      for (let i = 0; i < paths.length; i += 100) ok(await sb.storage.from("photos").remove(paths.slice(i, i + 100)));
      ok(await sb.from("albums").delete().eq("id", id));
    },
    async listPhotos(albumId) {
      const rows = ok(await sb.from("album_photos").select("*, profiles:uploaded_by(full_name)").eq("album_id", albumId).order("created_at"));
      if (!rows.length) return [];
      const all = rows.flatMap(p => [p.thumb_path, p.path]);
      const map = new Map();
      for (let i = 0; i < all.length; i += 200) ok(await sb.storage.from("photos").createSignedUrls(all.slice(i, i + 200), 3600)).forEach(u => map.set(u.path, u.signedUrl));
      return rows.map(({ profiles, ...p }) => ({ ...p, thumb_url: map.get(p.thumb_path), url: map.get(p.path), uploader: profiles?.full_name || "" }));
    },
    async uploadAlbumPhoto(albumId, file) {
      const p = await preparePhoto(file);
      const id = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
      const path = `${albumId}/${id}.jpg`, thumb_path = `${albumId}/thumb/${id}.jpg`;
      ok(await sb.storage.from("photos").upload(path, p.full, { contentType: "image/jpeg" }));
      ok(await sb.storage.from("photos").upload(thumb_path, p.thumb, { contentType: "image/jpeg" }));
      return ok(await sb.from("album_photos").insert({ album_id: albumId, path, thumb_path, width: p.width, height: p.height, uploaded_by: await meId() }).select().single());
    },
    async deleteAlbumPhoto(photo) {
      ok(await sb.from("album_photos").delete().eq("id", photo.id));
      await sb.storage.from("photos").remove([photo.path, photo.thumb_path]);
    },
    // Kim siteye şifresini oluşturmuş? (member_accounts SQL fonksiyonu; yetkisiz ya da kurulmamışsa null)
    async listAccounts() { const { data, error } = await sb.rpc("member_accounts"); return error || !data?.length ? null : data; },
    async updateMember(id, patch) {
      const { blood_type, ...rest } = patch;
      if (blood_type !== undefined) ok(await sb.from("profile_private").upsert({ member_id: id, blood_type }));
      return Object.keys(rest).length ? ok(await sb.from("profiles").update(rest).eq("id", id).select().single()) : null;
    },
    async approveMember(id) { return this.updateMember(id, { status: "active" }); },
    async uploadPhoto(id, file) {
      const blob = await squareBlob(file, 480);
      const path = `${id}/${Date.now()}.jpg`;
      ok(await sb.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg", upsert: true }));
      const url = sb.storage.from("avatars").getPublicUrl(path).data.publicUrl;
      await this.updateMember(id, { photo_url: url }); return url;
    },
    async getTerm() { return term(); },
    async updateTerm(patch) {
      const t = await term(), row = ok(await sb.from("terms").update(patch).eq("id", t.id).select().single());
      if (viewTerm) viewTerm = row; else cachedTerm = row;
      return row;
    },
    setViewTerm(t) { viewTerm = t || null; },
    getViewTerm() { return viewTerm; },
    async ensurePlanTerm() { return ok(await sb.rpc("ensure_plan_term")); },
    async getBoardPlanView() { return { slots: ok(await sb.rpc("board_plan_view")) || {} }; },
    async listPlanItems(kind) {
      const t = await term(); if (!viewTerm) throw new Error("Önce planlama moduna gir.");
      let q = sb.from("term_plan_items").select("*").eq("term_id", t.id); if (kind) q = q.eq("kind", kind);
      return ok(await q.order("sort").order("created_at"));
    },
    async savePlanItem(it) {
      const t = await term(); if (!viewTerm) throw new Error("Önce planlama moduna gir.");
      const { id, ...rest } = it; rest.updated_at = new Date().toISOString();
      return id ? ok(await sb.from("term_plan_items").update(rest).eq("id", id).select().single())
                : ok(await sb.from("term_plan_items").insert({ sort: 9999, ...rest, term_id: t.id }).select().single());
    },
    async deletePlanItem(id) { ok(await sb.from("term_plan_items").delete().eq("id", id)); },
    async getPlanNotes() {
      const t = await term(); if (!viewTerm) throw new Error("Önce planlama moduna gir.");
      const d = ok(await sb.from("term_board_plans").select("notes").eq("term_id", t.id).maybeSingle());
      return d?.notes || "";
    },
    async savePlanNotes(text) {
      const t = await term(); if (!viewTerm) throw new Error("Önce planlama moduna gir.");
      ok(await sb.from("term_board_plans").upsert({ term_id: t.id, notes: String(text || ""), updated_at: new Date().toISOString(), updated_by: await meId() }));
    },
    async getBoardPlan() {
      const t = await term(); if (!viewTerm) throw new Error("Önce planlama moduna gir.");
      const d = ok(await sb.from("term_board_plans").select("slots").eq("term_id", t.id).maybeSingle());
      return { slots: d?.slots || {} };
    },
    async saveBoardPlan(slots) {
      const t = await term(); if (!viewTerm) throw new Error("Önce planlama moduna gir.");
      ok(await sb.from("term_board_plans").upsert({ term_id: t.id, slots, updated_at: new Date().toISOString(), updated_by: await meId() }));
    },
    async listMeetings() { const t = await term(); return ok(await sb.from("meetings").select("*").eq("term_id", t.id).order("term_no")); },
    async updateMeeting(id, patch) { ok(await sb.from("meetings").update(patch).eq("id", id)); },
    async addMeeting(m) {
      const t = await term();
      const { data: last } = await sb.from("meetings").select("term_no, club_no").eq("term_id", t.id).order("term_no", { ascending: false }).limit(1).maybeSingle();
      let club = last?.club_no;
      if (!club) { const { data: g } = await sb.from("meetings").select("club_no").order("club_no", { ascending: false }).limit(1).maybeSingle(); club = g?.club_no || 0; }
      return ok(await sb.from("meetings").insert({ term_id: t.id, term_no: (last?.term_no || 0) + 1, club_no: club + 1, ...m }).select().single());
    },
    async listAttendance() {
      // Yalnızca güncel dönem: aksi halde birkaç dönem sonra PostgREST'in 1000 satır sınırına takılıp istatistikler sessizce bozulur.
      const t = await term();
      return ok(await sb.from("attendance").select("meeting_id,member_id,status,note,meetings!inner(term_id)").eq("meetings.term_id", t.id));
    },
    async setAttendance(meeting_id, member_id, status, note = "") {
      if (!status) ok(await sb.from("attendance").delete().match({ meeting_id, member_id }));
      else ok(await sb.from("attendance").upsert({ meeting_id, member_id, status, note, updated_at: new Date().toISOString() }));
    },
    async listGuests() { return ok(await sb.from("guests").select("*").order("full_name")); },
    // Yalnızca adlar (telefon/e-posta yok): HİTK de okuyabilir
    async listGuestNames() { return (ok(await sb.rpc("guest_names")) || []).map(r => r.full_name); },
    async listGuestPhotos() { return ok(await sb.rpc("guest_photos")) || []; },
    async getSetting(key) { const d = ok(await sb.from("app_settings").select("value").eq("key", key).maybeSingle()); return d ? d.value : null; },
    async setSetting(key, value) { ok(await sb.from("app_settings").upsert({ key, value, updated_at: new Date().toISOString(), updated_by: await meId() })); },
    async listSiteEdits() { return ok(await sb.from("site_edits").select("*").order("created_at", { ascending: false }).limit(300)); },
    async siteEdit(body) { return (await fn("site-edit", body)).row; },
    // Anasayfa haberleri (HİTK): GitHub'daki güncel sayfadan okunur; yayınlanınca TR ve EN sayfa birlikte yazılır
    async listNews() { return (await fn("site-edit", { action: "news_get" })).items || []; },
    async publishNews(items) { return (await fn("site-edit", { action: "news", items })).row; },
    // Canlı quiz (HİTK, Sekreter, Başkan, site sahibi)
    async quizPool() { return ok(await sb.rpc("quiz_pool")) || {}; },
    async quizCreate(o) { return ok(await sb.rpc("quiz_create", { p_count: o.count, p_seconds: o.seconds, p_cats: o.cats, p_levels: o.levels })); },
    async quizHost(id) { return ok(await sb.rpc("quiz_host_state", { p_game: id })); },
    async quizAction(action, id, nick) { return ok(await sb.rpc("quiz_" + action, action === "kick" ? { p_game: id, p_nick: nick } : { p_game: id })); },
    // Oyunculara "durum değişti" sinyali (telefonlar ayrıca 2 sn’de bir kendisi de sorar)
    quizChannel(code) { const ch = sb.channel("quiz-" + code); ch.subscribe(); return { ping: () => ch.send({ type: "broadcast", event: "state", payload: {} }).catch(() => {}), close: () => sb.removeChannel(ch) }; },
    async saveGuest(g) {
      if (!(g.full_name || "").trim()) throw new Error("Misafirin adını yaz.");
      const row = { full_name: g.full_name.trim(), phone: g.phone || null, email: g.email || null, note: g.note || null };
      return g.id ? ok(await sb.from("guests").update(row).eq("id", g.id).select().single()) : ok(await sb.from("guests").insert(row).select().single());
    },
    async updateGuestInfo(id, patch) {
      const { blood_type, ...rest } = patch;
      if (!(rest.full_name || "").trim()) throw new Error("Misafirin adını yaz.");
      const row = ok(await sb.from("guests").update(rest).eq("id", id).select().single());
      if (blood_type !== undefined) ok(await sb.from("guest_private").upsert({ guest_id: id, blood_type: blood_type || null }));
      return row;
    },
    async setGuestStart(id, meetingId) { ok(await sb.from("guests").update({ start_meeting_id: meetingId || null }).eq("id", id)); },
    async listBloodTypes() {
      const [m, g] = await Promise.all([sb.from("profile_private").select("member_id, blood_type"), sb.from("guest_private").select("guest_id, blood_type")]);
      return { members: Object.fromEntries((m.data || []).map(r => [r.member_id, r.blood_type || ""])), guests: Object.fromEntries((g.data || []).map(r => [r.guest_id, r.blood_type || ""])) };
    },
    async inviteGuest(guest_id) { return fn("invite-member", { kind: "guest", guest_id }); },
    async sendLoginMails(member_ids, guest_ids = []) { return fn("invite-member", { kind: "login", member_ids, guest_ids }); },
    async updateMyGuest(patch) { return ok(await sb.rpc("update_my_guest", { p: patch })); },
    async uploadGuestPhoto(file) {
      const id = await meId(); const blob = await squareBlob(file, 480);
      const path = `${id}/${Date.now()}.jpg`;
      ok(await sb.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg", upsert: true }));
      const url = sb.storage.from("avatars").getPublicUrl(path).data.publicUrl;
      await this.updateMyGuest({ photo_url: url }); return url;
    },
    async getGuestPrivate(id) { const { data } = await sb.from("guest_private").select("*").eq("guest_id", id).maybeSingle(); return data || {}; },
    async deleteGuest(id) { ok(await sb.from("guests").delete().eq("id", id)); },
    async listGuestAttendance() {
      const t = await term();
      return ok(await sb.from("guest_attendance").select("meeting_id,guest_id,status,note,meetings!inner(term_id)").eq("meetings.term_id", t.id));
    },
    async setGuestAttendance(meeting_id, guest_id, status) {
      if (!status) ok(await sb.from("guest_attendance").delete().match({ meeting_id, guest_id }));
      else ok(await sb.from("guest_attendance").upsert({ meeting_id, guest_id, status, updated_at: new Date().toISOString() }));
    },
    async listDues() { const t = await term(); return ok(await byTerm(sb.from("dues").select("*"), t).order("due_date")); },
    async createDue({ label, period, amount, due_date, member_ids }) {
      const t = await term();
      const d = ok(await sb.from("dues").insert({ term_id: t.id, label, period, amount, due_date }).select().single());
      if (member_ids.length && !viewTerm) {
        const r = await sb.from("charges").insert(member_ids.map(member_id => ({ due_id: d.id, member_id, amount })));
        if (r.error) { await sb.from("dues").delete().eq("id", d.id); ok(r); }
      }
      return d;
    },
    async deleteDue(id) { ok(await sb.from("dues").delete().eq("id", id)); },
    async listCharges() {
      const t = await term();
      const q = sb.from("charges").select("*, dues!inner(term_id)");
      const rows = ok(await q.eq("dues.term_id", t.id)); // v36 sonrası tüm taksitlerin dönemi dolu
      return rows.map(({ dues, ...c }) => c);
    },
    async setChargePaid(id, paid_at) { ok(await sb.from("charges").update({ paid_at }).eq("id", id)); },
    async listTransactions() { const t = await term(); return ok(await sb.from("transactions").select("*").eq("term_id", t.id).order("date")); },
    async addTransaction(t) { const tm = await term(); return ok(await sb.from("transactions").insert({ ...t, term_id: tm.id }).select().single()); },
    async deleteTransaction(id) { ok(await sb.from("transactions").delete().eq("id", id)); },
    async listKasaGroups() { const t = await term(); return ok(await sb.from("kasa_groups").select("*").eq("term_id", t.id).order("created_at")); },
    async addKasaGroup(kind, name) { const t = await term(); return ok(await sb.from("kasa_groups").insert({ term_id: t.id, kind, name }).select().single()); },
    async deleteKasaGroup(id) {
      const t = await term(); const g = ok(await sb.from("kasa_groups").select("*").eq("id", id).single());
      ok(await sb.from("transactions").delete().eq("term_id", t.id).eq("group_name", g.name).like("category", g.kind === "proje" ? "Proje%" : "Etkinlik%"));
      ok(await sb.from("kasa_groups").delete().eq("id", id));
    },
    async listDonations() { return ok(await sb.from("donations").select("*").order("date", { ascending: false })); },
    async updateDonation(id, patch) { ok(await sb.from("donations").update(patch).eq("id", id)); },
    async updateProjectForm(id, patch) { ok(await sb.from("projects").update(patch).eq("id", id)); },
    async createProjectForm(d) { const meP = await this.me(); return ok(await sb.from("projects").insert({ kind: "hizmet", status: "tamamlandi", public: false, owner: meP?.full_name || null, ...d }).select().single()); },
    async listProjects() { const t = await term(); return ok(await byTerm(sb.from("projects").select("*"), t).order("date")); },
    async saveProject(p) {
      const { id, ...rest } = p;
      const t = await term();
      return id ? ok(await sb.from("projects").update(rest).eq("id", id).select().single())
                : ok(await sb.from("projects").insert({ ...rest, term_id: t.id }).select().single());
    },
    async deleteProject(id) { ok(await sb.from("projects").delete().eq("id", id)); },
    async listCalendarProjects() { const t = await term(); return ok(await byTerm(sb.from("projects").select("*"), t).order("date")); },
    async addMember(d) { const r = await fn("invite-member", d); return r.profile; },
    async deleteMember(id) { return await fn("invite-member", { kind: "delete", member_id: id }); },
    // Misafiri üye yap: davet (profil) + sunucuda devam/aidat aktarımı ve misafir kaydının silinmesi.
    async convertGuest({ guest_id, full_name, email, phone, joined_at }) {
      // Panel hesabı olan misafir: aynı hesaba üye profili açılır (yeni davet gitmez)
      const { data: gg } = await sb.from("guests").select("user_id").eq("id", guest_id).maybeSingle();
      let profile;
      if (gg?.user_id) {
        const uid = ok(await sb.rpc("guest_member_profile", { p_guest: guest_id, p_joined: joined_at }));
        profile = ok(await sb.from("profiles").update({ full_name, phone: phone || null }).eq("id", uid).select().single());
      } else profile = (await fn("invite-member", { full_name, email, phone, joined_at, title: "Üye" })).profile;
      const res = ok(await sb.rpc("convert_guest", { p_guest: guest_id, p_member: profile.id, p_joined: joined_at }));
      return { profile, attendance: res?.attendance ?? 0, charges: res?.charges ?? 0, total: res?.total ?? 0 };
    },
    async getPrivate(id) { const { data } = await sb.from("profile_private").select("*").eq("member_id", id).maybeSingle(); return data || {}; },
    async listClubEvents() { return ok(await sb.from("club_events").select("*").order("date")); },
    async saveClubEvent(e) {
      const { id, ...rest } = e;
      return id ? ok(await sb.from("club_events").update(rest).eq("id", id).select().single())
                : ok(await sb.from("club_events").insert(rest).select().single());
    },
    async deleteClubEvent(id) { ok(await sb.from("club_events").delete().eq("id", id)); },
    async listRsvps() { return ok(await sb.from("club_event_rsvps").select("*")); },
    async setRsvp(event_id, status, note = "") {
      const member_id = await meId();
      if (!status) ok(await sb.from("club_event_rsvps").delete().match({ event_id, member_id }));
      else ok(await sb.from("club_event_rsvps").upsert({ event_id, member_id, status, note, updated_at: new Date().toISOString() }));
    },
    async listAnnouncements() { return ok(await sb.from("announcements").select("*").order("created_at", { ascending: false })); },
    async saveAnnouncement(a) { return ok(await sb.from("announcements").insert(a).select().single()); },
    async sendAnnouncement(a) { return fn("announce", a); },
    async listPosts() { return ok(await sb.from("posts").select("*").order("created_at", { ascending: false })); },
    async savePost(p) { return ok(await sb.from("posts").insert({ ...p, created_by: await meId() }).select().single()); },
    async generateCaption(input) {
      try { return await fn("caption", input); }
      catch (e) { return { caption: templateCaption(input), source: "sablon", error: e.message }; }
    },
    async publishInstagram({ blob, blobs, caption, post_id }) {
      const b64 = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(b); });
      const list = blobs && blobs.length ? blobs : [blob];
      // Birden fazla sayfa varsa kaydırmalı (carousel) gönderi olarak paylaşılır.
      const body = list.length > 1 ? { images_base64: await Promise.all(list.map(b64)), caption, post_id } : { image_base64: await b64(list[0]), caption, post_id };
      const j = await fn("instagram-publish", body);
      return { ok: true, ...j };
    },

    // Başkan Mektubu
    async listLetters() {
      const t = await term();
      return ok(await sb.from("letters").select("id,issue_no,period,status,published_at,updated_at").eq("term_id", t.id).order("issue_no", { ascending: false }));
    },
    async getLetter(id) { return ok(await sb.from("letters").select("*").eq("id", id).single()); },
    // Sayıyı ve fotoğraflarını siler (RLS: yalnızca Başkan/sahip). Sitede yayındaysa oradan da kalkar.
    async deleteLetter(id) {
      const gone = ok(await sb.from("letters").delete().eq("id", id).select("id"));
      if (!gone || !gone.length) throw new Error("Sayıları yalnızca Başkan silebilir.");
      try {
        const files = ok(await sb.storage.from("letters").list(id, { limit: 1000 })) || [];
        if (files.length) ok(await sb.storage.from("letters").remove(files.map(f => id + "/" + f.name)));
      } catch (e) { console.warn("Mektup fotoğrafları silinemedi", e); }
    },
    async createLetter({ issue_no, period }) {
      const t = await term();
      return ok(await sb.from("letters").insert({ term_id: t.id, issue_no, period, updated_by: await meId() }).select().single());
    },
    async saveLetter(letter, prevUpdatedAt) {
      const row = ok(await sb.from("letters").update({ period: letter.period, issue_no: letter.issue_no, pages: letter.pages, folders: letter.folders, updated_by: await meId() })
        .eq("id", letter.id).eq("updated_at", prevUpdatedAt).select().maybeSingle());
      if (!row) throw conflictError();
      return row;
    },
    async publishLetter(id) { ok(await sb.rpc("publish_letter", { p_id: id })); },
    async unpublishLetter(id) { ok(await sb.rpc("unpublish_letter", { p_id: id })); },
    async uploadLetterPhoto(letterId, blob) {
      const path = `${letterId}/${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)}.jpg`;
      ok(await sb.storage.from("letters").upload(path, blob, { contentType: "image/jpeg" }));
      return { path, url: sb.storage.from("letters").getPublicUrl(path).data.publicUrl };
    },
    async copyAvatarToLetter(letterId, photoUrl) {
      const res = await fetch(photoUrl);
      if (!res.ok) throw new Error("Profil fotoğrafı alınamadı.");
      return this.uploadLetterPhoto(letterId, await res.blob());
    },
    async letterAi(items) {
      try { return await fn("letter-ai", { items }); }
      catch (e) { return { texts: items.map(i => i.notes || ""), source: "sablon", error: e.message }; }
    }
  };
}

// Kayıt çakışması: başkası araya kayıt yaptı (düzenleyici e.code ile ayırt eder).
function conflictError() {
  const e = new Error("Bu mektubu başka biri kaydetti. Sayfayı yenileyip tekrar deneyin.");
  e.code = "conflict";
  return e;
}

function trError(m) {
  if (/letters_issue_uniq/i.test(m)) return "Bu sayı numarası bu dönemde zaten var.";
  if (/duplicate key|unique constraint/i.test(m)) return "Bu kayıt zaten var.";
  if (/Invalid login credentials/i.test(m)) return "E-posta ya da şifre hatalı.";
  if (/Email not confirmed/i.test(m)) return "E-posta adresinizi doğrulamanız gerekiyor. Gelen kutunuza bakın.";
  if (/already registered/i.test(m)) return "Bu e-posta ile zaten bir hesap var.";
  if (/row-level security|permission denied/i.test(m)) return "Bu işlem için yetkiniz yok.";
  if (/multiple \(or no\) rows|contain 0 rows/i.test(m)) return "Kayıt bulunamadı ya da bu işlem için yetkiniz yok.";
  if (/Password should be/i.test(m)) return "Şifre en az 8 karakter olmalı.";
  return m;
}

/* Fotoğrafı kare kırpıp küçült. */
function loadImg(file) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Fotoğraf okunamadı.")); i.src = URL.createObjectURL(file); });
}
async function squareCanvas(file, size) {
  const img = await loadImg(file); const s = Math.min(img.naturalWidth, img.naturalHeight);
  const c = document.createElement("canvas"); c.width = c.height = size;
  c.getContext("2d").drawImage(img, (img.naturalWidth - s) / 2, Math.max(0, (img.naturalHeight - s) / 3), s, s, 0, 0, size, size);
  return c;
}
// Fotoğraf arşivi: en boy oranını koruyarak küçült (tam boy 2048 px, küçük resim 480 px), JPEG yap.
async function fitCanvas(file, max) {
  const img = await loadImg(file); URL.revokeObjectURL(img.src);
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c;
}
const canvasBlob = (c, q) => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error("Fotoğraf işlenemedi.")), "image/jpeg", q));
async function preparePhoto(file) {
  const full = await fitCanvas(file, 2048), thumb = await fitCanvas(file, 480);
  return { full: await canvasBlob(full, 0.85), thumb: await canvasBlob(thumb, 0.78), width: full.width, height: full.height };
}
async function squareDataUrl(file, size) { return (await squareCanvas(file, size)).toDataURL("image/jpeg", 0.82); }
async function squareBlob(file, size) { const c = await squareCanvas(file, size); return new Promise(r => c.toBlob(r, "image/jpeg", 0.86)); }

export async function createStore() {
  // ?demo ile açılırsa canlı veriye dokunmadan örnek verilerle çalışır.
  const demo = new URLSearchParams(location.search).has("demo");
  return !demo && CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY ? supabaseStore() : demoStore();
}
