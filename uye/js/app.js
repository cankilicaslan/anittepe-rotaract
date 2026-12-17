import * as BP from "./board-plan.js?v=202612171622";
import { termPlanViews, metaForDate, dateState } from "./term-plan.js?v=202612171622";
import { createStore, trDate, guestAsMe, newMemberFee } from "./store.js?v=202612171622";
import { can, hasRole, ROLE_LABELS, ROLE_GROUPS, panelOwners, hasAnyRole } from "./roles.js?v=202612171622";

const app = document.getElementById("app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const TL = n => new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 2 }).format(+n || 0);
// Yerel tarih (toISOString UTC'dir; Türkiye'de gece 03.00'ten önce dünü verirdi).
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const ini = n => (n || "?").split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join("").toLocaleUpperCase("tr");
const avatar = (p, cls = "") => `<span class="avatar ${cls}">${p?.photo_url ? `<img src="${esc(p.photo_url)}" alt="">` : esc(ini(p?.full_name))}</span>`;
const person = p => `<div class="person">${avatar(p)}<div><b>${esc(p.full_name)}</b><span>${esc(p.title || "Üye")}</span></div></div>`;
const pct = x => `%${Math.round(x * 100)}`;
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

let store, me;
// Panelden yapılan her yeni kayıt kulüp Gmail adresine iletilir ve başvurular tablosuna kaydedilir (basvuru fonksiyonu).
async function notifyClubOfSignup(d) {
  if (store.mode === "demo") return;
  const body = `Üye panelinden yeni bir hesap açıldı ve başkan onayı bekliyor.
Ad soyad: ${d.full_name}
Telefon: ${d.phone}
Doğum tarihi: ${d.birth_date ? new Date(d.birth_date + "T12:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }) : "-"}
E-posta: ${d.email}
Tarih: ${new Date().toLocaleString("tr-TR")}
Onaylamak için üye panelinde Üye listesi > Onay bekleyen hesaplar bölümüne bakın: https://anitteperotaract.org/uye/#uyeler`;
  try {
    const r = await fetch(`${CONFIG_URL}/functions/v1/basvuru`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "panel", subject: `Üyelik başvurusu (panel): ${d.full_name}`, body, reply_to: d.email, page: location.href, confirm: { name: d.full_name, lang: "tr" } }) });
    const j = await r.json().catch(() => ({})); if (!j.ok) throw new Error(j.error || r.status);
  } catch (e) { console.warn("Kayıt bildirimi gönderilemedi", e); }
}
// Görünüm önizleme (yalnızca site sahibi görür): başka bir görevlinin panelini onun gözünden gösterir; değişiklik yapılamaz.
let realMe = null, realStore = null, preview = null;
const isRealOwner = () => !!(realMe || me)?.is_owner;
const PREVIEW_GROUPS = () => [
  ...ROLE_GROUPS.map(([g, keys]) => [g === "Komite başkanlığı" ? "Komite başkanları" : g, keys.map(k => [k, ROLE_LABELS[k] + (g === "Komite başkanlığı" ? " Başkanı" : "")])]),
  ["Diğer", [["gdb", "Geçmiş dönem başkanı"], ["uye", "Normal üye"]]]
];
const PREVIEW_ROLES = () => PREVIEW_GROUPS().flatMap(([, list]) => list);
// Bir görevin kendine özel panelleri (menüdeki Yönetim sayfaları). Tanımlı panel yoksa kişi üye görünümünü kullanır.
function rolePages(role) {
  if (role === "uye") return [];
  const fake = { status: "active", roles: role === "gdb" ? [] : [role], past_president: role === "gdb" };
  return PAGES.filter(p => p.id && !p.hidden && (p.panel ? can(fake, p.panel, "view") : (p.id === "site" && (role === "pr" || role === "sayman")) || (p.id === "yk-plan" && role === "gdb"))).map(p => p.label);
}
const rolePagesNote = role => {
  if (role === "baskan") return "Tüm panelleri yönetir";
  if (role === "asbaskan") return "Tüm yönetim panellerini görüntüler · Gelecek dönemi planla";
  const l = rolePages(role);
  return l.length ? l.join(", ") : "Özel panel yok · üye görünümü";
};
function readOnlyStore(st) {
  const block = async () => { throw new Error("Önizleme modunda değişiklik yapılamaz."); };
  return new Proxy(st, { get(t, k) {
    const v = t[k];
    if (k === "me") return async () => JSON.parse(JSON.stringify(me));
    if (typeof v === "function" && /^(save|create|update|delete|set|upload|send|approve|add|reset|publish|unpublish|invite|remove|mark|copy|siteEdit)/.test(String(k)) && k !== "resetDemo" && k !== "setViewTerm") return block;
    return typeof v === "function" ? v.bind(t) : v;
  } });
}
// Misafir hesabı: yalnızca kendi bilgilerini, fotoğrafını ve şifresini değiştirebilir; diğer her şey salt okunur.
const GUEST_WRITES = ["updateMyGuest", "uploadGuestPhoto", "updatePassword", "signOut", "setViewTerm"];
function guestStore(st) {
  const block = async () => { throw new Error("Misafir hesabıyla bu işlem yapılamaz."); };
  return new Proxy(st, { get(t, k) {
    if (k === "__guest") return true;
    if (k === "__raw") return t;
    const v = t[k];
    if (typeof v === "function" && !GUEST_WRITES.includes(k) && /^(save|create|update|delete|set|upload|send|approve|add|reset|publish|unpublish|invite|remove|mark|copy|siteEdit|convert)/.test(String(k))) return block;
    return typeof v === "function" ? v.bind(t) : v;
  } });
}
function startPreview(profile, label) {
  if (realPlanMe) { me = realPlanMe; realPlanMe = null; store.setViewTerm?.(null); }
  realMe = me; realStore = store;
  me = { ...profile, is_owner: false };
  store = readOnlyStore(realStore);
  preview = { label };
  location.hash = "#profil"; render();
}
function endPreview() {
  if (!preview) return;
  realPlanMe = null; realStore?.setViewTerm?.(null);
  me = realMe; store = realStore; realMe = realStore = preview = null;
  location.hash = "#profil"; render();
}
async function previewPicker() {
  const members = (await store.listMembers()).filter(m => m.status === "active" && m.id !== me.id).sort((a, b) => a.full_name.localeCompare(b.full_name, "tr"));
  const guests = (await store.listGuests().catch(() => [])).sort((a, b) => a.full_name.localeCompare(b.full_name, "tr"));
  let d = document.getElementById("pv-dlg"); if (!d) { d = document.createElement("dialog"); d.id = "pv-dlg"; d.className = "bday-dlg"; document.body.appendChild(d); }
  d.innerHTML = `<form method="dialog"><h2>Paneli başka gözle gör</h2>
    <p class="muted" style="margin:0 0 12px">Seçtiğin görevin ya da üyenin panelini, onun gördüğü menü ve yetkilerle açar. Önizlemede hiçbir değişiklik kaydedilmez.</p>
    ${PREVIEW_GROUPS().map(([g, list]) => `<p class="pv-grp">${g}</p><div class="pv-roles">${list.map(([k, l]) => `<button type="button" class="pv-role" data-pr="${k}"><b>${esc(l)}</b><small>${esc(rolePagesNote(k))}</small></button>`).join("")}</div>`).join("")}
    <label class="f" style="margin-top:14px">Belirli bir üye gibi gör<select id="pv-m"><option value="">Üye seç…</option>${members.map(m => `<option value="${m.id}">${esc(m.full_name)}${m.title ? " · " + esc(m.title) : ""}</option>`).join("")}</select></label>
    ${guests.length ? `<label class="f" style="margin-top:10px">Belirli bir misafir gibi gör<select id="pv-g"><option value="">Misafir seç…</option>${guests.map(g => `<option value="${g.id}">${esc(g.full_name)}${g.user_id ? " · panel hesabı var" : ""}</option>`).join("")}</select></label>` : ""}
    <div class="row" style="margin-top:16px"><button class="btn ghost" value="close">Vazgeç</button></div></form>`;
  if (!d.open) d.showModal();
  d.querySelectorAll("[data-pr]").forEach(b => b.onclick = () => {
    const k = b.dataset.pr, label = PREVIEW_ROLES().find(x => x[0] === k)[1];
    const base = { ...me, roles: [], past_president: false, hide_roles: false, title: label };
    if (k === "gdb") base.past_president = true; else if (k !== "uye") base.roles = [k];
    if (k === "uye") base.title = "Üye";
    d.close(); startPreview(base, label);
  });
  const pg = d.querySelector("#pv-g");
  if (pg) pg.onchange = e => { const g = guests.find(x => x.id === e.target.value); if (g) { d.close(); startPreview(guestAsMe(g), g.full_name + " (misafir)"); } };
  d.querySelector("#pv-m").onchange = e => { const m = members.find(x => x.id === e.target.value); if (m) { d.close(); startPreview(m, m.full_name); } };
}
let toastT;
export function toast(msg, kind = "") {
  const t = document.getElementById("toast");
  t.innerHTML = msg; t.className = "show " + kind;
  clearTimeout(toastT); toastT = setTimeout(() => (t.className = ""), 4200);
}
const fail = e => toast(esc(e?.message || e), "bad");

/* ------------------------------ Açılış ------------------------------ */
async function boot() {
  // Davet ya da şifre belirleme/yenileme e-postasındaki bağlantıyla gelen kişi yalnızca şifre ekranını görür
  // (adres satırı Supabase tarafından temizlenmeden önce bakılır).
  const h = location.hash;
  const pwLink = /(^|[#&])type=(invite|recovery)(&|$)/.test(h);
  const linkError = /(^|[#&])error_code=([^&]+)/.exec(h)?.[2] || (/(^|[#&])error=/.test(h) ? "error" : "");
  if (pwLink) pwMode = true;
  try {
    store = await createStore();
    me = await store.me();
  } catch (e) {
    app.innerHTML = `<div class="pending card"><h1>Panel açılamadı</h1><p>${esc(e.message)}</p><p class="muted">İnternet bağlantınızı ve <code>js/config.js</code> ayarlarını kontrol edin.</p></div>`;
    return;
  }
  store.onRecovery(() => setPasswordView());
  // Mektupta kaydedilmemiş değişiklik varken başka ekrana geçmeden önce sorulur.
  let lastHash = location.hash;
  window.addEventListener("hashchange", () => {
    if (letterInst?.isDirty?.() && !confirm("Mektupta kaydedilmemiş değişiklikler var. Kaydetmeden çıkılsın mı?")) {
      history.replaceState(null, "", lastHash || location.pathname + location.search);
      return;
    }
    lastHash = location.hash;
    render();
  });
  if (linkError) { history.replaceState(null, "", location.pathname + location.search); return linkErrorView(linkError); }
  if (pwLink && me) { history.replaceState(null, "", location.pathname + location.search); return setPasswordView(); }
  pwMode = false;
  render();
}
// Şifre belirleme ekranı açıkken panelin başka bir ekranı çizilmez.
let pwMode = false;
function linkErrorView(code) {
  pwMode = false;
  const expired = /expired/.test(code);
  app.innerHTML = `<div class="pending card"><img src="../assets/logo-cranberry.webp" alt="Rotaract Ankara Anıttepe" style="width:200px"><h1>${expired ? "Bağlantının süresi dolmuş" : "Bağlantı geçersiz"}</h1>
  <p>${expired ? "Şifre bağlantıları güvenlik için kısa süre geçerlidir." : "Bu bağlantı daha önce kullanılmış ya da hatalı olabilir."} Yeni bir bağlantı isteyebilirsin.</p>
  <div class="row" style="justify-content:center"><button class="btn" id="newlink">Yeni bağlantı iste</button></div></div>`;
  document.getElementById("newlink").onclick = () => forgotView();
}

function render() {
  if (pwMode) return;
  // Misafir oturumunda depo salt okunur sarılır; çıkış yapılıp üye girerse eski hâline döner
  if (me?.is_guest && !preview && !store.__guest) store = guestStore(store);
  else if (!me?.is_guest && store?.__guest) store = store.__raw;
  document.body.classList.toggle("is-guest", !!me?.is_guest);
  if (!me) return authView();
  if (me.status === "pending") return pendingView();
  if (me.status === "passive") return pendingView(true);
  shell();
  birthdayNotice();
}

/* ---------------------- Doğum günü bildirimi (pop-up) ---------------------- */
// Başkan ve sekreter, yarın (ve bugün) doğum günü olan üyeleri günde bir kez pop-up olarak görür.
let bdayChecked = false;
const isoLocal = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function birthdaysOn(members, date) {
  const leap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const md = isoLocal(date).slice(5);
  return members.filter(m => m.status === "active" && m.birth_date).filter(m => {
    let b = m.birth_date.slice(5);
    if (b === "02-29" && !leap(date.getFullYear())) b = "02-28";
    return b === md;
  }).map(m => ({ m, age: +m.birth_date.slice(0, 4) > 1900 ? date.getFullYear() - +m.birth_date.slice(0, 4) : null }));
}
async function birthdayNotice() {
  if (bdayChecked || !(hasRole(me, "baskan") || hasRole(me, "sekreter"))) return;
  bdayChecked = true;
  const key = "ar-bday-seen-" + today();
  try { if (localStorage.getItem(key)) return; } catch {}
  let members; try { members = await store.listMembers(); } catch { return; }
  const now = new Date(), tom = new Date(now); tom.setDate(now.getDate() + 1);
  const tomorrow = birthdaysOn(members, tom), todayList = birthdaysOn(members, now);
  if (!tomorrow.length && !todayList.length) return;
  const line = ({ m, age }) => `<li><b>${esc(m.full_name)}</b>${age ? ` · ${age} yaşına giriyor` : ""}${m.phone ? ` · <a href="tel:${esc(m.phone.replace(/\s/g, ""))}">${esc(m.phone)}</a>` : ""}</li>`;
  const d = document.createElement("dialog");
  d.className = "bday-dlg";
  d.innerHTML = `<form method="dialog">
    <h2>🎂 Doğum günü hatırlatması</h2>
    ${tomorrow.length ? `<p style="margin:0 0 6px">Yarın (${longDate(isoLocal(tom))}) doğum günü olan${tomorrow.length > 1 ? "lar" : ""}:</p><ul>${tomorrow.map(line).join("")}</ul>` : ""}
    ${todayList.length ? `<p style="margin:12px 0 6px">Bugün doğum günü olan${todayList.length > 1 ? "lar" : ""}:</p><ul>${todayList.map(line).join("")}</ul>` : ""}
    <div class="row" style="margin-top:16px"><button class="btn" value="ok">Tamam</button></div>
  </form>`;
  document.body.appendChild(d);
  d.addEventListener("close", () => { try { localStorage.setItem(key, "1"); } catch {} d.remove(); });
  d.showModal();
}

/* ---------------------------- Giriş / kayıt ---------------------------- */
const REM_KEY = "ar-remember-email";
function remEmail() { try { return localStorage.getItem(REM_KEY) || ""; } catch { return ""; } }
// Şifre bu cihazda AES-GCM ile şifreli tutulur; anahtar IndexedDB'de, dışa aktarılamaz.
const REM_PW = "ar-remember-pw";
function remDb() {
  return new Promise((res, rej) => { const r = indexedDB.open("ar-remember", 1); r.onupgradeneeded = () => r.result.createObjectStore("k"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function remKey(create) {
  const db = await remDb();
  try {
    let k = await new Promise((res, rej) => { const q = db.transaction("k").objectStore("k").get("key"); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    if (!k && create) {
      k = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      await new Promise((res, rej) => { const t = db.transaction("k", "readwrite"); t.objectStore("k").put(k, "key"); t.oncomplete = res; t.onerror = () => rej(t.error); });
    }
    return k || null;
  } finally { db.close(); }
}
const toB64 = u8 => btoa(String.fromCharCode(...u8));
const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function savePw(pw) {
  const k = await remKey(true), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(pw)));
  localStorage.setItem(REM_PW, toB64(iv) + "." + toB64(ct));
}
async function loadPw() {
  const v = localStorage.getItem(REM_PW); if (!v) return "";
  const k = await remKey(false); if (!k) return "";
  const [iv, ct] = v.split(".").map(fromB64);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, k, ct));
}
function rememberLogin(on, email, password) {
  try {
    localStorage.removeItem("ar-remember");
    if (on) { localStorage.setItem(REM_KEY, String(email || "").trim()); savePw(String(password || "")).catch(() => { try { localStorage.removeItem(REM_PW); } catch {} }); }
    else { localStorage.removeItem(REM_KEY); localStorage.removeItem(REM_PW); }
  } catch {}
}
function authView(tab = "giris", error = "") {
  const demo = store.mode === "demo";
  app.innerHTML = `
  <div class="auth">
    <aside class="auth-side">
      <img class="logo" src="../assets/logo-beyaz.webp" alt="Rotaract Ankara Anıttepe">
      <div>
        <h1>Kulübün işleri tek yerde.</h1>
        <p>Profilin, aidat durumun ve toplantılara devamın burada. Görevin varsa yönettiğin bölüm de burada.</p>
      </div>
      <ul><li>Yoklama ve devam oranı</li><li>Aidat ve kulüp kasası</li><li>Proje takvimi</li><li>Instagram paylaşımları</li></ul>
      <div class="wheel-disc" aria-hidden="true"><img src="../assets/rotary-carki.webp" alt=""></div>
    </aside>
    <main class="auth-main">
      <div class="auth-card">
        <div class="tabs" role="tablist">
          <button role="tab" aria-selected="${tab === "giris"}" data-tab="giris">Giriş yap</button>
          <button role="tab" aria-selected="${tab === "kayit"}" data-tab="kayit">Üye ol</button>
        </div>
        ${tab === "giris" ? `
          <h2>Tekrar hoş geldin</h2><p class="muted">Üye hesabınla giriş yap.</p>
          <form id="f-login" novalidate>
            ${error ? `<div class="err" role="alert">${esc(error)}</div>` : ""}
            <label class="f">E-posta<input type="email" name="email" autocomplete="email" required></label>
            <label class="f">Şifre<input type="password" name="password" autocomplete="current-password" required></label>
            <label class="check" style="margin:2px 0 12px"><input type="checkbox" name="remember" value="1"${remEmail() ? " checked" : ""}> Beni hatırla</label>
            <button class="btn" type="submit">Giriş yap</button>
            <button class="btn ghost" type="button" id="forgot">Şifremi unuttum / ilk kez giriş yapıyorum</button>
          </form>` : `
          <h2>Üye hesabı oluştur</h2><p class="muted">Hesabın, başkan onayladıktan sonra açılır.</p>
          <form id="f-signup" novalidate>
            ${error ? `<div class="err" role="alert">${esc(error)}</div>` : ""}
            <label class="f">Ad soyad<input type="text" name="full_name" autocomplete="name" required></label>
            <label class="f">Telefon<input type="tel" name="phone" autocomplete="tel" placeholder="05xx xxx xx xx" required></label>
            <label class="f">Doğum tarihi<input type="date" name="birth_date" autocomplete="bday" min="1940-01-01" required></label>
            <label class="f">E-posta<input type="email" name="email" autocomplete="email" required></label>
            <label class="f">Şifre <small>En az 8 karakter</small><input type="password" name="password" autocomplete="new-password" minlength="8" required></label>
            <button class="btn" type="submit">Hesap oluştur</button>
          </form>`}
        ${demo ? `<div class="demo-box">
          <h3>Demo modu</h3>
          <p class="muted" style="margin:0;font-size:.86rem">Veriler yalnızca bu tarayıcıda tutulur. Bir rolü denemek için kişiye tıkla.</p>
          <div class="chips" id="demo-chips"></div>
        </div>` : ""}
        <p class="muted" style="margin-top:22px;font-size:.86rem"><a href="../">Kulüp sitesine dön</a></p>
      </div>
    </main>
  </div>`;
  app.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => authView(b.dataset.tab));
  const lf = document.getElementById("f-login");
  const fg = document.getElementById("forgot");
  if (fg) fg.onclick = () => forgotView(lf.email.value);
  if (lf) {
    const re = remEmail();
    if (re && !lf.email.value) lf.email.value = re;
    if (re) loadPw().then(p => { if (p && document.body.contains(lf) && !lf.password.value) lf.password.value = p; }).catch(() => {});
  }
  if (lf) lf.onsubmit = async e => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(lf));
    try { me = await store.signIn(d.email, d.password); rememberLogin(d.remember === "1", d.email, d.password); if (!/^#(yukle|arsiv)[/]/.test(location.hash)) location.hash = "#profil"; render(); } catch (er) { authView("giris", er.message); }
  };
  const sf = document.getElementById("f-signup");
  if (sf) sf.onsubmit = async e => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(sf));
    if (!d.full_name || !d.phone || !d.birth_date || !d.email || !d.password) return authView("kayit", "Tüm alanları doldurun.");
    { const y = (Date.now() - new Date(d.birth_date)) / 31557600000; if (y < 14 || y > 100) return authView("kayit", "Doğum tarihini kontrol edin."); }
    try {
      me = await store.signUp(d);
      await notifyClubOfSignup(d);
      // Supabase'de e-posta doğrulaması açıksa oturum açılmaz; kullanıcıyı boş giriş ekranına sessizce atma.
      if (!me) return authView("giris", "Hesabın oluşturuldu. E-postana gelen doğrulama bağlantısına tıkla, sonra giriş yap.");
      render();
    } catch (er) { authView("kayit", er.message); }
  };
  if (demo) store.demoAccounts().then(list => {
    const box = document.getElementById("demo-chips"); if (!box) return;
    const order = ["Başkan", "Sayman", "Sekreter", "Halkla", "Hizmet", "Geçmiş", "Yönetim", "Üye"];
    const pick = order.map(o => list.find(a => a.title.startsWith(o))).filter(Boolean);
    box.innerHTML = pick.map(a => `<button class="chip" data-e="${esc(a.email)}"><b>${esc(a.label)}</b><span>${esc(a.title)}</span></button>`).join("");
    box.querySelectorAll(".chip").forEach(c => c.onclick = async () => { me = await store.signIn(c.dataset.e, store.demoPassword); if (!/^#(yukle|arsiv)[/]/.test(location.hash)) location.hash = "#profil"; render(); });
  });
}

function forgotView(prefill = "", msg = "", isErr = false) {
  app.innerHTML = `<div class="auth"><aside class="auth-side"><img class="logo" src="../assets/logo-beyaz.webp" alt="Rotaract Ankara Anıttepe"><div><h1>Şifreni belirle.</h1><p>Kulüp listesindeki e-posta adresini yaz; şifre belirleme bağlantısı o adrese gelsin.</p></div></aside>
  <main class="auth-main"><div class="auth-card"><h2>Şifre belirleme bağlantısı</h2><p class="muted">İlk kez giriş yapıyorsan da buradan şifreni oluşturursun.</p>
  <form id="f-forgot" novalidate>${msg ? `<div class="${isErr ? "err" : "banner info"}" role="alert">${esc(msg)}</div>` : ""}
    <label class="f">E-posta<input type="email" name="email" autocomplete="email" value="${esc(prefill)}" required></label>
    <button class="btn" type="submit">Bağlantıyı gönder</button><button class="btn ghost" type="button" id="back">Girişe dön</button></form></div></main></div>`;
  document.getElementById("back").onclick = () => authView();
  document.getElementById("f-forgot").onsubmit = async e => {
    e.preventDefault(); const email = e.target.email.value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return forgotView(email, "Geçerli bir e-posta adresi yaz.", true);
    try { await store.resetPassword(email); forgotView(email, "Bağlantı gönderildi. E-postanı (gereksiz klasörü dahil) kontrol et; bağlantıya tıklayınca yeni şifreni belirleyeceksin."); }
    catch (er) { forgotView(email, er.message, true); }
  };
}
function setPasswordView(msg = "") {
  pwMode = true;
  app.innerHTML = `<div class="pending card"><img src="../assets/logo-cranberry.webp" alt="Rotaract Ankara Anıttepe" style="width:200px"><h1>Panel şifreni oluştur</h1><p class="muted" style="margin:-6px 0 14px">Şifreni sen belirlersin; kimse göremez. Sonraki girişlerde e-postan ve bu şifreyle girersin.</p>
  <form id="f-newpw" style="display:grid;gap:14px;text-align:left;max-width:380px;margin:0 auto">${msg ? `<div class="err" role="alert">${esc(msg)}</div>` : ""}
    <label class="f">Şifren <small>En az 8 karakter</small><input type="password" name="pw" autocomplete="new-password" minlength="8" required></label>
    <label class="f">Şifren (tekrar)<input type="password" name="pw2" autocomplete="new-password" minlength="8" required></label>
    <button class="btn" type="submit">Şifremi oluştur</button></form></div>`;
  document.getElementById("f-newpw").onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    if (f.pw.value !== f.pw2.value) return setPasswordView("İki şifre aynı değil.");
    try {
      await store.updatePassword(f.pw.value); me = await store.me();
      // Profil açılmaz; yalnızca onay gösterilir. Kişi isterse panele geçer.
      app.innerHTML = `<div class="pending card"><img src="../assets/logo-cranberry.webp" alt="Rotaract Ankara Anıttepe" style="width:200px"><h1>Şifren kaydedildi</h1>
        <p>Artık e-posta adresin ve yeni şifrenle giriş yapabilirsin.</p>
        <div class="row" style="justify-content:center"><button class="btn" id="topanel">Panele git</button></div></div>`;
      document.getElementById("topanel").onclick = () => { pwMode = false; history.replaceState(null, "", location.pathname + "#profil"); render(); };
    }
    catch (er) { setPasswordView(er.message); }
  };
}

function pendingView(passive = false) {
  app.innerHTML = `<div class="pending card">
    <img src="../assets/logo-cranberry.webp" alt="Rotaract Ankara Anıttepe" style="width:200px">
    <h1>${passive ? "Hesabın pasif durumda" : `Hesabın onay bekliyor, ${esc((me.full_name || "").split(" ")[0])}.`}</h1>
    <p class="muted">${passive ? "Yeniden aktif olmak için kulüp başkanıyla iletişime geç." : "Kulüp başkanı hesabını onayladığında profilin açılacak. Onaydan sonra bu sayfayı yenile."}</p>
    <div class="row" style="justify-content:center"><button class="btn ghost" id="out">Çıkış yap</button><a class="btn ghost" href="../">Kulüp sitesi</a></div>
  </div>`;
  document.getElementById("out").onclick = async () => { await store.signOut(); me = null; render(); };
}

/* ------------------------------ Kabuk ------------------------------ */
const PAGES = [
  { grp: "Üye alanı" },
  { id: "profil", label: "Profilim", show: () => true },
  { id: "takvim", label: "Takvim", show: () => true },
  { id: "uyeler", label: "Üye-Misafir listesi", show: () => true },
  { id: "kulup-projeleri", label: "Kulüp projeleri", show: () => true },
  { id: "kulupler", label: "Diğer kulüplerin etkinlikleri", show: () => true },
  { id: "arsiv", label: "Fotoğraf arşivi", show: () => true },
  { id: "yukle", label: "Fotoğraf yükle", show: () => !me?.is_guest, hidden: true },
  { grp: "Yönetim", mgmt: true },
  // Gelecek dönemi planla: yalnızca asbaşkan ve site sahibi; Yönetim'in en üstünde, pembe düğme görünümünde
  { id: "plan", label: "Gelecek dönemi planla", show: () => isPlanner() },
  { id: "duyurular", label: "Duyurular", panel: "duyuru" },
  { id: "yoklama", label: "Yoklama", panel: "yoklama" },
  // Toplantı takvimi: Sekreter, Başkan ve site sahibi; anasayfadaki "sıradaki toplantı" ve başvuru formu buradan beslenir
  { id: "toplantilar", label: "Toplantı takvimi", show: () => can(me, "yoklama", "edit") },
  { id: "wa-toplanti", label: "Toplantı duyurusu (WhatsApp)", panel: "wa-toplanti" },
  { id: "aidat", label: "Aidat", panel: "aidat" },
  { id: "wa-aidat", label: "Aidat hatırlatma (WhatsApp)", panel: "wa-aidat" },
  { id: "kasa", label: "Kulüp kasası", panel: "kasa" },
  { id: "bagislar", label: "Bağışlar", panel: "bagis" },
  { id: "projeler", label: "Hizmet projeleri", panel: "projeler" },
  { id: "proje-formlari", label: "Proje formları", panel: "proje-form" },
  // Instagram: yalnızca paylaşım yapabilenler (başkan ve Halkla İlişkiler / HİTK) görür ve açar.
  { id: "instagram", label: "Instagram paylaşımı", panel: "instagram" },
  // Başkan Mektubu: Başkan, HİTK ve Kulüp Hizmetleri hazırlar; asbaşkan görüntüler; yalnızca Başkan yayınlar.
  { id: "mektup", label: "Başkan Mektubu", panel: "mektup" },
  // Site düzenleme: yalnızca Halkla İlişkiler ve Tanıtım (HİTK) görevlisi.
  // Site düzenleme: HİTK ve Sayman
  { id: "site", label: "Site düzenleme", show: () => hasRole(me, "pr") || hasRole(me, "sayman") },
  // Anasayfa haberleri: HİTK (ve site sahibi) ekler, düzenler, kaldırır
  { id: "haberler", label: "Anasayfa haberleri", show: () => hasRole(me, "pr") },
  // Canlı Rotary quiz: HİTK, Sekreter, Başkan (ve site sahibi) başlatır; herkes QR ile telefondan katılır
  { id: "quiz", label: "Canlı quiz", show: () => can(me, "quiz", "edit") },
  // Geçmiş dönem başkanları YK-GYK planını yalnızca görüntüler
  { id: "yk-plan", label: "Gelecek Dönem YK-GYK Planı", show: () => !isPlanner() && me?.status === "active" && !!me.past_president }
];
// Önizlemede de (ör. sahip "Asbaşkan" gözüyle bakarken) görünür; önizleme deposu kaydetmeyi zaten engeller.
const isPlanner = () => hasRole(realPlanMe || me, "asbaskan");
const PLAN_NAME = "2027-2028 dönemi planlama";
const PLAN_PAGES = [["yk", "Yönetim kurulu planlama"], ["takvim", "Takvim"], ["kulup-projeleri", "Planlanan projeler"], ["aidat", "Aidat"], ["kasa", "Kulüp kasası"], ["notlar", "Notlar"]];
PLAN_PAGES.splice(1, 0, ["yapilacaklar", "Yapılacaklar"], ["yillik", "Yıllık plan"], ["fikirler", "Proje fikirleri"], ["parti", "Döneme Merhaba Partisi"]);
// Plan modunda planlayıcı bu dört ekranı düzenleyebilir (taslak satırlarda veritabanı planlayıcıya izin verir)
let realPlanMe = null, planSub = null;
function enterPlanMe() { if (!realPlanMe) { realPlanMe = me; me = { ...me, roles: [...new Set([...(me.roles || []), "sayman", "hizmet"])] }; } }
function leavePlanMe() { if (realPlanMe) { me = realPlanMe; realPlanMe = null; } store.setViewTerm?.(null); planSub = null; }
const visible = p => p.panel ? can(me, p.panel, "view") : p.show?.();

let composerInst = null, letterInst = null;
// Adresin alt parçaları: #arsiv/toplanti/<albümId>, #yukle/<albümId>
let route = [];
// Menüde salt görüntülenen paneller: asbaşkanda panelin görevlisi parantez içinde yazar, diğerlerinde "Görüntüle" etiketi çıkar.
function navLabel(p) {
  const sfx = navSuffix(p);
  return sfx.includes("owner-note") ? `<span class="nav-l">${p.label}${sfx}</span>` : p.label + sfx;
}
function navSuffix(p) {
  if (!p.panel || can(me, p.panel, "edit")) return "";
  if (hasRole(me, "asbaskan")) { const o = panelOwners(p.panel); return o ? ` <span class="owner-note">(${o})</span>` : ""; }
  return '<span class="ro" title="Yalnızca görüntüleme">Görüntüle</span>';
}
function shell() {
  try { composerInst?.destroy?.(); } catch {} composerInst = null;
  try { letterInst?.destroy?.(); } catch {} letterInst = null;
  [route] = [(location.hash || "#profil").slice(1).split("/").map(decodeURIComponent)];
  let id = route.shift();
  if (id === "plan" && isPlanner()) { planSub = PLAN_PAGES.some(([k]) => k === route[0]) ? route.shift() : "yk"; enterPlanMe(); }
  else leavePlanMe();
  const page = PAGES.find(p => p.id === id);
  if (!page || !visible(page)) { id = "profil"; route = []; leavePlanMe(); }
  const navId = id === "yukle" ? "arsiv" : id;
  // HİTK (Halkla İlişkiler) fotoğraf arşivini yönettiği için menüde arşiv Yönetim başlığının altında durur.
  let pages = PAGES;
  if (hasRole(me, "pr")) { const ar = PAGES.find(p => p.id === "arsiv"), rest = PAGES.filter(p => p !== ar), g = rest.findIndex(p => p.mgmt); pages = [...rest.slice(0, g + 1), ar, ...rest.slice(g + 1)]; }
  const nav = pages.filter(p => p.grp || (visible(p) && !p.hidden));
  // Menü iki bölüm: herkesin gördüğü "Üye alanı" ve görevlilerin "Yönetim" bölümü (ayrı kutu, belirgin başlık).
  const hasMgmt = nav.some((p, i) => p.mgmt && nav.slice(i + 1).some(x => !x.grp));
  const navHtml = planSub ? `<div class="grp plan-grp">${PLAN_NAME}<small>Taslak · yalnızca sen görüyorsun</small></div>` + PLAN_PAGES.map(([k, l]) => `<a href="#plan${k === "yk" ? "" : "/" + k}" ${k === planSub ? 'aria-current="page"' : ""}>${l}</a>`).join("") + `<a href="#profil" class="plan-exit">← Planlamadan çık</a>` : nav.map((p, i) => p.grp
    ? (!nav.slice(i + 1).some(x => !x.grp) || (!p.mgmt && !hasMgmt) ? "" : p.mgmt ? `</div><div class="nav-sec mgmt" role="group" aria-label="Yönetim"><div class="grp">${p.grp}<small>Görevine özel paneller</small></div>` : `<div class="grp">${p.grp}</div>`)
    : `<a href="#${p.id}"${p.id === "plan" ? ' class="nav-plan"' : ""} ${p.id === navId ? 'aria-current="page"' : ""}>${navLabel(p)}</a>`).join("");
  app.innerHTML = `
  <div class="shell">
    <aside class="side" id="side">
      <a href="../"><img class="logo" src="../assets/logo-cranberry.webp" alt="Rotaract Ankara Anıttepe, kulüp sitesine dön"></a>
      <a class="side-home" href="../"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>Anasayfaya dön</a>
      <nav aria-label="Panel"><div class="nav-sec">${navHtml}</div></nav>
      <div class="who">${avatar(me)}<div style="min-width:0"><b>${esc(me.full_name)}</b><span>${esc(me.title || "Üye")}</span></div></div>
      ${isRealOwner() && !preview ? `<button class="btn ghost sm" id="pv-open">Paneli başka gözle gör</button>` : ""}
      <button class="btn ghost sm" id="logout">Çıkış yap</button>
    </aside>
    <div>
      <div class="topbar"><button class="icon-btn" id="menu" aria-controls="side" aria-expanded="false" aria-label="Menüyü aç"><span class="burger" aria-hidden="true"></span></button><img src="../assets/logo-cranberry.webp" alt="Rotaract Ankara Anıttepe"><span class="topbar-title">${esc(planSub ? (PLAN_PAGES.find(([k]) => k === planSub) || [])[1] || PLAN_NAME : (PAGES.find(p => p.id === id) || {}).label || "")}</span></div>
      <main class="main" id="main" tabindex="-1">
        ${store.mode === "demo" ? `<div class="banner demo"><span><b>Demo modu.</b> Örnek verilerle çalışıyor; değişiklikler yalnızca bu tarayıcıda kalır.</span> <button class="btn ghost sm" id="reset">Örnek verileri sıfırla</button></div>` : ""}
        ${preview ? `<div class="banner preview" role="status"><span><b>Önizleme:</b> ${esc(preview.label)} olarak görüyorsun. Değişiklikler kaydedilmez.</span> <button class="btn sm" id="pv-end">Önizlemeden çık</button></div>` : ""}
        <div id="view"><p class="muted">Yükleniyor…</p></div>
      </main>
    </div>
    <div class="scrim" id="scrim" hidden></div>
    <nav class="tabbar" aria-label="Hızlı geçiş">${[["profil", "Profil", "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0"], ["takvim", "Takvim", "M4 6h16v14H4zM4 10h16M9 3v4M15 3v4"], ["uyeler", "Üyeler", "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9a6 6 0 0 1 12 0M17 11a3 3 0 1 0-1-5.8M21 20a5 5 0 0 0-4-4.9"], ["arsiv", "Arşiv", "M4 6h16v13H4zM4 15l4.5-4.5 3.5 3.5 2.5-2.5L20 17M15.5 9.5h.01"]].map(([h, l, d]) => `<a href="#${h}" ${h === navId ? 'aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg><span>${l}</span></a>`).join("")}<button type="button" id="more"${["profil", "takvim", "uyeler", "arsiv"].includes(navId) ? "" : ' class="on"'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span>Menü</span></button></nav>
  </div>`;
  document.getElementById("logout").onclick = async () => { if (letterInst?.isDirty?.() && !confirm("Mektupta kaydedilmemiş değişiklikler var. Kaydetmeden çıkılsın mı?")) return; try { letterInst?.destroy?.(); } catch {} letterInst = null; if (realPlanMe) { me = realPlanMe; realPlanMe = null; store.setViewTerm?.(null); } if (preview) { me = realMe; store = realStore; realMe = realStore = preview = null; } await store.signOut(); me = null; location.hash = ""; render(); };
  document.getElementById("pv-open")?.addEventListener("click", previewPicker);
  document.getElementById("pv-end")?.addEventListener("click", endPreview);
  const side = document.getElementById("side"), mb = document.getElementById("menu");
  const scrim = document.getElementById("scrim");
  const setMenu = o => { side.classList.toggle("open", o); scrim.hidden = !o; mb.setAttribute("aria-expanded", o); document.body.classList.toggle("lock", o); if (o) side.querySelector("nav a")?.focus(); };
  mb.onclick = () => setMenu(!side.classList.contains("open"));
  document.getElementById("more").onclick = () => setMenu(true);
  scrim.onclick = () => setMenu(false);
  document.onkeydown = e => { if (e.key === "Escape" && side.classList.contains("open")) { setMenu(false); mb.focus(); } };
  side.querySelectorAll("nav a").forEach(a => a.addEventListener("click", () => setMenu(false)));
  document.body.classList.remove("lock");
  const rs = document.getElementById("reset");
  if (rs) rs.onclick = () => { if (confirm("Örnek veriler ilk haline dönsün mü? Bu tarayıcıdaki demo değişiklikleri silinir.")) { store.resetDemo(); location.hash = ""; location.reload(); } };
  const view = document.getElementById("view");
  const planFn = { yk: viewBoardPlan, takvim: viewCalendar, "kulup-projeleri": viewPlannedProjects, aidat: viewDues, kasa: viewTreasury, notlar: viewPlanNotes, ...termPlan }[planSub];
  const fn = planSub ? async v => {
    const t = await store.ensurePlanTerm(); store.setViewTerm(t);
    if (planSub === "takvim" && !(cal2Month >= "2027-07" && cal2Month <= "2028-06")) cal2Month = "2027-07";
    return planFn(v);
  } : { profil: viewProfile, takvim: viewCalendar, kulupler: viewClubEvents, "kulup-projeleri": viewClubProjects, duyurular: viewAnnounce, uyeler: viewMembers, yoklama: viewAttendance, toplantilar: viewMeetingPlan, aidat: viewDues, kasa: viewTreasury, projeler: viewProjects, instagram: viewInstagram, mektup: viewLetter, site: viewSite, haberler: viewNews, quiz: viewQuiz, arsiv: viewArchive, yukle: viewUpload, bagislar: viewDonations, "proje-formlari": viewProjectForms, "wa-toplanti": viewWaMeeting, "wa-aidat": viewWaDues, plan: viewBoardPlan, "yk-plan": v => viewBoardPlan(v, true) }[id];
  fn(view).catch(e => { view.innerHTML = `<div class="err">${esc(e.message)}</div>`; });
  labelTables(view);
  new MutationObserver(() => labelTables(view)).observe(view, { childList: true, subtree: true });
  scrollTo(0, 0);
}
// Telefonda tablolar kart olarak görünür: her hücreye sütun başlığını yaz.
function labelTables(root) {
  root.querySelectorAll("table:not(.matrix)").forEach(t => {
    const heads = [...t.querySelectorAll("thead th")].map(th => th.textContent.trim());
    t.classList.add("stack");
    t.querySelectorAll("tbody tr").forEach(tr => [...tr.children].forEach((td, i) => { if (heads[i] && td.dataset.label !== heads[i]) td.dataset.label = heads[i]; }));
  });
}
const header = (title, sub = "", actions = "") => `<div class="page-h"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ""}</div><div class="spacer"></div>${actions}</div>`;
const roBanner = panel => can(me, panel, "edit") ? "" : `<div class="banner info">Bu bölümü yalnızca görüntüleyebilirsin; değişiklikleri görevli üye yapar.</div>`;
const refresh = () => shell();
// Resmî üye: aktif ve onur üyesi değil. Onur üyesi panele girer ama üye sayısına, yoklamaya ve aidata girmez.
const isOfficial = m => m.status === "active" && !m.honorary;
const termPlan = termPlanViews({ get store() { return store; }, esc, header, toast, fail, MONTHS });

/* ------------------------- Yönetim kurulu planlama ------------------------- */
// Boş çerçeveler (anasayfadaki portreler gibi); tıkla → üye/misafir seç, ya da sağdaki listeden sürükle-bırak.
const GDB_BADGE = p => p?.past_president ? '<span class="bp-gdb" title="Geçmiş dönem başkanı">GDB</span>' : "";
const bpPic = (p, cls) => `<span class="bp-pw">${avatar(p, cls)}${GDB_BADGE(p)}</span>`;
const BP_LABEL = k => k === BP.MULTI ? "Yönetim Kurulu Üyesi" : ROLE_LABELS[k];
async function viewBoardPlan(v, ro = false) {
  const [plan, members0, guests] = await Promise.all([ro ? store.getBoardPlanView() : store.getBoardPlan(), store.listMembers(), store.listGuests().catch(() => [])]);
  const members = members0.filter(m => m.status === "active").sort((x, y) => x.full_name.localeCompare(y.full_name, "tr"));
  guests.sort((x, y) => x.full_name.localeCompare(y.full_name, "tr"));
  let slots = plan.slots || {}, saveT = null;
  // Gelecek dönemin başkanı bu dönemin asbaşkanıdır: çerçeve sabit, değiştirilemez, ikinci kişi eklenemez
  const LOCK = new Set(["baskan"]);
  const nextPres = members.find(m => (m.roles || []).includes("asbaskan"));
  let presFix = false;
  if (!ro && nextPres && (Array.isArray(slots.baskan) || slots.baskan?.id !== nextPres.id || slots.baskan?.kind !== "member")) { slots = { ...slots, baskan: { kind: "member", id: nextPres.id } }; presFix = true; }
  // Sağdaki kişi listesi: GDB'leri / misafirleri gizleme (bu tarayıcıda hatırlanır)
  const H = { gdb: false, guests: false };
  try { const o = JSON.parse(localStorage.getItem("ar-bp-hide") || "{}"); H.gdb = !!o.gdb; H.guests = !!o.guests; } catch {}
  const find = ref => BP.resolveSlot(ref, members, guests);
  const silhouette = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="24" r="12"/><path d="M10 58c2-13 11-20 22-20s20 7 22 20"/></svg>';
  const frame = (key, index) => {
    if (LOCK.has(key) && !ro) return lockFrame(key);
    const ref = key === BP.MULTI ? (slots[BP.MULTI] || [])[index] : slots[key];
    const r = find(ref), idx = index == null ? "" : ` data-index="${index}"`;
    const label = BP_LABEL(key);
    // İki kişi: çember sağ üstten sol alta çizgiyle bölünür, üst-sol 1. kişi, alt-sağ 2. kişi
    const half = (x, cls) => `<span class="bp-half ${cls}">${x?.person?.photo_url ? `<img src="${esc(x.person.photo_url)}" alt="">` : `<i>${esc(x?.person ? ini(x.person.full_name) : "?")}</i>`}</span>`;
    if (r?.pair) {
      const names = r.pair.map(x => x?.person ? x.person.full_name : "Kişi artık listede değil");
      return `<div class="bp-slot filled pair" data-key="${key}"${idx}>
      <button type="button" class="bp-frame" data-pick="${key}"${idx} draggable="true" aria-label="${esc(label)}: ${esc(names.join(" ve "))}, değiştir"><span class="avatar bp-pic bp-pair">${half(r.pair[0], "a")}${half(r.pair[1], "b")}</span></button>
      <div class="bp-pair-names">${r.pair.map((x, i) => `<span><b class="${x?.person ? "" : "muted"}">${esc(names[i])}</b>${GDB_BADGE(x?.person).replace("bp-gdb", "bp-gdb inline")}${x?.kind === "guest" ? '<em class="bp-guest">Misafir</em>' : ""}<button type="button" class="bp-x1" data-rm1="${key}" data-sub="${i}" aria-label="${esc(names[i])} kişisini çıkar">×</button></span>`).join("")}</div>
      <span class="bp-role">${esc(label)}</span>
      <button type="button" class="bp-x" data-clear="${key}"${idx} aria-label="${esc(label)} çerçevesini boşalt">×</button>
    </div>`;
    }
    const body = r?.person ? `${bpPic(r.person, "bp-pic")}<b>${esc(r.person.full_name)}</b>${r.kind === "guest" ? '<em class="bp-guest">Misafir</em>' : ""}`
      : r?.missing ? `<span class="avatar bp-pic bp-empty">${silhouette}</span><b class="muted">Kişi artık listede değil</b>`
      : `<span class="avatar bp-pic bp-empty">${silhouette}</span><b class="muted">Boş</b>`;
    return `<div class="bp-slot${ref ? " filled" : ""}" data-key="${key}"${idx}>
      <button type="button" class="bp-frame" data-pick="${key}"${idx} ${ref && !r?.missing ? 'draggable="true"' : ""} aria-label="${esc(label)}: ${r?.person ? esc(r.person.full_name) + ", değiştir" : "kişi seç"}">${body}</button>
      <span class="bp-role">${esc(label)}</span>
      ${ref ? `<button type="button" class="bp-x" data-clear="${key}"${idx} aria-label="${esc(label)} çerçevesini boşalt">×</button>` : ""}
      ${ref && key !== BP.MULTI && !r?.missing ? `<button type="button" class="bp-plus" data-second="${key}" title="İkinci kişiyi ekle" aria-label="${esc(label)}: ikinci kişiyi ekle">+</button>` : ""}
    </div>`;
  };
  // Sabit (kilitli) çerçeve: tıklanmaz, sürüklenmez, × ve + yok
  const lockFrame = key => {
    const r = find(slots[key]), label = BP_LABEL(key);
    const body = r?.person ? `${bpPic(r.person, "bp-pic")}<b>${esc(r.person.full_name)}</b>` : `<span class="avatar bp-pic bp-empty">${silhouette}</span><b class="muted">Henüz belirlenmedi</b>`;
    return `<div class="bp-slot filled locked" data-key="${key}"><div class="bp-frame" aria-label="${esc(label)}: ${r?.person ? esc(r.person.full_name) : "belirlenmedi"} (sabit)">${body}</div><span class="bp-role">${esc(label)}</span></div>`;
  };
  const card = (p, kind) => `<div class="bp-card" draggable="true" data-kind="${kind}" data-id="${p.id}" title="${esc(p.full_name)}">${bpPic(p, "bp-mini")}<span>${esc(p.full_name)}</span></div>`;
  const draw = () => {
    const placed = BP.placedIds(slots), multi = slots[BP.MULTI] || [];
    // Sağ liste: bir göreve yerleşen kişi en sona iner (yerleşmeyenler önce, ikisi de alfabetik)
    const lastPlaced = (arr, kind) => arr.slice().sort((x, y) => placed.has(kind + ":" + x.id) - placed.has(kind + ":" + y.id));
    v.innerHTML = (ro ? header("Gelecek Dönem YK-GYK Planı", "2027-2028 dönemi için asbaşkanın hazırladığı taslak yönetim kurulu ve genişletilmiş yönetim kurulu. Yalnızca görüntüleme; görevler dönem başında atanır.") : "") + (ro ? "" : header("Yönetim kurulu planlama", "2027-2028 dönemi için yönetim kurulunu yerleştir. Çerçeveye dokunup kişi seç ya da Kişiler listesinden sürükleyip bırak. Bir göreve iki kişi için dolu çerçevedeki + düğmesini kullan (ya da kişiyi + üzerine bırak). Bu taslak kimseye görev vermez.", `<span class="muted bp-save" id="bp-save" role="status" aria-live="polite"></span>`)) + `
    <div class="bp-wrap">
      <div class="bp-main">
        <section class="card bp-sec"><h2>Yönetim Kurulu</h2>
          <div class="bp-top">${frame("baskan")}</div>
          <div class="bp-grid">${BP.BOARD_SLOTS.filter(k => k !== "baskan").map(k => frame(k)).join("")}${Array.from({ length: Math.max(2, multi.length) }, (_, i) => frame(BP.MULTI, i)).join("")}
          </div></section>
        <section class="card bp-sec"><h2>Genişletilmiş Yönetim Kurulu</h2>
          <div class="bp-grid">${ROLE_GROUPS[1][1].map(k => frame(k)).join("")}</div></section>
      </div>
      <aside class="card bp-side" aria-label="Kişiler">
        <div class="bp-hide" role="group" aria-label="Listede gizle"><label class="check"><input type="checkbox" id="bp-h-gdb" ${H.gdb ? "checked" : ""}> GDB'leri gösterme</label><label class="check"><input type="checkbox" id="bp-h-guests" ${H.guests ? "checked" : ""}> Misafirleri gösterme</label></div>
        <h2>Üyeler <span class="tag">${members.filter(p => !H.gdb || !p.past_president).length}</span></h2>
        <div class="bp-people">${lastPlaced(members.filter(p => !H.gdb || !p.past_president), "member").map(p => card(p, "member").replace('class="bp-card"', `class="bp-card${placed.has("member:" + p.id) ? " placed" : ""}"`)).join("")}</div>
        ${guests.length && !H.guests ? `<h2>Misafirler <span class="tag">${guests.length}</span></h2><div class="bp-people">${lastPlaced(guests, "guest").map(p => card(p, "guest").replace('class="bp-card"', `class="bp-card${placed.has("guest:" + p.id) ? " placed" : ""}"`)).join("")}</div>` : ""}
      </aside>
    </div><dialog id="bp-dlg" class="bp-dlg"></dialog>`;
    if (ro) {
      v.querySelectorAll(".bp-x,.bp-x1,.bp-plus,.bp-side").forEach(x => x.remove());
      v.querySelector("#bp-add")?.closest(".bp-slot").remove();
      v.querySelectorAll(".bp-frame").forEach(b => { b.disabled = true; b.removeAttribute("draggable"); b.setAttribute("aria-label", b.getAttribute("aria-label").replace(/, (değiştir|kişi seç)$/, "")); });
      v.querySelectorAll(".bp-slot").forEach(s => { const b = s.querySelector(".bp-frame b.muted"); if (b && b.textContent === "Boş") b.textContent = "Henüz belirlenmedi"; });
      v.querySelector(".bp-wrap").classList.add("ro");
      v.querySelector("#bp-save")?.remove();
      return;
    }
    bind();
  };
  const save = () => {
    const st = document.getElementById("bp-save"); if (st) st.textContent = "Kaydediliyor…";
    clearTimeout(saveT);
    saveT = setTimeout(async () => { try { await store.saveBoardPlan(slots); const s2 = document.getElementById("bp-save"); if (s2) s2.textContent = "Kaydedildi"; } catch (e) { fail(e); } }, 300);
  };
  const update = s => { slots = s; draw(); save(); };
  const at = el => ({ key: el.dataset.key || el.dataset.pick || el.dataset.clear, index: el.dataset.index == null ? undefined : +el.dataset.index });
  const picker = (key, index, second = false) => {
    const dlg = document.getElementById("bp-dlg");
    const list = (arr, kind) => arr.map(p => `<button type="button" class="bp-opt" data-kind="${kind}" data-id="${p.id}" data-q="${esc(p.full_name.toLocaleLowerCase("tr"))}">${bpPic(p, "bp-mini")}<span>${esc(p.full_name)}</span></button>`).join("");
    dlg.innerHTML = `<form method="dialog"><div class="bp-dlg-h"><h2>${esc(BP_LABEL(key))}${second ? " · ikinci kişi" : ""}</h2><button class="btn ghost sm" value="cancel">Kapat</button></div>
      <input type="search" class="bp-q" placeholder="İsim ara" aria-label="İsim ara">
      <h3>Üyeler</h3><div class="bp-opts">${list(members, "member")}</div>
      ${guests.length ? `<h3>Misafirler</h3><div class="bp-opts">${list(guests, "guest")}</div>` : ""}</form>`;
    dlg.showModal();
    const q = dlg.querySelector(".bp-q"); q.focus();
    q.oninput = () => { const s = q.value.trim().toLocaleLowerCase("tr"); dlg.querySelectorAll(".bp-opt").forEach(b => b.hidden = !!s && !b.dataset.q.includes(s)); };
    dlg.querySelectorAll(".bp-opt").forEach(b => b.onclick = () => { dlg.close(); const p = { kind: b.dataset.kind, id: b.dataset.id }; update(second ? BP.addSecond(slots, key, p) : BP.place(slots, key, p, index)); });
    dlg.onclick = e => { if (e.target === dlg) dlg.close(); };
  };
  function bind() {
    v.querySelectorAll("[data-pick]").forEach(b => b.onclick = () => { const p = at(b); picker(p.key, p.index); });
    // "Üye ekle" çerçevesi kaldırıldı: YK üyesi için iki sabit çerçeve var
    const keepHide = () => { try { localStorage.setItem("ar-bp-hide", JSON.stringify(H)); } catch {} };
    document.getElementById("bp-h-gdb").onchange = e => { H.gdb = e.target.checked; keepHide(); draw(); };
    document.getElementById("bp-h-guests").onchange = e => { H.guests = e.target.checked; keepHide(); draw(); };
    v.querySelectorAll("[data-second]").forEach(b => b.onclick = () => picker(b.dataset.second, undefined, true));
    v.querySelectorAll("[data-rm1]").forEach(b => b.onclick = () => update(BP.removeOne(slots, b.dataset.rm1, +b.dataset.sub)));
    v.querySelectorAll("[data-clear]").forEach(b => b.onclick = () => { const p = at(b); update(BP.clear(slots, p.key, p.index)); });
    // Sürükle-bırak: sağdaki kişi kartı ya da dolu çerçeve → çerçeve
    v.querySelectorAll(".bp-card").forEach(c => c.ondragstart = e => { e.dataTransfer.setData("text/plain", JSON.stringify({ person: { kind: c.dataset.kind, id: c.dataset.id } })); e.dataTransfer.effectAllowed = "copy"; });
    v.querySelectorAll(".bp-frame[draggable]").forEach(f => f.ondragstart = e => { e.dataTransfer.setData("text/plain", JSON.stringify({ from: at(f) })); e.dataTransfer.effectAllowed = "move"; });
    v.querySelectorAll(".bp-slot[data-key]").forEach(s => {
      if (LOCK.has(s.dataset.key)) return;
      s.ondragover = e => { e.preventDefault(); s.classList.add("over"); };
      s.ondragleave = () => s.classList.remove("over");
      s.ondrop = e => {
        e.preventDefault(); s.classList.remove("over");
        let d; try { d = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return; }
        const to = at(s);
        if (d.person) update(e.target.closest?.(".bp-plus") ? BP.addSecond(slots, to.key, d.person) : BP.place(slots, to.key, d.person, to.index));
        else if (d.from) update(BP.move(slots, d.from, to));
      };
    });
  }
  draw();
  if (presFix) save();
}

/* --------------------------- Yardımcı hesaplar --------------------------- */
// Üyenin yoklamada sayılmaya başladığı toplantı no'su (bu dönemde değilse dönem başı = 1).
const memberStartNo = (m, meetings) => meetings.find(x => x.id === m?.start_meeting_id)?.term_no || 1;
// Misafirin başladığı toplantı no'su: Yoklamada elle seçilen (start_meeting_id), yoksa ilk geldiği
// (hiç gelmediyse ilk kaydı; kaydı yoksa null).
const guestStartNo = (g, meetings, gatt) => {
  const no = id => meetings.find(m => m.id === id)?.term_no;
  if (g?.start_meeting_id && no(g.start_meeting_id)) return no(g.start_meeting_id);
  const gid = g?.id;
  const mine = gatt.filter(a => a.member_id === gid).map(a => ({ s: a.status, n: no(a.meeting_id) })).filter(x => x.n);
  const came = mine.filter(x => x.s === "geldi").map(x => x.n);
  const list = came.length ? came : mine.map(x => x.n);
  return list.length ? Math.min(...list) : null;
};
// Oran, kişinin başladığı toplantıdan (startNo) itibaren yapılan toplantılara göre hesaplanır.
// Toplantı yapıldı mı? Geçmiş günler evet; bugünkü toplantı 19.30 olunca ya da yoklaması işaretlenmeye başlanınca sayılır.
const MEETING_TIME = "19:30";
const nowHM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
function meetingHeld(m, att = []) {
  const t = today();
  if (m.date < t) return true;
  if (m.date > t) return false;
  return nowHM() >= MEETING_TIME || att.some(a => a.meeting_id === m.id);
}
function attendanceStats(memberId, meetings, att, startNo = 1) {
  const held = meetings.filter(m => m.term_no >= startNo && meetingHeld(m, att));
  const ids = new Set(held.map(m => m.id));
  const mine = att.filter(a => a.member_id === memberId && ids.has(a.meeting_id));
  const c = { geldi: 0, gelmedi: 0, mazeretli: 0 };
  mine.forEach(a => c[a.status]++);
  const n = held.length;
  return { held: n, ...c, isaretsiz: n - mine.length, oran: n ? c.geldi / n : 0, oranMazeretHaric: (n - c.mazeretli) ? c.geldi / (n - c.mazeretli) : 0 };
}
// Ödeme aralığı son günden 14 gün önce açılır (ör. 2. taksit 1–15 Kasım). Aralık açılmadan taksit borç sayılmaz.
const PAY_WINDOW_DAYS = 14;
function payOpens(d) { if (!d?.due_date) return ""; const x = new Date(d.due_date + "T00:00:00"); x.setDate(x.getDate() - PAY_WINDOW_DAYS); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; }
// Yeni üye aidatında son ödeme tarihi kişiye özeldir (charges.due_date); diğerlerinde taksitin tarihi geçerlidir
const dueOf = (c, d) => d && c?.due_date ? { ...d, due_date: c.due_date } : d;
// Yeni üye aidatının dökümü (BKP, Rotary, kalan toplantılar)
const feeDetail = c => c?.detail?.items ? `<ul class="fee-list sm">${c.detail.items.map(x => `<li><span>${esc(x.label)}</span><b>${TL(x.amount)}</b></li>`).join("")}<li class="sum"><span>Toplam${c.detail.parts > 1 ? ` · ${c.detail.parts} taksit` : " · tek ödeme"}</span><b>${TL(c.detail.total)}</b></li></ul>` : "";
const isPayOpen = d => !!d && (!d.due_date || payOpens(d) <= today());
const notOpenTag = d => `<span class="tag">Ödeme başlangıcı: ${trDate(payOpens(d))}</span>`;
function debtOf(memberId, charges, dues) {
  const dmap = Object.fromEntries(dues.map(d => [d.id, d]));
  const open = charges.filter(c => c.member_id === memberId && !c.paid_at).map(c => ({ ...c, due: dueOf(c, dmap[c.due_id]) })).filter(c => c.due && isPayOpen(c.due));
  return { total: open.reduce((s, c) => s + +c.amount, 0), open, overdue: open.filter(c => c.due.due_date < today()) };
}


// Profil fotoğrafı kırpma: fotoğraf yuvarlak çerçevede sürüklenir ve yakınlaştırılır; "Kaydet" 480×480 JPEG döndürür.
function cropPhoto(file) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); toast("Bu fotoğraf açılamadı. Farklı bir dosya dene (HEIC desteklenmeyebilir).", "bad"); resolve(null); };
    img.onload = () => {
      const S = 300, OUT = 480;
      const dlg = document.createElement("dialog");
      dlg.className = "crop-dlg";
      dlg.innerHTML = `<form method="dialog" class="crop-box">
        <h2 style="margin:0 0 4px">Profil fotoğrafı</h2>
        <p class="muted" style="margin:0 0 12px;font-size:.88rem">Fotoğrafı sürükleyerek konumlandır, kaydırıcıyla yakınlaştır. Daire içinde kalan kısım görünür.</p>
        <div class="crop-stage"><canvas width="${S}" height="${S}" aria-label="Kırpma önizlemesi" tabindex="0"></canvas></div>
        <label class="f" style="margin-top:12px">Yakınlaştır<input type="range" min="1" max="3" step="0.01" value="1" class="crop-zoom"></label>
        <div class="row" style="margin-top:14px;justify-content:flex-end"><button type="button" class="btn ghost" data-c="cancel">Vazgeç</button><button type="button" class="btn" data-c="ok">Kaydet</button></div>
      </form>`;
      document.body.appendChild(dlg);
      const cv = dlg.querySelector("canvas"), ctx = cv.getContext("2d"), zoomEl = dlg.querySelector(".crop-zoom");
      const base = Math.max(S / img.naturalWidth, S / img.naturalHeight);
      let zoom = 1, cx = 0.5, cy = 0.5; // görünen alanın merkezi (görsel oranı olarak)
      const geom = (size) => {
        const k = size / S, sc = base * zoom * k, w = img.naturalWidth * sc, h = img.naturalHeight * sc;
        const x = Math.min(0, Math.max(size - w, size / 2 - cx * w)), y = Math.min(0, Math.max(size - h, size / 2 - cy * h));
        return { x, y, w, h };
      };
      const clampC = () => { const g = geom(S); cx = (S / 2 - g.x) / g.w; cy = (S / 2 - g.y) / g.h; };
      const draw = () => { const g = geom(S); ctx.clearRect(0, 0, S, S); ctx.drawImage(img, g.x, g.y, g.w, g.h); };
      draw();
      zoomEl.oninput = () => { zoom = +zoomEl.value; clampC(); draw(); };
      let drag = null;
      cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY }; };
      cv.onpointermove = e => {
        if (!drag) return; const g = geom(S), k = S / cv.getBoundingClientRect().width;
        cx -= (e.clientX - drag.x) * k / g.w; cy -= (e.clientY - drag.y) * k / g.h; drag = { x: e.clientX, y: e.clientY }; clampC(); draw();
      };
      cv.onpointerup = cv.onpointercancel = () => { drag = null; };
      cv.onkeydown = e => {
        const g = geom(S), st = (e.shiftKey ? 20 : 6), m = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
        if (!m) return; e.preventDefault(); cx += m[0] / g.w; cy += m[1] / g.h; clampC(); draw();
      };
      cv.addEventListener("wheel", e => { e.preventDefault(); zoom = Math.min(3, Math.max(1, zoom - e.deltaY * 0.002)); zoomEl.value = String(zoom); clampC(); draw(); }, { passive: false });
      const close = blob => { URL.revokeObjectURL(url); dlg.close(); dlg.remove(); resolve(blob); };
      dlg.querySelector('[data-c="cancel"]').onclick = () => close(null);
      dlg.addEventListener("cancel", e => { e.preventDefault(); close(null); });
      dlg.querySelector('[data-c="ok"]').onclick = () => {
        const out = document.createElement("canvas"); out.width = out.height = OUT;
        const g = geom(OUT), o = out.getContext("2d"); o.imageSmoothingQuality = "high"; o.drawImage(img, g.x, g.y, g.w, g.h);
        out.toBlob(b => close(b), "image/jpeg", 0.9);
      };
      dlg.showModal();
    };
    img.src = url;
  });
}

/* ------------------------------ Profil ------------------------------ */
// Profil: kişinin kendi toplantı tablosu (Yoklama'daki dönem tablosuyla aynı biçim, tek satır, salt okunur)
function myMeetingsTable(p, meetings, marks, startNo, preTitle) {
  if (!meetings.length) return "";
  const SHORT = { geldi: "✓", gelmedi: "✕", mazeretli: "M" }, NAME = { geldi: "geldi", gelmedi: "gelmedi", mazeretli: "mazeretli" };
  const by = new Map(marks.map(x => [x.meeting_id, x.status]));
  const cell = m => {
    const s = by.get(m.id);
    if (startNo && m.term_no < startNo) return `<span class="cell pre" title="${preTitle}">–</span>`;
    return `<span class="cell ${s || ""}" role="img" aria-label="${m.term_no}. toplantı, ${trDate(m.date)}: ${NAME[s] || "işaretsiz"}" title="${trDate(m.date)}: ${NAME[s] || "işaretsiz"}">${SHORT[s] || "·"}</span>`;
  };
  return `<details class="card my-att" style="margin-top:16px"><summary>Katıldığım toplantılar (${meetings.length} toplantı tablosu)</summary>
    <div class="legend" style="margin:12px 0"><span><span class="cell geldi">✓</span>Geldi</span><span><span class="cell gelmedi">✕</span>Gelmedi</span><span><span class="cell mazeretli">M</span>Mazeretli</span><span><span class="cell">·</span>İşaretsiz</span><span><span class="cell pre">–</span>${preTitle}</span></div>
    <div class="tbl-wrap"><table class="matrix"><thead><tr><th>${p.is_guest ? "Misafir" : "Üye"}</th>${meetings.map(m => `<th class="${m.date > today() ? "future" : ""}" title="${trDate(m.date)}${m.label ? " · " + esc(m.label) : ""}">${m.term_no}${m.label ? `<br><small class="mlabel">(${esc(m.label)})</small>` : ""}</th>`).join("")}</tr></thead>
    <tbody><tr><td title="${esc(p.full_name)}">${esc(p.full_name)}</td>${meetings.map(m => `<td class="${m.date > today() ? "future" : ""}">${cell(m)}</td>`).join("")}</tr></tbody></table></div></details>`;
}
async function viewProfile(v) {
  if (me.is_guest) return viewGuestProfile(v);
  const [meetings, att, charges, dues, priv] = await Promise.all([store.listMeetings(), store.listAttendance(), store.listCharges(), store.listDues(), store.getPrivate(me.id)]);
  const st = attendanceStats(me.id, meetings, att, memberStartNo(me, meetings));
  const debt = debtOf(me.id, charges, dues);
  // Yeni üye aidatının dökümü ve taksitleri (henüz ödeme aralığı açılmamış taksit dahil)
  const feeCh = charges.filter(c => c.member_id === me.id && c.detail?.items).sort((x, y) => (x.due_date || "").localeCompare(y.due_date || ""));
  const newFee = feeCh.length ? `<h3 style="margin:16px 0 0;font-size:.95rem">Yeni üye aidatı dökümü</h3>${feeDetail(feeCh[0])}<ul class="fee-list sm">${feeCh.map(c => `<li><span>${esc((dues.find(d => d.id === c.due_id)?.label || "").split(" · ")[1] || "")} · ${c.paid_at ? "ödendi " + trDate(c.paid_at) : "son ödeme " + trDate(c.due_date)}</span><b>${TL(c.amount)}</b></li>`).join("")}</ul>` : "";
  const roles = (me.hide_roles ? [] : me.roles || []).map(r => `<span class="tag cran">${ROLE_LABELS[r]}</span>`).join(" ") + (me.past_president ? ` <span class="tag">Geçmiş dönem başkanı</span>` : "");
  v.innerHTML = header("Profilim") + `
  <div class="card"><div class="profile-head">
    <div class="photo-btn">${avatar(me, "lg")}<label>Değiştir<input type="file" accept="image/*" id="photo" class="sr"></label></div>
    <div><h2>${esc(me.full_name)}</h2><p style="margin:2px 0 8px;font-weight:600">${esc(me.title || "Üye")}</p><div class="row">${roles}</div></div>
  </div></div>
  ${me.honorary ? "" : `<div class="stats" style="margin-top:16px">
    <div class="stat ${debt.total ? "hl" : ""}"><span>Aidat borcu</span><b>${TL(debt.total)}</b></div>
    <div class="stat"><span>Devam oranı</span><b>${pct(st.oran)}</b></div>
    <div class="stat"><span>Katıldığı toplantı</span><b>${st.geldi} / ${st.held}</b></div>
    <div class="stat"><span>Mazeretli · Gelmedi</span><b>${st.mazeretli} · ${st.gelmedi}</b></div>
  </div>
  <div class="grid g2">
    <div class="card"><h2>Aidat durumu</h2>${debt.open.length ? `<div class="tbl-wrap"><table><thead><tr><th>Dönem</th><th>Son ödeme</th><th class="num">Tutar</th></tr></thead><tbody>
      ${debt.open.sort((a, b) => (a.due.due_date || "").localeCompare(b.due.due_date || "")).map(c => `<tr><td>${esc(c.due.label)}</td><td>${c.due.due_date ? trDate(c.due.due_date) : "—"} ${c.due.due_date && c.due.due_date < today() ? '<span class="tag bad">Gecikti</span>' : ""}</td><td class="num">${TL(c.amount)}</td></tr>`).join("")}
      </tbody></table></div>` : `<p class="muted" style="margin:0">Ödenmemiş aidatın yok.</p>`}${newFee}</div>
    <div class="card"><h2>Toplantılara devam</h2>
      <p style="margin:0 0 8px">Bu dönem yapılan ${st.held} toplantının ${st.geldi} tanesine katıldın.</p>
      <div class="bar" aria-hidden="true"><i style="width:${st.oran * 100}%"></i></div>
      <p class="muted" style="font-size:.86rem;margin:10px 0 0">Mazeretli toplantılar hariç devam oranın ${pct(st.oranMazeretHaric)}. ${st.isaretsiz ? `${st.isaretsiz} toplantı henüz işlenmedi.` : ""}</p>
    </div>
  </div>
  ${myMeetingsTable(me, meetings, att.filter(x => x.member_id === me.id), memberStartNo(me, meetings), "Henüz üye değil")}`}
  <form class="card" id="f-me" style="margin-top:16px"><h2>Bilgilerim</h2>
    <div class="grid g2">
      <label class="f">Ad soyad<input type="text" name="full_name" value="${esc(me.full_name)}" required></label>
      <label class="f">Telefon<input type="tel" name="phone" value="${esc(me.phone)}"></label>
      <label class="f">E-posta <small>Değiştirmek için başkana yazın</small><input type="email" value="${esc(me.email)}" disabled></label>
      <label class="f">Doğum tarihi<input type="date" name="birth_date" value="${esc(me.birth_date || "")}"></label>
      <label class="f">Meslek / okul<input type="text" name="profession" value="${esc(me.profession)}"></label>
      <label class="f">Instagram<input type="text" name="instagram" value="${esc(me.instagram || "")}" placeholder="@kullaniciadi"></label>
      <label class="f">Kan grubu <small>Yalnızca sen ve başkan görür</small><input type="text" name="blood_type" value="${esc(priv.blood_type || "")}" placeholder="ör. A Rh+"></label>
      <label class="f">Görev <small>Başkan atar</small><input type="text" value="${esc(me.title || "Üye")}" disabled></label>
    </div>
    <div class="row" style="margin-top:14px"><button class="btn" type="submit">Kaydet</button></div>
  </form>
  <form class="card" id="f-pw" style="margin-top:16px" novalidate><h2>Şifre değiştir</h2>
    <input type="email" name="username" value="${esc(me.email)}" autocomplete="username" hidden>
    <div class="grid g2">
      <label class="f">Yeni şifre <small>En az 8 karakter</small><input type="password" name="pw" autocomplete="new-password" minlength="8" required></label>
      <label class="f">Yeni şifre (tekrar)<input type="password" name="pw2" autocomplete="new-password" minlength="8" required></label>
    </div>
    <p class="err" id="pw-err" role="alert" hidden style="margin:12px 0 0"></p>
    <div class="row" style="margin-top:14px"><button class="btn" type="submit">Şifremi değiştir</button></div>
  </form>`;
  document.getElementById("f-pw").onsubmit = async e => {
    e.preventDefault(); const f = e.target, err = document.getElementById("pw-err");
    const show = m => { err.textContent = m; err.hidden = !m; };
    if (f.pw.value.length < 8) return show("Şifre en az 8 karakter olmalı.");
    if (f.pw.value !== f.pw2.value) return show("İki şifre aynı değil.");
    show("");
    const b = f.querySelector("button"); b.disabled = true;
    try { await store.updatePassword(f.pw.value); f.reset(); toast("Şifren değiştirildi. Bir sonraki girişte yeni şifreni kullan."); }
    catch (er) { show(er.message); }
    b.disabled = false;
  };
  document.getElementById("photo").onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    const blob = await cropPhoto(f); if (!blob) return;
    try { await store.uploadPhoto(me.id, new File([blob], "profil.jpg", { type: "image/jpeg" })); me = await store.me(); toast("Profil fotoğrafın güncellendi."); refresh(); } catch (er) { fail(er); }
  };
  document.getElementById("f-me").onsubmit = async e => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); d.birth_date ||= null;
    try { await store.updateMember(me.id, d); me = await store.me(); toast("Bilgilerin kaydedildi."); refresh(); } catch (er) { fail(er); }
  };
}

// Misafirin profili: geldiği toplantılar, bilgileri, fotoğrafı ve şifresi (aidat ve görev yok)
async function viewGuestProfile(v) {
  const [meetings, gatt, priv] = await Promise.all([store.listMeetings().catch(() => []), store.listGuestAttendance().catch(() => []), store.getGuestPrivate(me.guest_id).catch(() => ({}))]);
  const date = new Map(meetings.map(m => [m.id, m.date]));
  const gRows = gatt.filter(a => a.guest_id === me.guest_id).map(a => ({ ...a, member_id: a.guest_id }));
  const mine = gatt.filter(a => a.guest_id === me.guest_id && a.status === "geldi").map(a => date.get(a.meeting_id)).filter(Boolean).sort();
  v.innerHTML = header("Profilim") + `
  <div class="card"><div class="profile-head">
    <div class="photo-btn">${avatar(me, "lg")}<label>Değiştir<input type="file" accept="image/*" id="photo" class="sr"></label></div>
    <div><h2>${esc(me.full_name)}</h2><p style="margin:2px 0 8px;font-weight:600">Misafir</p><div class="row"><span class="tag">Misafir</span></div></div>
  </div></div>
  <div class="stats" style="margin-top:16px">
    <div class="stat"><span>Geldiğin toplantı</span><b>${mine.length}</b></div>
    <div class="stat"><span>İlk geldiğin toplantı</span><b>${mine.length ? trDate(mine[0]) : "—"}</b></div>
    <div class="stat"><span>Son geldiğin toplantı</span><b>${mine.length ? trDate(mine[mine.length - 1]) : "—"}</b></div>
  </div>
  ${myMeetingsTable(me, meetings, gRows, guestStartNo({ id: me.guest_id, start_meeting_id: me.start_meeting_id }, meetings, gRows), "Henüz gelmemişti")}
  <form class="card" id="f-me" style="margin-top:16px"><h2>Bilgilerim</h2>
    <div class="grid g2">
      <label class="f">Ad soyad<input type="text" name="full_name" value="${esc(me.full_name)}" required></label>
      <label class="f">Telefon<input type="tel" name="phone" value="${esc(me.phone)}"></label>
      <label class="f">E-posta <small>Değiştirmek için başkana yazın</small><input type="email" value="${esc(me.email)}" disabled></label>
      <label class="f">Doğum tarihi<input type="date" name="birth_date" value="${esc(me.birth_date || "")}"></label>
      <label class="f">Meslek / okul<input type="text" name="profession" value="${esc(me.profession)}"></label>
      <label class="f">Instagram<input type="text" name="instagram" value="${esc(me.instagram || "")}" placeholder="@kullaniciadi"></label>
      <label class="f">Kan grubu <small>Yalnızca sen ve başkan görür</small><input type="text" name="blood_type" value="${esc(priv.blood_type || "")}" placeholder="ör. A Rh+"></label>
    </div>
    <div class="row" style="margin-top:14px"><button class="btn" type="submit">Kaydet</button></div>
  </form>
  <form class="card" id="f-pw" style="margin-top:16px" novalidate><h2>Şifre değiştir</h2>
    <input type="email" name="username" value="${esc(me.email)}" autocomplete="username" hidden>
    <div class="grid g2">
      <label class="f">Yeni şifre <small>En az 8 karakter</small><input type="password" name="pw" autocomplete="new-password" minlength="8" required></label>
      <label class="f">Yeni şifre (tekrar)<input type="password" name="pw2" autocomplete="new-password" minlength="8" required></label>
    </div>
    <p class="err" id="pw-err" role="alert" hidden style="margin:12px 0 0"></p>
    <div class="row" style="margin-top:14px"><button class="btn" type="submit">Şifremi değiştir</button></div>
  </form>`;
  document.getElementById("f-pw").onsubmit = async e => {
    e.preventDefault(); const f = e.target, err = document.getElementById("pw-err");
    const show = m => { err.textContent = m; err.hidden = !m; };
    if (f.pw.value.length < 8) return show("Şifre en az 8 karakter olmalı.");
    if (f.pw.value !== f.pw2.value) return show("İki şifre aynı değil.");
    show("");
    const b = f.querySelector("button"); b.disabled = true;
    try { await store.updatePassword(f.pw.value); f.reset(); toast("Şifren değiştirildi. Bir sonraki girişte yeni şifreni kullan."); }
    catch (er) { show(er.message); }
    b.disabled = false;
  };
  document.getElementById("photo").onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    const blob = await cropPhoto(f); if (!blob) return;
    try { await store.uploadGuestPhoto(new File([blob], "profil.jpg", { type: "image/jpeg" })); me = await store.me(); toast("Profil fotoğrafın güncellendi."); refresh(); } catch (er) { fail(er); }
  };
  document.getElementById("f-me").onsubmit = async e => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(e.target));
    try { await store.updateMyGuest(d); me = await store.me(); toast("Bilgilerin kaydedildi."); refresh(); } catch (er) { fail(er); }
  };
}

/* ---------------------------- Üye listesi ---------------------------- */
async function viewMembers(v) {
  const admin = hasRole(me, "baskan");
  // Misafir ekleme ve düzenleme Sekreter, Başkan ve site sahibinde; "Üye al" yalnızca Başkan ve site sahibinde
  const gEdit = can(me, "yoklama", "edit");
  const [members, accounts, guestsFull, guestNames, gatt, gMeetings] = await Promise.all([store.listMembers(), store.listAccounts(),
    me.is_guest ? Promise.resolve([]) : store.listGuests().catch(() => []), (store.listGuestNames ? store.listGuestNames() : Promise.resolve([])).catch(() => []), store.listGuestAttendance().catch(() => []), store.listMeetings().catch(() => [])]);
  // Kan grubu: Başkan (ve site sahibi) listede görür; veri gizli tablolardan gelir
  const blood = admin && store.listBloodTypes ? await store.listBloodTypes().catch(() => ({ members: {}, guests: {} })) : null;
  const bloodTd = v => blood ? `<td data-label="Kan grubu">${esc(v) || none}</td>` : "";
  const bloodTh = blood ? '<th scope="col">Kan grubu</th>' : "";
  // Misafirler: bilgileri (telefon, e-posta, not) yalnızca yoklamayı görebilenlere; diğer üyeler yalnızca isimleri görür.
  const guests = (guestsFull && guestsFull.length ? guestsFull : (guestNames || []).map(n => ({ full_name: n })))
    .filter(g => g.full_name).sort((x, y) => x.full_name.localeCompare(y.full_name, "tr"));
  const guestDetail = !!(guestsFull && guestsFull.length);
  const came = new Map(); (gatt || []).forEach(x => { if (x.status === "geldi") came.set(x.guest_id, (came.get(x.guest_id) || 0) + 1); });
  // 5 toplantıya gelen misafir üyeliğe hazırdır: satır toz pembe, "Üye alınabilir" etiketi
  const READY_VISITS = 5;
  // Misafirlik: ilk geldiği toplantının tarihi (yoksa kayıt tarihi) ve geldiği toplantı sayısı
  const mDate = new Map((gMeetings || []).map(m => [m.id, m.date]));
  const firstCame = new Map(); (gatt || []).forEach(x => { const d = mDate.get(x.meeting_id); if (x.status === "geldi" && d && (!firstCame.has(x.guest_id) || d < firstCame.get(x.guest_id))) firstCame.set(x.guest_id, d); });
  // Hesap belirteci: şifresini oluşturmuş mu? (yalnızca yetkili kişiler görür; veri yoksa hiç gösterilmez)
  const acc = accounts ? new Map(accounts.map(a => [a.id, a])) : null;
  const acctDot = m => {
    if (!acc) return "";
    const a = acc.get(m.id), on = !!a?.has_password;
    const t = on ? `Siteye şifresini oluşturdu${a.last_sign_in_at ? " · son giriş " + trDate(a.last_sign_in_at.slice(0, 10)) : ""}` : "Henüz şifresini oluşturmadı";
    return `<span class="acct ${on ? "on" : ""}" title="${t}" role="img" aria-label="${t}"></span>`;
  };
  const pending = members.filter(m => m.status === "pending");
  const BOARD = ["baskan", "asbaskan", "sekreter", "sayman", "ykuye"];
  // İsmin altı: görevi olanlarda düğme görünümlü görev etiketleri; görevi olmayan (üye, GDB) kişide unvan gri yazı.
  const ROLE_CHIP = r => ROLE_LABELS[r];
  const whoCell = m => {
    const rs = m.hide_roles ? [] : (m.roles || []).filter(r => ROLE_LABELS[r]);
    const gdb = m.past_president ? '<span class="m-gray"><abbr title="Geçmiş dönem başkanı">GDB</abbr></span>' : "";
    const sub = rs.length
      ? `<span class="m-roles">${rs.map(r => `<span class="m-role ${BOARD.includes(r) ? "yk" : "gyk"}">${esc(ROLE_CHIP(r))}</span>`).join("")}${gdb}</span>`
      : `<span class="m-gray">${m.honorary ? "Onur Üyesi" + (m.past_president ? " · Geçmiş Dönem Başkanı" : "") : m.past_president ? "Geçmiş Dönem Başkanı" : "Üye"}</span>`; // tek kaynak: panel rolleri (unvan alanı kullanılmaz)
    const passive = m.status === "passive" ? '<div class="m-tags"><span class="tag">Pasif</span></div>' : "";
    return `<div class="person${acc ? " has-acct" : ""}">${acc ? acctDot(m) : ""}${avatar(m)}<div class="m-name"><b>${esc(m.full_name)}</b>${sub}</div></div>${passive}`;
  };
  const roleText = m => (m.hide_roles ? [] : m.roles || []).map(r => ROLE_LABELS[r] || "").join(" ") + (m.past_president ? " gdb geçmiş dönem başkanı" : "") + (m.honorary ? " onur üyesi" : "");
  const thisMonth = new Date().getMonth() + 1;
  const bday = m => { if (!m.birth_date) return ""; const [, mo, da] = m.birth_date.split("-").map(Number); return `${da} ${MONTHS[mo - 1]}${mo === thisMonth ? ' <span class="tag gold">Bu ay</span>' : ""}`; };
  const none = '<span class="muted" aria-label="Eklenmedi">—</span>';
  const ig = m => m.instagram ? m.instagram.replace(/^@/, "").trim() : "";

  const F = { q: "", f: "aktif" };
  const FILTERS = [
    ["aktif", "Aktif üyeler", isOfficial],
    ["yk", "Yönetim kurulu", m => m.status === "active" && (m.roles || []).some(r => BOARD.includes(r))],
    ["komite", "Komite başkanları", m => m.status === "active" && (m.roles || []).some(r => ROLE_LABELS[r] && !BOARD.includes(r))],
    ["dogum", "Bu ay doğanlar", m => isOfficial(m) && m.birth_date && +m.birth_date.slice(5, 7) === thisMonth],
    ["pasif", "Pasif", m => m.status === "passive"]
  ].filter(([k, , fn]) => k === "aktif" || members.some(fn));

  const row = m => {
    const handle = ig(m);
    return `<tr${m.status === "passive" ? ' class="is-passive"' : ""}>
      <td class="m-who">${whoCell(m)}</td>
      <td data-label="İletişim" class="m-contact"><div class="m-lines">${m.phone ? `<a href="tel:${esc(m.phone.replace(/\s/g, ""))}">${esc(m.phone)}</a>` : ""}${m.email ? `<a class="m-mail" href="mailto:${esc(m.email)}">${esc(m.email)}</a>` : ""}${!m.phone && !m.email ? none : ""}</div></td>
      <td data-label="Doğum günü">${bday(m) || none}</td>
      <td data-label="Meslek / okul">${esc(m.profession) || none}</td>
      <td data-label="Instagram">${handle ? `<a href="https://instagram.com/${esc(handle)}" target="_blank" rel="noopener">@${esc(handle)}</a>` : none}</td>${bloodTd(blood?.members[m.id])}
      <td data-label="Üyelik">${m.joined_at ? trDate(m.joined_at) : none}</td>
      ${admin ? `<td class="m-edit"><button class="btn ghost sm" data-edit="${m.id}" aria-label="${esc(m.full_name)} bilgilerini düzenle">Düzenle</button></td>` : ""}
    </tr>`;
  };
  const list = (fn = FILTERS.find(x => x[0] === F.f)?.[2] || FILTERS[0][2]) => {
    const q = F.q, qd = q.replace(/\D/g, "").replace(/^(90|0)/, "");
    // Telefon biçimden bağımsız eşleşir ("0532 123" = "+90532123…")
    return members.filter(fn)
      .filter(m => !q || [m.full_name, m.title, roleText(m), m.email, m.phone, m.profession, m.instagram].join(" ").toLocaleLowerCase("tr").includes(q)
        || (qd.length >= 3 && String(m.phone || "").replace(/\D/g, "").includes(qd)))
      .sort((a, b) => a.full_name.localeCompare(b.full_name, "tr"));
  };

  const activeCount = members.filter(isOfficial).length, honorary = members.filter(m => m.status === "active" && m.honorary);
  v.innerHTML = header("Üye-Misafir listesi", `${activeCount} aktif üye · ${honorary.length ? `${honorary.length} onur üyesi · ` : ""}${guests.length} misafir`, admin ? `<div class="row"><button class="btn" id="addm">Yeni üye ekle</button><label class="btn ghost" style="cursor:pointer">Excel'den bilgileri al<input type="file" id="xls" accept=".xlsx,.xls,.csv" class="sr"></label></div>` : "") +
    (admin ? `<details class="m-help"><summary>Excel'den alma nasıl çalışır?</summary><p class="muted">Yalnızca listedeki mevcut üyelerin telefon, e-posta, doğum tarihi, meslek, Instagram ve kan grubu bilgilerini günceller; yeni kişi eklemez. Dosya bu tarayıcıda okunur, hiçbir yere yüklenmez.</p></details>` : "") +
    (admin && pending.length ? `<div class="card m-pending" style="margin-bottom:16px"><h2>Onay bekleyen hesaplar <span class="tag warn">${pending.length}</span></h2>${pending.map(m => `<div class="pay-row">${person(m)}<span class="muted">${esc(m.email)}${m.phone ? " · " + esc(m.phone) : ""}</span><button class="btn sm" data-approve="${m.id}">Onayla</button><button class="btn danger sm" data-reject="${m.id}">Pasife al</button></div>`).join("")}</div>` : "") +
    `<div class="m-tools">
      <div class="m-search"><input type="search" id="q" placeholder="Üye ya da misafir ara: isim, görev, komite, telefon, okul" aria-label="Üye ya da misafir ara" autocomplete="off"></div>
      <div class="m-filters" role="group" aria-label="Listeyi süz">${FILTERS.map(([k, l, fn]) => `<button type="button" class="m-chip" data-f="${k}" aria-pressed="${k === F.f}">${l} <span class="m-n">${members.filter(fn).length}</span></button>`).join("")}</div>
    </div>
    <p class="muted m-count" id="mcount" role="status" aria-live="polite"></p>` +
    (acc ? `<p class="muted acct-legend"><span class="lg"><span class="acct on"></span>Siteye şifresini oluşturdu</span> <span class="lg"><span class="acct"></span>Henüz oluşturmadı</span> <span class="lg">· ${members.filter(m => acc.get(m.id)?.has_password).length}/${members.length} kişi</span>${canPanelMail() ? (() => { const n = members.filter(m => neverLoggedIn(m, acc) && m.email).length + guests.filter(g => guestNeverLoggedIn(g, acc)).length; return ` <button type="button" class="btn ghost sm" id="pm-all" ${n ? "" : "disabled"}>Giriş yapmamışlara panel maili gönder (${n})</button>`; })() : ""}</p>` : "") +
    `<div class="tbl-wrap"><table class="stack m-table"><caption class="sr">Üye listesi</caption><thead><tr><th scope="col">Üye</th><th scope="col">İletişim</th><th scope="col">Doğum günü</th><th scope="col">Meslek / okul</th><th scope="col">Instagram</th>${bloodTh}<th scope="col">Üyelik</th>${admin ? '<th scope="col"><span class="sr">İşlem</span></th>' : ""}</tr></thead><tbody id="tb"></tbody></table></div>
    <div class="empty m-empty" id="mempty" hidden><p>Aramanla eşleşen üye yok.</p><button type="button" class="btn ghost sm" id="mclear">Aramayı temizle</button></div>
    ${honorary.length ? `<section class="m-guests" aria-labelledby="h-h"><div class="m-guests-h"><h2 id="h-h">Onur üyeleri</h2><span class="tag">${honorary.length}</span></div>
      <div class="tbl-wrap"><table class="stack m-table"><caption class="sr">Onur üyeleri listesi</caption><thead><tr><th scope="col">Onur üyesi</th><th scope="col">İletişim</th><th scope="col">Doğum günü</th><th scope="col">Meslek / okul</th><th scope="col">Instagram</th>${bloodTh}<th scope="col">Üyelik</th>${admin ? '<th scope="col"><span class="sr">İşlem</span></th>' : ""}</tr></thead><tbody id="htb"></tbody></table></div>
      <p class="muted m-empty-g" id="hempty" hidden>Aramanla eşleşen onur üyesi yok.</p></section>` : ""}
    ${guests.length || gEdit ? `<section class="m-guests" aria-labelledby="g-h"><div class="m-guests-h"><h2 id="g-h">Misafirler</h2><span class="tag">${guests.length}</span>${gEdit ? '<button type="button" class="btn sm" id="g-add">+ Misafir ekle</button>' : ""}</div>
      ${guestDetail || gEdit ? "" : '<p class="muted m-gnote">Misafirlerin iletişim bilgilerini Sekreter ve yönetim görür.</p>'}
      <div class="tbl-wrap"><table class="stack m-table"><caption class="sr">Misafir listesi</caption><thead><tr><th scope="col">Misafir</th>${guestDetail ? '<th scope="col">İletişim</th><th scope="col">Doğum günü</th><th scope="col">Meslek / okul</th><th scope="col">Instagram</th>' + bloodTh + '<th scope="col">Misafirlik</th>' : ""}${gEdit && guestDetail ? '<th scope="col"><span class="sr">İşlem</span></th>' : ""}</tr></thead><tbody id="gtb"></tbody></table></div>
      <p class="muted m-empty-g" id="gempty" hidden>Aramanla eşleşen misafir yok.</p></section>` : ""}
    <dialog id="dlg"></dialog>`;
  const tb = document.getElementById("tb"), qEl = document.getElementById("q");
  const gAdd = document.getElementById("g-add");
  if (gAdd) gAdd.onclick = () => addGuestDialog();
  const render = () => {
    const rows = list();
    tb.innerHTML = rows.map(row).join("");
    document.getElementById("mempty").hidden = rows.length > 0 || !F.q && F.f !== "aktif";
    v.querySelector(".tbl-wrap").hidden = rows.length === 0;
    document.getElementById("mcount").textContent = F.q ? `${rows.length} üye sonucu` : `${rows.length} kişi`;
    const htb = document.getElementById("htb");
    if (htb) {
      const hs = list(m => m.status === "active" && m.honorary);
      htb.innerHTML = hs.map(row).join("");
      document.getElementById("hempty").hidden = hs.length > 0;
      htb.closest(".tbl-wrap").hidden = hs.length === 0;
    }
    const gtb = document.getElementById("gtb");
    if (gtb) {
      const q = F.q, qd = q.replace(/\D/g, "").replace(/^(90|0)/, "");
      const gs = guests.filter(g => !q || [g.full_name, g.email, g.phone, g.note, g.profession, g.instagram].join(" ").toLocaleLowerCase("tr").includes(q) || (qd.length >= 3 && String(g.phone || "").replace(/\D/g, "").includes(qd)));
      gtb.innerHTML = gs.map(g => `<tr${(came.get(g.id) || 0) >= READY_VISITS ? ' class="g-ready"' : ""}><td class="m-who"><div class="person">${avatar(g)}<div><b>${esc(g.full_name)}</b><span>Misafir</span>${(came.get(g.id) || 0) >= READY_VISITS ? '<span class="g-ready-tag">Üye alınabilir</span>' : ""}</div></div></td>${guestDetail ? `
        <td data-label="İletişim" class="m-contact"><div class="m-lines">${g.phone ? `<a href="tel:${esc(String(g.phone).replace(/\s/g, ""))}">${esc(g.phone)}</a>` : ""}${g.email ? `<a class="m-mail" href="mailto:${esc(g.email)}">${esc(g.email)}</a>` : ""}${!g.phone && !g.email ? none : ""}</div></td>
        <td data-label="Doğum günü">${bday(g) || none}</td>
        <td data-label="Meslek / okul">${esc(g.profession) || none}</td>
        <td data-label="Instagram">${ig(g) ? `<a href="https://instagram.com/${esc(ig(g))}" target="_blank" rel="noopener">@${esc(ig(g))}</a>` : none}</td>${bloodTd(blood?.guests[g.id])}
        <td data-label="Misafirlik">${(() => { const d = firstCame.get(g.id) || (g.created_at ? g.created_at.slice(0, 10) : ""), n = came.get(g.id) || 0; return d || n ? `${d ? trDate(d) : ""}${n ? `<span class="m-sub">${n} toplantıya geldi</span>` : ""}` : none; })()}</td>` : ""}${gEdit && guestDetail && g.id ? `<td class="m-edit"><div class="m-gacts"><button class="btn ghost sm" data-gedit="${g.id}" aria-label="${esc(g.full_name)} bilgilerini düzenle">Düzenle</button>${admin ? `<button class="btn sm" data-conv="${g.id}" aria-label="${esc(g.full_name)} üye al">Üye al</button>` : ""}</div></td>` : ""}</tr>`).join("");
      gtb.querySelectorAll("[data-gedit]").forEach(b => b.onclick = () => editGuest(guests.find(x => x.id === b.dataset.gedit)));
      gtb.querySelectorAll("[data-conv]").forEach(b => b.onclick = () => convertGuestDialog(guests.find(x => x.id === b.dataset.conv), came.get(b.dataset.conv) || 0));
      document.getElementById("gempty").hidden = gs.length > 0;
      gtb.closest(".tbl-wrap").hidden = gs.length === 0;
    }
    v.querySelectorAll("#tb [data-edit], #htb [data-edit]").forEach(b => b.onclick = () => editMember(members.find(m => m.id === b.dataset.edit)));
    const pmAll = document.getElementById("pm-all");
    if (pmAll && !pmAll.dataset.bound) { pmAll.dataset.bound = "1"; pmAll.onclick = async () => {
      const list = members.filter(m => neverLoggedIn(m, acc) && m.email), glist = guests.filter(g => guestNeverLoggedIn(g, acc));
      if (!list.length && !glist.length) return;
      if (!confirm(`Hiç giriş yapmamış ve şifresini oluşturmamış ${list.length + glist.length} kişiye panel maili gönderilsin mi?\n\n${[...list.map(m => m.full_name), ...glist.map(g => g.full_name + " (misafir)")].join("\n")}`)) return;
      pmAll.disabled = true; pmAll.textContent = "Gönderiliyor…";
      try { await sendPanelMails(list, glist); } catch (er) { fail(er); }
      refresh();
    }; }
  };
  qEl.oninput = () => { F.q = qEl.value.trim().toLocaleLowerCase("tr"); render(); };
  document.getElementById("mclear").onclick = () => { qEl.value = ""; F.q = ""; F.f = "aktif"; v.querySelectorAll("[data-f]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.f === "aktif"))); render(); qEl.focus(); };
  v.querySelectorAll("[data-f]").forEach(b => b.onclick = () => { F.f = b.dataset.f; v.querySelectorAll("[data-f]").forEach(x => x.setAttribute("aria-pressed", String(x === b))); render(); });
  render();
  if (admin) {
    document.getElementById("addm").onclick = () => editMember(null);
    document.getElementById("xls").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) importMembers(f, members); };
  }
  v.querySelectorAll("[data-approve]").forEach(b => b.onclick = async () => { try { await store.approveMember(b.dataset.approve); toast("Üye onaylandı."); refresh(); } catch (e) { fail(e); } });
  v.querySelectorAll("[data-reject]").forEach(b => b.onclick = async () => { if (!confirm("Bu hesap pasife alınsın mı? Kişi panele giremez; sonra üye düzenlemeden yeniden aktif yapılabilir.")) return; try { await store.updateMember(b.dataset.reject, { status: "passive" }); toast("Hesap pasife alındı."); refresh(); } catch (e) { fail(e); } });
}

// Başkan, asbaşkan ve geçmiş dönem başkanlığını yalnızca site sahibi atar (veritabanı da engeller)
const OWNER_ONLY = ["baskan", "asbaskan"];
// Panel maili: hiç giriş yapmamış ve şifre belirlememiş aktif üyelere şifre belirleme bağlantısı (Başkan, Sekreter, sahip)
const canPanelMail = () => hasRole(me, "baskan") || hasRole(me, "sekreter");
const neverLoggedIn = (m, accMap) => { const a = accMap?.get(m.id); return m.status === "active" && !(a?.has_password || a?.last_sign_in_at); };
// Misafir: hesabı yoksa ya da hesabı olup hiç girmemişse (e-postası olan)
const guestNeverLoggedIn = (g, accMap) => { if (!g?.id || !g.email) return false; if (!g.user_id) return true; const a = accMap?.get(g.user_id); return !(a?.has_password || a?.last_sign_in_at); };
async function sendPanelMails(list, guestList = []) {
  const r = await store.sendLoginMails(list.map(m => m.id), guestList.map(g => g.id));
  const sent = r?.sent || [], skipped = r?.skipped || [];
  const msg = [sent.length ? `Panel maili gönderildi: ${sent.map(esc).join(", ")}.` : "", skipped.length ? `Gönderilemedi: ${skipped.map(s => `${esc(s.name)} (${esc(s.reason)})`).join(", ")}.` : ""].filter(Boolean).join(" ");
  toast(msg || "Gönderilecek kimse yok.", sent.length ? "" : "bad");
  return r;
}

async function editMember(m) {
  const isNew = !m;
  m ||= { full_name: "", title: "Üye", phone: "", email: "", status: "active", joined_at: today(), roles: [], past_president: false };
  const [priv, meetings, accs] = await Promise.all([isNew ? {} : store.getPrivate(m.id), store.listMeetings().catch(() => []), isNew || !canPanelMail() ? null : store.listAccounts().catch(() => null)]);
  const mailOk = !isNew && accs && neverLoggedIn(m, new Map(accs.map(a => [a.id, a])));
  const dlg = document.getElementById("dlg");
  dlg.innerHTML = `<form method="dialog" id="f-em">
    <h2>${isNew ? "Yeni üye ekle" : esc(m.full_name)}</h2>
    ${isNew && store.mode === "supabase" ? `<p class="muted" style="margin:0">Üyeye e-postasına bir davet gider; bağlantıya tıklayıp şifresini belirleyince panele girebilir.</p>` : ""}
    <div class="grid g2">
      <label class="f">Ad soyad<input type="text" name="full_name" value="${esc(m.full_name)}" required></label>
      <label class="f">Telefon<input type="tel" name="phone" value="${esc(m.phone)}" placeholder="05xx xxx xx xx"></label>
      <label class="f">E-posta<input type="email" name="email" value="${esc(m.email)}" ${isNew && store.mode === "supabase" ? "required" : ""}></label>
      <label class="f">Doğum tarihi<input type="date" name="birth_date" value="${esc(m.birth_date || "")}"></label>
      <label class="f">Meslek / okul<input type="text" name="profession" value="${esc(m.profession || "")}"></label>
      <label class="f">Instagram<input type="text" name="instagram" value="${esc(m.instagram || "")}" placeholder="@kullaniciadi"></label>
      <label class="f">Kan grubu<input type="text" name="blood_type" value="${esc(priv.blood_type || "")}" placeholder="ör. A Rh+"></label>
      <label class="f">Üyelik tarihi<input type="date" name="joined_at" value="${esc(m.joined_at || "")}"></label>
${!isNew && accs ? `<div class="pm-row"><button type="button" class="btn ghost sm" id="pm-one" ${mailOk && m.email ? "" : "disabled"}>Panel maili gönder</button><small class="muted">${!mailOk ? "Bu kişi siteye girmiş ya da şifresini oluşturmuş." : m.email ? "Şifre belirleme bağlantısı e-posta adresine gider." : "Önce e-posta adresini kaydet."}</small></div>` : ""}
      <label class="f">Yoklamada başladığı toplantı <small>Üye alındığı toplantı; devam oranı buradan itibaren hesaplanır</small><select name="start_meeting_id"><option value="">Dönem başından</option>${meetings.map(x => `<option value="${x.id}" ${m.start_meeting_id === x.id ? "selected" : ""}>${x.term_no}. toplantı · ${trDate(x.date)}</option>`).join("")}</select></label>
    </div>
    <fieldset><legend style="font-weight:700;margin-bottom:6px">Dönem görevi</legend><div class="grid g2">
      ${ROLE_GROUPS.map(([g, keys]) => `<p class="role-grp">${g}</p>` + keys.map(k => { const lock = OWNER_ONLY.includes(k) && !me.is_owner; return `<label class="check${lock ? " locked" : ""}"${lock ? ' title="Yalnızca site sahibi değiştirebilir"' : ""}><input type="checkbox" name="role" value="${k}" ${(m.roles || []).includes(k) ? "checked" : ""}${lock ? " disabled" : ""}> ${ROLE_LABELS[k]}</label>`; }).join("")).join("")}
      <p class="role-grp">Diğer</p>
      <label class="check${me.is_owner ? "" : " locked"}"${me.is_owner ? "" : ' title="Yalnızca site sahibi değiştirebilir"'}><input type="checkbox" name="past_president" ${m.past_president ? "checked" : ""}${me.is_owner ? "" : " disabled"}> Geçmiş dönem başkanı (tüm panelleri görür)</label>
      <label class="check"><input type="checkbox" name="honorary" ${m.honorary ? "checked" : ""}> Onur üyesi (panele girer; resmî üye sayılmaz, aidat ve yoklama işlenmez)</label>
    </div></fieldset>
    <div class="row"><button class="btn" value="save">Kaydet</button><button class="btn ghost" value="cancel" formnovalidate>Vazgeç</button>${!isNew && hasRole(me, "baskan") && m.id !== me.id ? '<div class="spacer"></div><button type="button" class="btn danger" id="m-del">Üyeyi sil</button>' : ""}</div>
  </form>`;
  if (!dlg.open) dlg.showModal();
  const mDel = dlg.querySelector("#m-del");
  if (mDel) mDel.onclick = async () => {
    const typed = prompt(`${m.full_name} kalıcı olarak silinecek: panel hesabı, yoklama ve aidat kayıtları da silinir ve geri alınamaz.\n\nKulüpten ayrılan biri için “Durum”u Pasif yapman yeterli olabilir.\n\nSilmek için kişinin adını aynen yaz:`);
    if (typed == null) return;
    if (typed.trim().toLocaleLowerCase("tr") !== String(m.full_name).trim().toLocaleLowerCase("tr")) return fail("Ad eşleşmedi; üye silinmedi.");
    mDel.disabled = true; mDel.textContent = "Siliniyor…";
    try { await store.deleteMember(m.id); dlg.close(); toast(`${esc(m.full_name)} silindi.`); refresh(); }
    catch (er) { fail(er); mDel.disabled = false; mDel.textContent = "Üyeyi sil"; }
  };
  // Pencerenin dışına (karartılmış alana) tıklanınca kapanır.
  // (Basma da bırakma da dışarıda olmalı; metin seçerken dışarı kayınca kapanmaz.)
  const outside = e => { if (e.target !== dlg) return false; const r = dlg.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
  let downOut = false;
  dlg.onpointerdown = e => { downOut = outside(e); };
  dlg.onclick = e => { if (downOut && outside(e)) dlg.close(); downOut = false; };
  const pmOne = dlg.querySelector("#pm-one");
  if (pmOne) pmOne.onclick = async () => {
    if (!confirm(`${m.full_name} için ${m.email} adresine panel maili gönderilsin mi?`)) return;
    pmOne.disabled = true; pmOne.textContent = "Gönderiliyor…";
    try { const r = await sendPanelMails([m]); pmOne.textContent = r?.sent?.length ? "Gönderildi" : "Panel maili gönder"; if (!r?.sent?.length) pmOne.disabled = false; }
    catch (er) { fail(er); pmOne.disabled = false; pmOne.textContent = "Panel maili gönder"; }
  };
  dlg.querySelector("form").onsubmit = async e => {
    if (e.submitter?.value !== "save") return;
    const fd = new FormData(e.target);
    const patch = { full_name: fd.get("full_name"), phone: fd.get("phone"), email: fd.get("email"), birth_date: fd.get("birth_date") || null, profession: fd.get("profession"), instagram: fd.get("instagram"), blood_type: fd.get("blood_type"), status: m.status || "active", joined_at: fd.get("joined_at") || null, roles: me.is_owner ? fd.getAll("role") : [...fd.getAll("role").filter(r => !OWNER_ONLY.includes(r)), ...(m.roles || []).filter(r => OWNER_ONLY.includes(r))], past_president: me.is_owner ? fd.has("past_president") : !!m.past_president, honorary: fd.has("honorary"), hide_roles: false, start_meeting_id: fd.get("start_meeting_id") || null };
    if (patch.honorary !== !!m.honorary) patch.title = patch.honorary ? "Onur Üyesi" : "Üye";
    // Komite görevi devri: yeni verilen komite başka bir aktif üyedeyse, görev ve panel erişimi eski kişiden alınıp bu kişiye aktarılır.
    const COMMITTEES = ROLE_GROUPS[1][1];
    const added = (patch.roles || []).filter(r => COMMITTEES.includes(r) && !(m.roles || []).includes(r));
    let handover = [];
    if (added.length) {
      const all = await store.listMembers().catch(() => []);
      handover = added.flatMap(r => all.filter(x => x.id !== m.id && x.status === "active" && (x.roles || []).includes(r)).map(x => ({ r, x })));
      if (handover.length) {
        const lines = handover.map(({ r, x }) => `• ${ROLE_LABELS[r]}: ${x.full_name} → ${patch.full_name}`).join("\n");
        if (!confirm(`Bu komite görevleri şu an başka birinde:\n${lines}\n\nTamam: görev ve panel erişimi eski kişiden alınıp ${patch.full_name} kişisine aktarılır.\nİptal: görev ikisinde de kalır.`)) handover = [];
      }
      // Unvanı boş ya da "Üye" ise yeni komitenin unvanı yazılır.
      if (!patch.title || /^üye$/i.test(String(patch.title).trim())) patch.title = ROLE_LABELS[added[0]] + " Başkanı";
    }
    try {
      for (const { r, x } of handover) {
        const title = String(x.title || "").trim().toLocaleLowerCase("tr") === (ROLE_LABELS[r] + " Başkanı").toLocaleLowerCase("tr") ? "Üye" : x.title;
        await store.updateMember(x.id, { roles: (x.roles || []).filter(k => k !== r), title });
      }
      if (handover.length) toast(`Görev devredildi: ${handover.map(({ r, x }) => `${esc(ROLE_LABELS[r])} (${esc(x.full_name)} → ${esc(patch.full_name)})`).join(", ")}`);
      if (isNew) {
        const { roles, past_president, honorary, status, hide_roles, start_meeting_id, ...base } = patch;
        const created = await store.addMember(base);
        if (created?.id && (roles.length || past_president || honorary || status !== "active" || hide_roles || start_meeting_id)) await store.updateMember(created.id, { roles, past_president, honorary, status, hide_roles, start_meeting_id });
        toast(`${esc(patch.full_name)} üye listesine eklendi.`);
      } else { await store.updateMember(m.id, patch); if (m.id === me.id) me = await store.me(); toast("Üye bilgileri kaydedildi."); }
      refresh();
    } catch (er) { fail(er); }
  };
}

/* ------------------------- Misafiri üye yap ------------------------- */
// Başkan/sahip: misafiri üye statüsüne geçirir. Davet e-postası gider, üyelik tarihinden sonraki taksitler borç olur,
// misafirken geldiği toplantılar devamına aktarılır, misafir listesinden çıkar.
// Misafir bilgileri (Başkan/sahip): üyelerdeki alanlar; kan grubu gizli tabloda
// Üye-Misafir listesinden yeni misafir: kaydedilir, yoklamaya ilk geldiği toplantıda işaretlenir
async function addGuestDialog() {
  const dlg = document.getElementById("dlg");
  dlg.innerHTML = `<form method="dialog"><h2>Yeni misafir</h2>
    <div class="grid g2">
      <label class="f">Ad soyad<input type="text" name="full_name" required autocomplete="off"></label>
      <label class="f">Telefon<input type="tel" name="phone" placeholder="05xx xxx xx xx"></label>
      <label class="f">E-posta<input type="email" name="email"></label>
      <label class="f">Instagram<input type="text" name="instagram" placeholder="@kullaniciadi"></label>
      <label class="f">Meslek / okul<input type="text" name="profession"></label>
      <label class="f">Not<input type="text" name="note"></label>
    </div>
    <p class="muted" style="margin:0">Geldiği toplantıları Yoklama sayfasından işaretleyebilirsin.</p>
    <div class="row"><button class="btn" value="save">Kaydet</button><button class="btn ghost" value="cancel" formnovalidate>Vazgeç</button></div>
  </form>`;
  if (!dlg.open) dlg.showModal();
  dlg.onpointerdown = dlg.onclick = null;
  const form = dlg.querySelector("form");
  form.full_name.focus();
  form.onsubmit = async e => {
    if (e.submitter?.value !== "save") return;
    e.preventDefault();
    const fd = new FormData(form), s = k => String(fd.get(k) || "").trim();
    const btn = e.submitter; btn.disabled = true;
    try {
      const g = await store.saveGuest({ full_name: s("full_name"), phone: s("phone"), email: s("email"), note: s("note") });
      if (s("instagram") || s("profession")) await store.updateGuestInfo(g.id, { full_name: g.full_name, instagram: s("instagram").replace(/^@/, "") || null, profession: s("profession") || null });
      dlg.close(); toast(`${esc(g.full_name)} misafir olarak eklendi.`); refresh();
    } catch (er) { fail(er); btn.disabled = false; }
  };
}

async function editGuest(g) {
  if (!g) return;
  const priv = await store.getGuestPrivate(g.id).catch(() => ({}));
  const dlg = document.getElementById("dlg");
  dlg.innerHTML = `<form method="dialog"><h2>${esc(g.full_name)} <span class="tag">Misafir</span></h2>
    <div class="grid g2">
      <label class="f">Ad soyad<input type="text" name="full_name" value="${esc(g.full_name)}" required></label>
      <label class="f">Telefon<input type="tel" name="phone" value="${esc(g.phone || "")}" placeholder="05xx xxx xx xx"></label>
      <label class="f">E-posta<input type="email" name="email" value="${esc(g.email || "")}"></label>
      <label class="f">Doğum tarihi<input type="date" name="birth_date" value="${esc(g.birth_date || "")}"></label>
      <label class="f">Meslek / okul<input type="text" name="profession" value="${esc(g.profession || "")}"></label>
      <label class="f">Instagram<input type="text" name="instagram" value="${esc(g.instagram || "")}" placeholder="@kullaniciadi"></label>
      <label class="f">Kan grubu<input type="text" name="blood_type" value="${esc(priv.blood_type || "")}" placeholder="ör. A Rh+"></label>
      <label class="f">Not<input type="text" name="note" value="${esc(g.note || "")}"></label>
    </div>
    <div class="g-acct">${g.user_id ? '<span class="tag ok">Panel hesabı var</span> <small class="muted">Misafir panele kendi şifresiyle girer.</small>'
      : `<button type="button" class="btn ghost sm" id="g-invite" ${g.email ? "" : "disabled"}>Panele davet et</button> <small class="muted">${g.email ? "E-posta adresine şifre belirleme bağlantısı gider." : "Davet için önce e-posta adresini kaydet."}</small>`}</div>
    <div class="row"><button class="btn" value="save">Kaydet</button><button class="btn ghost" value="cancel" formnovalidate>Vazgeç</button>${can(me, "yoklama", "edit") ? '<div class="spacer"></div><button type="button" class="btn danger" id="g-del">Misafiri sil</button>' : ""}</div>
  </form>`;
  if (!dlg.open) dlg.showModal();
  const gDel = dlg.querySelector("#g-del");
  if (gDel) gDel.onclick = async () => {
    if (!confirm(`${g.full_name} misafir listesinden ve tüm yoklama kayıtlarından silinsin mi? Bu işlem geri alınamaz.`)) return;
    gDel.disabled = true;
    try { await store.deleteGuest(g.id); dlg.close(); toast(`${esc(g.full_name)} silindi.`); refresh(); }
    catch (er) { fail(er); gDel.disabled = false; }
  };
  const outside = e => { if (e.target !== dlg) return false; const r = dlg.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
  let downOut = false;
  dlg.onpointerdown = e => { downOut = outside(e); };
  dlg.onclick = e => { if (downOut && outside(e)) dlg.close(); downOut = false; };
  const form = dlg.querySelector("form");
  const inv = dlg.querySelector("#g-invite");
  if (inv) inv.onclick = async () => {
    if (!confirm(`${g.full_name} için ${g.email} adresine panel daveti gönderilsin mi?`)) return;
    inv.disabled = true; inv.textContent = "Gönderiliyor…";
    try { await store.inviteGuest(g.id); dlg.close(); toast(`${esc(g.full_name)} panele davet edildi.`); refresh(); }
    catch (er) { fail(er); inv.disabled = false; inv.textContent = "Panele davet et"; }
  };
  form.onsubmit = async e => {
    if (e.submitter?.value !== "save") return;
    e.preventDefault();
    const fd = new FormData(form), s = k => String(fd.get(k) || "").trim();
    try {
      await store.updateGuestInfo(g.id, { full_name: s("full_name"), phone: s("phone") || null, email: s("email") || null, birth_date: s("birth_date") || null, profession: s("profession") || null, instagram: s("instagram").replace(/^@/, "") || null, note: s("note") || null, blood_type: s("blood_type") });
      dlg.close(); toast("Misafir bilgileri kaydedildi."); refresh();
    } catch (er) { fail(er); }
  };
}

async function convertGuestDialog(g, cameCount) {
  if (!g) return;
  const dlg = document.getElementById("dlg");
  const [meetings, feeTerm] = await Promise.all([store.listMeetings().catch(() => []), store.getTerm()]);
  const feeHtml = d => { const fee = newMemberFee(meetings, d, feeTerm.start_date); return `<ul class="fee-list">${fee.items.map(x => `<li><span>${esc(x.label)}</span><b>${TL(x.amount)}</b></li>`).join("")}<li class="sum"><span>Toplam</span><b>${TL(fee.total)}</b></li>${fee.parts.map(x => `<li><span>${esc(x.label.split(" · ")[1])} · son ödeme ${trDate(x.due_date)}</span><b>${TL(x.amount)}</b></li>`).join("")}</ul>`; };
  dlg.innerHTML = `<form method="dialog" class="conv-form"><h2>${esc(g.full_name)} üye olarak alınsın</h2>
    <p class="muted" style="margin:0 0 12px">Misafir listesinden çıkar ve üye listesine eklenir. Panel hesabı için e-posta adresine davet gider.</p>
    <div class="grid g2">
      <label class="f">Ad soyad<input name="full_name" required value="${esc(g.full_name)}"></label>
      <label class="f">Üyelik tarihi<input type="date" name="joined_at" required value="${today()}"></label>
      <label class="f">E-posta <small>Davet buraya gider</small><input type="email" name="email" required value="${esc(g.email || "")}"></label>
      <label class="f">Telefon<input type="tel" name="phone" value="${esc(g.phone || "")}"></label>
    </div>
    <div class="conv-sum">
      <p><b>Yeni üye aidatı</b></p><div id="conv-fee">${feeHtml(today())}</div>
      <p><b>Devam:</b> ${cameCount ? `Misafir olarak geldiği ${cameCount} toplantı devamına aktarılacak.` : "Misafir olarak kayıtlı devamı yok; devam oranı üyelik tarihinden sonraki ilk toplantıdan başlar."}</p>
    </div>
    <div class="row"><button class="btn" value="ok">Üye al</button><button class="btn ghost" value="cancel" formnovalidate>Vazgeç</button></div>
  </form>`;
  if (!dlg.open) dlg.showModal();
  const form = dlg.querySelector("form");
  form.joined_at.oninput = () => { if (form.joined_at.value) dlg.querySelector("#conv-fee").innerHTML = feeHtml(form.joined_at.value); };
  form.onsubmit = async e => {
    if (e.submitter?.value !== "ok") return;
    e.preventDefault();
    const fd = new FormData(form), btn = e.submitter;
    btn.disabled = true; btn.textContent = "Üye alınıyor…";
    try {
      const r = await store.convertGuest({ guest_id: g.id, full_name: String(fd.get("full_name")).trim(), email: String(fd.get("email")).trim(), phone: String(fd.get("phone") || "").trim(), joined_at: fd.get("joined_at") });
      dlg.close();
      toast(`${esc(g.full_name)} üye olarak alındı. ${TL(r.total)} aidat borcu eklendi, ${r.attendance} toplantının yoklama kaydı aktarıldı.`);
      refresh();
    } catch (er) { fail(er); btn.disabled = false; btn.textContent = "Üye al"; }
  };
}

/* ------------------------- Excel'den üye bilgisi ------------------------- */
const XLSX_URL = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
const loadScript = src => new Promise((res, rej) => { if ([...document.scripts].some(s => s.src === src)) return res(); const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Gerekli kütüphane yüklenemedi. İnternet bağlantını kontrol et.")); document.head.appendChild(s); });
const norm = s => String(s || "").replace(/İ/g, "i").replace(/I/g, "ı").toLocaleLowerCase("tr").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
function lev(a, b) { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; }
function excelDate(v) {
  if (v == null || v === "") return null;
  if (typeof v === "string" && /^d{4,5}(.d+)?$/.test(v.trim())) v = +v;
  if (typeof v === "number") { const d = new Date(Math.round((v - 25569) * 864e5)); return d.toISOString().slice(0, 10); }
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
  const m = String(v).trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const iso = String(v).match(/^\d{4}-\d{2}-\d{2}/); return iso ? iso[0] : null;
}
const cleanPhone = v => { const d = String(v || "").replace(/\D/g, ""); if (!d) return ""; const n = d.startsWith("90") ? d.slice(2) : d.startsWith("0") ? d.slice(1) : d; return n.length === 10 ? `0${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6, 8)} ${n.slice(8)}` : String(v).trim(); };
async function importMembers(file, members) {
  try {
    await loadScript(XLSX_URL);
    const wb = window.XLSX.read(await file.arrayBuffer(), { type: "array" });
    const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" });
    const hi = rows.findIndex(r => r.some(c => /isim|ad soyad/i.test(norm(c))));
    if (hi < 0) throw new Error("Dosyada \"İsim Soyisim\" sütunu bulunamadı.");
    const H = rows[hi].map(norm), col = re => H.findIndex(h => re.test(h));
    const C = { name: col(/isim|ad soyad/), birth: col(/dogum/), phone: col(/telefon|tel/), mail: col(/mail|e posta/), insta: col(/instagram/), job: col(/meslek/), blood: col(/kan/) };
    const people = rows.slice(hi + 1).filter(r => String(r[C.name] || "").trim()).map(r => ({ r, n: norm(r[C.name]) }));
    const site = members.filter(m => m.status !== "pending");
    const updated = [], missing = [];
    for (const m of site) {
      const mn = norm(m.full_name);
      let best = people.find(p => p.n === mn);
      if (!best) { const c = people.map(p => ({ p, d: lev(p.n, mn) })).sort((a, b) => a.d - b.d)[0]; if (c && c.d <= 2) best = c.p; }
      if (!best) { missing.push(m.full_name); continue; }
      const r = best.r, patch = {};
      if (C.phone >= 0 && r[C.phone]) patch.phone = cleanPhone(r[C.phone]);
      if (C.mail >= 0 && r[C.mail]) patch.email = String(r[C.mail]).trim().toLowerCase();
      if (C.birth >= 0 && excelDate(r[C.birth])) patch.birth_date = excelDate(r[C.birth]);
      if (C.job >= 0 && r[C.job]) patch.profession = String(r[C.job]).trim();
      if (C.insta >= 0 && r[C.insta] && String(r[C.insta]).trim() !== "-") patch.instagram = String(r[C.insta]).trim().replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/.*$/, "").replace(/^@/, "");
      if (C.blood >= 0 && r[C.blood]) patch.blood_type = String(r[C.blood]).trim();
      await store.updateMember(m.id, patch);
      updated.push(m.full_name);
    }
    me = await store.me();
    const skipped = people.length - updated.length;
    toast(`${updated.length} üyenin bilgileri güncellendi.${missing.length ? ` Listede bulunamayan: ${esc(missing.join(", "))}.` : ""} ${skipped > 0 ? `Listedeki diğer ${skipped} kişi eklenmedi.` : ""}`);
    refresh();
  } catch (e) { fail(e); }
}

/* ------------------------------ Yoklama ------------------------------ */
let selMeeting = null, attOpen = false; // attOpen: yoklama işleme bölümü açık mı
// Toplantının saati ve yeri (boşsa kulübün olağan düzeni)
const mTime = m => String(m?.start_time || "19:30").slice(0, 5);
const mPlace = m => (m?.place || "").trim() || "HybridHub";

/* ---------------- Toplantı takvimi (Sekreter, Başkan) ---------------- */
async function viewMeetingPlan(v) {
  const [term, meetings] = await Promise.all([store.getTerm(), store.listMeetings()]);
  const todayIso = today();
  const DAYS_S = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
  const dayOf = iso => iso ? DAYS_S[new Date(iso + "T12:00").getDay()] : "";
  const rows = meetings.map(m => ({ ...m, _t: mTime(m), _p: (m.place || "").trim(), _l: m.label || "", _d: m.date }));
  const next = rows.find(r => r.date >= todayIso);
  const row = r => `<tr data-id="${r.id}" class="${r.date < todayIso ? "mp-past" : ""}${r === next ? " mp-next" : ""}">
      <th scope="row"><div class="mp-nos"><label>Kulüp<input type="number" name="club_no" value="${r.club_no}" min="1" max="9999" inputmode="numeric" aria-label="${r.term_no}. toplantının kulüp toplantı numarası"></label><span aria-hidden="true">/</span><label>Dönem<input type="number" name="term_no" value="${r.term_no}" min="1" max="99" inputmode="numeric" aria-label="${r.term_no}. toplantının dönem içindeki numarası"></label></div></th>
      <td data-label="Tarih"><div class="mp-date"><input type="date" name="date" value="${esc(r.date)}" aria-label="${r.term_no}. toplantı tarihi"><span class="mp-day">${dayOf(r.date)}</span></div></td>
      <td data-label="Saat"><input type="time" name="time" value="${esc(r._t)}" step="900" aria-label="${r.term_no}. toplantı saati"></td>
      <td data-label="Yer"><input type="text" name="place" value="${esc(r._p)}" placeholder="HybridHub" aria-label="${r.term_no}. toplantı yeri"></td>
      <td data-label="Not"><input type="text" name="label" value="${esc(r._l)}" placeholder="ör. Rotary ortak" aria-label="${r.term_no}. toplantı etiketi"></td>
    </tr>`;
  const past = rows.filter(r => r.date < todayIso), up = rows.filter(r => r.date >= todayIso);
  v.innerHTML = header("Toplantı takvimi", `${esc(term.name)} dönemi. Buradaki tarih, saat ve yer anasayfadaki “Sıradaki toplantı” kartında, misafir başvuru formunda, takvimde ve otomatik toplantı e-postasında kullanılır.`) + `
    <div class="card mp-card">
      ${next ? `<p class="mp-now">Sitede görünen sıradaki toplantı: <b>${trDate(next.date)} ${dayOf(next.date)}, ${esc(next._t)}</b> · ${esc(next._p || "HybridHub")} · ${next.club_no}. toplantı</p>` : '<p class="mp-now">Bu dönem için ileri tarihli toplantı yok; sitede eski kurala göre tarih gösterilir.</p>'}
      <label class="mp-shift"><input type="checkbox" id="mp-shift"> Bir tarihi değiştirince sonraki toplantılar da aynı gün sayısı kadar kaysın</label>
      <label class="mp-shift"><input type="checkbox" id="mp-renum" checked> Bir toplantı numarasını değiştirince sonraki toplantılar da sırayla numaralansın</label>
      <div class="tbl-wrap"><table class="stack mp-table"><caption class="sr">Yaklaşan toplantılar</caption><thead><tr><th scope="col">Toplantı</th><th scope="col">Tarih</th><th scope="col">Saat</th><th scope="col">Yer</th><th scope="col">Not</th></tr></thead>
        <tbody id="mp-up">${up.map(row).join("") || '<tr><td colspan="5" class="muted">Yaklaşan toplantı yok.</td></tr>'}</tbody></table></div>
      <div class="mp-actions"><button type="button" class="btn ghost" id="mp-add">+ Toplantı ekle</button><span class="spacer"></span><span class="muted" id="mp-count" role="status" aria-live="polite"></span><button type="button" class="btn" id="mp-save" disabled>Değişiklikleri kaydet</button></div>
      <p class="err" id="mp-warn" role="alert" hidden></p>
    </div>
    ${past.length ? `<details class="card mp-pastbox"><summary>Geçmiş toplantılar (${past.length})</summary><div class="tbl-wrap"><table class="stack mp-table"><thead><tr><th scope="col">Toplantı</th><th scope="col">Tarih</th><th scope="col">Saat</th><th scope="col">Yer</th><th scope="col">Not</th></tr></thead><tbody>${past.map(row).join("")}</tbody></table></div></details>` : ""}`;
  const byId = new Map(rows.map(r => [r.id, r]));
  const saveBtn = document.getElementById("mp-save"), cnt = document.getElementById("mp-count"), warn = document.getElementById("mp-warn");
  const read = tr => ({ club_no: +tr.querySelector("[name=club_no]").value || 0, term_no: +tr.querySelector("[name=term_no]").value || 0, date: tr.querySelector("[name=date]").value, time: tr.querySelector("[name=time]").value, place: tr.querySelector("[name=place]").value.trim(), label: tr.querySelector("[name=label]").value.trim() });
  const dirty = () => [...v.querySelectorAll("tr[data-id]")].filter(tr => { const r = byId.get(tr.dataset.id), x = read(tr); return x.club_no !== r.club_no || x.term_no !== r.term_no || x.date !== r.date || x.time !== r._t || x.place !== r._p || x.label !== r._l; });
  const refreshState = () => {
    const d = dirty(); d.forEach(tr => tr.classList.add("mp-dirty"));
    v.querySelectorAll("tr[data-id]").forEach(tr => { if (!d.includes(tr)) tr.classList.remove("mp-dirty"); tr.querySelector(".mp-day").textContent = dayOf(read(tr).date); });
    saveBtn.disabled = !d.length; cnt.textContent = d.length ? `${d.length} toplantıda değişiklik var` : "";
    // Tarih sırası bozulduysa uyar (toplantı numaraları sırayla gider)
    const dates = [...v.querySelectorAll("#mp-up tr[data-id]")].map(tr => read(tr).date);
    const bad = dates.some((x, i) => i && x && dates[i - 1] && x <= dates[i - 1]);
    const tns = [...v.querySelectorAll("tr[data-id]")].map(tr => read(tr).term_no), dup = tns.some((x, i) => tns.indexOf(x) !== i), zero = tns.some(x => x < 1);
    const msgs = [bad && "Dikkat: tarihler sırayla gitmiyor. Toplantı numaraları sırayla verildiği için bir toplantı bir öncekinden önce olamaz.", dup && "Aynı dönem numarası iki toplantıda kullanılıyor; kaydetmeden önce düzelt.", zero && "Toplantı numarası boş ya da 0 olamaz."].filter(Boolean);
    warn.hidden = !msgs.length; warn.textContent = msgs.join(" ");
    saveBtn.disabled = !d.length || dup || zero;
  };
  v.querySelectorAll("tr[data-id] input").forEach(inp => inp.addEventListener("input", refreshState));
  // Kaydırma: bir tarih değişince sonraki yaklaşan toplantılar aynı gün sayısı kadar kayar
  v.querySelectorAll("#mp-up [name=date]").forEach(inp => inp.addEventListener("change", () => {
    if (!document.getElementById("mp-shift").checked || !inp.value) return refreshState();
    const tr = inp.closest("tr"), prev = inp.dataset.prev || byId.get(tr.dataset.id).date;
    const delta = Math.round((new Date(inp.value) - new Date(prev)) / 864e5);
    inp.dataset.prev = inp.value;
    if (delta) { let after = false; v.querySelectorAll("#mp-up tr[data-id]").forEach(o => { if (o === tr) { after = true; return; } if (!after) return; const di = o.querySelector("[name=date]"); if (!di.value) return; const n = new Date(di.value + "T12:00"); n.setDate(n.getDate() + delta); di.value = n.toISOString().slice(0, 10); di.dataset.prev = di.value; }); }
    refreshState();
  }));
  v.querySelectorAll("[name=club_no], [name=term_no]").forEach(inp => inp.addEventListener("change", () => {
    if (!document.getElementById("mp-renum").checked || !(+inp.value > 0)) return refreshState();
    const all = [...v.querySelectorAll("tr[data-id]")].sort((x, y) => byId.get(x.dataset.id).term_no - byId.get(y.dataset.id).term_no);
    let n = +inp.value, after = false;
    all.forEach(o => { if (o === inp.closest("tr")) { after = true; return; } if (after) o.querySelector(`[name=${inp.name}]`).value = ++n; });
    refreshState();
  }));
  saveBtn.onclick = async () => {
    const d = dirty(); if (!d.length) return;
    if (d.some(tr => !read(tr).date)) return fail("Tarihi boş bırakılan toplantı var.");
    saveBtn.disabled = true; saveBtn.textContent = "Kaydediliyor…";
    try {
      const moved = d.filter(tr => read(tr).term_no !== byId.get(tr.dataset.id).term_no);
      for (const tr of moved) await store.updateMeeting(tr.dataset.id, { term_no: read(tr).term_no + 1000 });
      for (const tr of d) { const x = read(tr); await store.updateMeeting(tr.dataset.id, { club_no: x.club_no, term_no: x.term_no, date: x.date, start_time: x.time || "19:30", place: x.place || null, label: x.label || null }); }
      toast(`${d.length} toplantı güncellendi. Site yeni bilgileri hemen gösterir.`); viewMeetingPlan(v);
    } catch (e) { fail(/duplicate|unique|meetings_term_no/i.test(e?.message || "") ? "Bu dönem numarası başka bir toplantıda kullanılıyor." : e); saveBtn.disabled = false; saveBtn.textContent = "Değişiklikleri kaydet"; }
  };
  document.getElementById("mp-add").onclick = async () => {
    if (dirty().length && !confirm("Kaydedilmemiş değişiklikler var. Önce kaydetmeden yeni toplantı eklensin mi? (Değişiklikler kaybolur)")) return;
    const last = rows.at(-1), base = last ? new Date(last.date + "T12:00") : new Date();
    base.setDate(base.getDate() + 14);
    try { const m = await store.addMeeting({ date: base.toISOString().slice(0, 10), start_time: last ? last._t : "19:30", place: last?._p || null }); toast(`${m.term_no}. toplantı eklendi; tarihini düzenleyebilirsin.`); viewMeetingPlan(v); }
    catch (e) { fail(e); }
  };
  refreshState();
}

async function viewAttendance(v) {
  const ro = !can(me, "yoklama", "edit");
  const [term, meetings, att, all, guests, gattRaw] = await Promise.all([store.getTerm(), store.listMeetings(), store.listAttendance(), store.listMembers(), store.listGuests(), store.listGuestAttendance()]);
  const members = all.filter(isOfficial).sort((a, b) => a.full_name.localeCompare(b.full_name, "tr"));
  if (!meetings.length) { v.innerHTML = header("Yoklama", `${esc(term.name)} dönemi`) + `<div class="card"><p class="muted" style="margin:0">Bu dönem için henüz toplantı tanımlanmamış.</p></div>`; return; }
  const held = meetings.filter(m => meetingHeld(m, [...att, ...gattRaw]));
  // Varsayılan: bugün toplantı varsa o, yoksa son yapılan toplantı
  if (!selMeeting || !meetings.find(m => m.id === selMeeting)) selMeeting = (meetings.find(m => m.date === today()) || held.at(-1) || meetings[0])?.id;
  const cur = meetings.find(m => m.id === selMeeting);
  const amap = new Map(att.map(a => [a.meeting_id + "|" + a.member_id, a]));
  // Misafir kayıtları üye kayıtlarıyla aynı biçime getirilir (member_id = misafir id'si).
  const gatt = gattRaw.map(a => ({ ...a, member_id: a.guest_id }));
  const gmap = new Map(gatt.map(a => [a.meeting_id + "|" + a.member_id, a]));
  const guestList = guests.map(g => ({ ...g, title: "Misafir" })).sort((a, b) => a.full_name.localeCompare(b.full_name, "tr"));
  const startOf = new Map([...members.map(m => [m.id, memberStartNo(m, meetings)]), ...guestList.map(g => [g.id, guestStartNo(g, meetings, gatt)])]);
  const stats = members.map(m => ({ m, s: attendanceStats(m.id, meetings, att, startOf.get(m.id)) }));
  const gstats = guestList.map(g => ({ m: g, start: startOf.get(g.id), s: startOf.get(g.id) ? attendanceStats(g.id, meetings, gatt, startOf.get(g.id)) : null }));
  const avg = stats.length ? stats.reduce((x, y) => x + y.s.oran, 0) / stats.length : 0;
  // Bu toplantıda üye olmayanlar (daha sonraki bir toplantıda üye alınanlar) listede görünmez.
  const curMembers = members.filter(m => startOf.get(m.id) <= cur.term_no);
  const curMarks = curMembers.map(m => amap.get(cur.id + "|" + m.id)?.status);
  const cnt = k => curMarks.filter(x => x === k).length;
  const guestCame = guestList.filter(g => gmap.get(cur.id + "|" + g.id)?.status === "geldi").length;
  const SEG = [["geldi", "Geldi"], ["gelmedi", "Gelmedi"], ["mazeretli", "Mazeretli"]];
  const SHORT = { geldi: "✓", gelmedi: "✕", mazeretli: "M" };
  const segRow = (p, s, kind) => `<div class="att-row">${person(p)}<div class="seg" role="group" aria-label="${esc(p.full_name)} yoklama">${SEG.map(([k, l]) => `<button type="button" data-${kind}="${p.id}" data-v="${k}" aria-pressed="${s === k}" ${ro ? "disabled" : ""}>${l}</button>`).join("")}</div></div>`;
  const statRow = (p, s, extra) => `<tr><td>${person(p)}</td><td>${extra}</td><td class="num">${s.geldi}</td><td class="num">${s.gelmedi}</td><td class="num">${s.mazeretli}</td><td class="num">${s.isaretsiz}</td>
      <td><div class="row" style="flex-wrap:nowrap"><div class="bar" style="flex:1"><i style="width:${s.oran * 100}%"></i></div><b style="min-width:44px;text-align:right">${pct(s.oran)}</b></div></td><td class="num">${pct(s.oranMazeretHaric)}</td></tr>`;
  const startTxt = no => no > 1 ? `${no}. toplantıdan` : "Dönem başından";
  // Misafirin ilk geldiği toplantı: seçilebilir (boş = ilk yoklama kaydından otomatik)
  const gStartCtl = (g, start) => ro ? `${start}. toplantı` : `<select class="g-start" data-gstart="${g.id}" aria-label="${esc(g.full_name)} ilk geldiği toplantı"><option value="">${start && !g.start_meeting_id ? `Otomatik · ${start}. toplantı` : "Otomatik (ilk kaydı)"}</option>${meetings.map(m => `<option value="${m.id}" ${g.start_meeting_id === m.id ? "selected" : ""}>${m.term_no}. toplantı · ${trDate(m.date)}</option>`).join("")}</select>`;
  const matrixRow = (p, map, kind) => { const st = startOf.get(p.id); return `<tr><td title="${esc(p.full_name)}">${esc(p.full_name)}</td>${meetings.map(m => {
    const fut = m.date > today() ? "future" : "";
    if (kind === "cp" && m.term_no < st) return `<td class="${fut}"><span class="cell pre" title="Henüz üye değildi">–</span></td>`;
    if (kind === "cg" && st && m.term_no < st) return `<td class="${fut}"><span class="cell pre" title="Henüz misafir olarak gelmemişti">–</span></td>`;
    const s = map.get(m.id + "|" + p.id)?.status;
    return `<td class="${fut}"><button class="cell ${s || ""}" data-cm="${m.id}" data-${kind}="${p.id}" ${ro ? "disabled" : ""} aria-label="${esc(p.full_name)}, ${m.term_no}. toplantı: ${s || "işaretsiz"}">${s ? SHORT[s] : "·"}</button></td>`;
  }).join("")}</tr>`; };

  v.innerHTML = header("Yoklama", `${esc(term.name)} dönemi · ${term.meeting_count} toplantı · toplantılar iki haftada bir perşembe 19.30`) + roBanner("yoklama") + `
  <div class="stats">
    <div class="stat hl"><span>Yapılan toplantı</span><b>${held.length} / ${term.meeting_count}</b></div>
    <div class="stat"><span>Kulübün toplantı sayısı</span><b>${held.at(-1)?.club_no ?? "–"}</b></div>
    <div class="stat"><span>Ortalama devam</span><b>${pct(avg)}</b></div>
    <div class="stat"><span>Aktif üye · misafir</span><b>${members.length} · ${guestList.length}</b></div>
  </div>
  <button type="button" class="btn att-open" id="att-open" aria-expanded="${attOpen}" aria-controls="att-mark">${attOpen ? "Devam durumu işlemeyi kapat" : ro ? "Toplantı yoklamasını görüntüle" : "Devam durumu işle"}</button>
  <div class="card att-mark" id="att-mark"${attOpen ? "" : " hidden"}>
    <div class="row" style="margin-bottom:14px">
      <label class="f" style="min-width:260px;flex:1">Toplantı
        <select id="msel">${meetings.map(m => `<option value="${m.id}" ${m.id === cur.id ? "selected" : ""}>${m.term_no}. toplantı · kulübün ${m.club_no}. · ${trDate(m.date)}${m.date > today() ? " · ileride" : ""}${m.label ? ` (${esc(m.label)})` : ""}</option>`).join("")}</select>
      </label>
      <fieldset ${ro ? "disabled" : ""} class="row" style="align-items:flex-end">
        <label class="f">Tarih<input type="date" id="mdate" value="${cur.date}"></label>
        <label class="f" style="min-width:160px">Tür<input type="text" id="mlabel" value="${esc(cur.label || "")}" placeholder="ör. Rotary ortak" list="mlabels"><datalist id="mlabels"><option value="Rotary ortak"><option value="Yaz ortak"><option value="BRT ziyareti"><option value="Grup ortak"></datalist></label>
        <label class="f" style="min-width:200px">Not<input type="text" id="mnote" value="${esc(cur.note)}" placeholder="Konuk, konu…"></label>
        <button class="btn ghost sm" id="msave" style="margin-bottom:4px">Kaydet</button>
      </fieldset>
    </div>
    <div class="row" style="margin-bottom:12px">
      <span class="tag ok">Geldi ${cnt("geldi")}</span><span class="tag bad">Gelmedi ${cnt("gelmedi")}</span><span class="tag warn">Mazeretli ${cnt("mazeretli")}</span><span class="tag">İşaretsiz ${curMarks.filter(x => !x).length}</span><span class="tag cran">Misafir ${guestCame}</span>
      <div class="spacer"></div>
      ${ro ? "" : `<button class="btn ghost sm" id="allin">İşaretsiz üyeleri "geldi" yap</button>`}
    </div>
    <div class="att-list">${curMembers.map(m => segRow(m, amap.get(cur.id + "|" + m.id)?.status, "m")).join("")}</div>
    <h3 style="margin:20px 0 8px">Misafirler</h3>
    ${guestList.length ? `<div class="att-list">${guestList.filter(g => !startOf.get(g.id) || startOf.get(g.id) <= cur.term_no).map(g => segRow(g, gmap.get(cur.id + "|" + g.id)?.status, "g")).join("")}</div>` : `<p class="muted" style="margin:0 0 8px">Henüz misafir eklenmedi.</p>`}
    ${ro ? "" : `<form class="row" id="f-guest" style="margin-top:12px;align-items:flex-end">
      <label class="f" style="flex:1;min-width:200px">Yeni misafir<input type="text" name="full_name" placeholder="Ad soyad" required></label>
      <label class="f" style="min-width:160px">Telefon <small>isteğe bağlı</small><input type="tel" name="phone" placeholder="05xx xxx xx xx"></label>
      <button class="btn sm" style="margin-bottom:4px">Ekle ve "geldi" işaretle</button>
    </form>`}
  </div>
  <details class="card att-matrix" open><summary style="cursor:pointer;font-weight:700">Dönemin tamamı (${term.meeting_count} toplantı tablosu)</summary>
    <div class="legend" style="margin:12px 0"><span><span class="cell geldi">✓</span>Geldi</span><span><span class="cell gelmedi">✕</span>Gelmedi</span><span><span class="cell mazeretli">M</span>Mazeretli</span><span><span class="cell">·</span>İşaretsiz</span><span><span class="cell pre">–</span>Henüz üye değil</span>${ro ? "" : "<span>Hücreye tıklayınca durum değişir.</span>"}</div>
    <div class="tbl-wrap"><table class="matrix"><thead><tr><th>Üye</th>${meetings.map(m => `<th class="${m.date > today() ? "future" : ""}" title="${trDate(m.date)}${m.label ? " · " + esc(m.label) : ""}">${m.term_no}${m.label ? `<br><small class="mlabel">(${esc(m.label)})</small>` : ""}</th>`).join("")}</tr></thead><tbody>
    ${members.map(p => matrixRow(p, amap, "cp")).join("")}
    ${guestList.length ? `<tr><th colspan="${meetings.length + 1}" style="text-align:left;padding-top:14px">Misafirler</th></tr>${guestList.map(g => matrixRow(g, gmap, "cg")).join("")}` : ""}
    </tbody></table></div>
  </details>
  <div class="card"><h2>Üyelerin devam durumu</h2>
    <p class="muted" style="margin-top:-6px">Oran, üyenin yoklamada başladığı (üye alındığı) toplantıdan bugüne kadar yapılan toplantılara göre hesaplanır. Başlangıç toplantısı Üye listesinde üyeyi düzenleyerek değiştirilir.</p>
    <div class="tbl-wrap"><table><thead><tr><th>Üye</th><th>Başlangıç</th><th class="num">Geldi</th><th class="num">Gelmedi</th><th class="num">Mazeretli</th><th class="num">İşaretsiz</th><th>Devam oranı</th><th class="num">Mazeret hariç</th></tr></thead><tbody>
    ${stats.sort((a, b) => b.s.oran - a.s.oran).map(({ m, s }) => statRow(m, s, startTxt(startOf.get(m.id)))).join("")}
    </tbody></table></div>
  </div>
  <div class="card"><h2>Misafirlerin devam durumu</h2>
    <p class="muted" style="margin-top:-6px">Oran, misafirin ilk geldiği toplantıdan itibaren hesaplanır.</p>
    ${gstats.length ? `<div class="tbl-wrap"><table><thead><tr><th>Misafir</th><th>İlk geldiği</th><th class="num">Geldi</th><th class="num">Gelmedi</th><th class="num">Mazeretli</th><th class="num">İşaretsiz</th><th>Devam oranı</th><th class="num">Mazeret hariç</th></tr></thead><tbody>
    ${gstats.filter(x => x.s).sort((a, b) => b.s.oran - a.s.oran).map(({ m, s, start }) => statRow(m, s, `${gStartCtl(m, start)}${ro ? "" : ` <button type="button" class="btn ghost sm" data-gdel="${m.id}" aria-label="${esc(m.full_name)} misafirini sil">Sil</button>`}`)).join("")}
    ${gstats.filter(x => !x.s).map(({ m }) => `<tr><td>${person(m)}</td><td>${ro ? "–" : gStartCtl(m, null)}</td><td colspan="6" class="muted">Henüz yoklama kaydı yok${ro ? "" : ` <button type="button" class="btn ghost sm" data-gdel="${m.id}">Sil</button>`}</td></tr>`).join("")}
    </tbody></table></div>` : `<p class="muted" style="margin:0">Henüz misafir yok. Yukarıdaki yoklamadan misafir ekleyebilirsin.</p>`}
  </div>`;

  document.getElementById("msel").onchange = e => { selMeeting = e.target.value; refreshKeep(v, viewAttendance); };
  // Yoklama işleme bölümü büyük düğmeyle açılır/kapanır; işaretleme sonrası yeniden çizimde açık kalır
  document.getElementById("att-open").onclick = () => { attOpen = !attOpen; refreshKeep(v, viewAttendance); };
  if (ro) return;
  const run = async (fn, keep = false) => { try { await fn(); refreshKeep(v, viewAttendance, keep); } catch (e) { fail(e); } };
  document.getElementById("msave").onclick = () => run(async () => { await store.updateMeeting(cur.id, { date: document.getElementById("mdate").value, note: document.getElementById("mnote").value, label: document.getElementById("mlabel").value.trim() || null }); toast("Toplantı bilgisi kaydedildi."); });
  v.querySelectorAll(".seg button").forEach(b => b.onclick = () => {
    const was = b.getAttribute("aria-pressed") === "true", val = was ? null : b.dataset.v;
    run(() => b.dataset.g ? store.setGuestAttendance(cur.id, b.dataset.g, val) : store.setAttendance(cur.id, b.dataset.m, val));
  });
  document.getElementById("allin").onclick = () => run(async () => { for (const m of curMembers) if (!amap.get(cur.id + "|" + m.id)) await store.setAttendance(cur.id, m.id, "geldi"); });
  document.getElementById("f-guest").onsubmit = e => {
    e.preventDefault(); const f = e.target, name = f.full_name.value.trim();
    if (!name) return;
    run(async () => { const g = await store.saveGuest({ full_name: name, phone: f.phone.value.trim() }); await store.setGuestAttendance(cur.id, g.id, "geldi"); toast(`${esc(name)} misafir olarak eklendi.`); });
  };
  v.querySelectorAll("[data-gstart]").forEach(sel => sel.onchange = () => run(() => store.setGuestStart(sel.dataset.gstart, sel.value || null)));
  v.querySelectorAll("[data-gdel]").forEach(b => b.onclick = () => {
    const g = guestList.find(x => x.id === b.dataset.gdel);
    if (g && confirm(`${g.full_name} misafir listesinden ve tüm yoklama kayıtlarından silinsin mi?`)) run(() => store.deleteGuest(g.id));
  });
  const order = [undefined, "geldi", "gelmedi", "mazeretli"];
  v.querySelectorAll("[data-cm]").forEach(b => b.onclick = () => {
    const guest = !!b.dataset.cg, id = guest ? b.dataset.cg : b.dataset.cp;
    const s = (guest ? gmap : amap).get(b.dataset.cm + "|" + id)?.status;
    const next = order[(order.indexOf(s) + 1) % order.length] || null;
    run(() => guest ? store.setGuestAttendance(b.dataset.cm, id, next) : store.setAttendance(b.dataset.cm, id, next), true);
  });
}
// Kaydırma konumunu ve açık <details>'i koruyarak yeniden çiz.
async function refreshKeep(v, fn, keepDetails = false) {
  const y = scrollY, open = keepDetails || v.querySelector("details[open]") != null;
  await fn(v);
  if (open) v.querySelectorAll("details").forEach(d => d.open = true);
  scrollTo(0, y);
}

/* ------------------------------- Aidat ------------------------------- */
async function viewDues(v) {
  const ro = !can(me, "aidat", "edit");
  const [dues, charges, all] = await Promise.all([store.listDues(), store.listCharges(), store.listMembers()]);
  const members = all.filter(m => m.status !== "pending" && (!m.honorary || charges.some(c => c.member_id === m.id))).sort((a, b) => a.full_name.localeCompare(b.full_name, "tr"));
  const mmap = Object.fromEntries(all.map(m => [m.id, m]));
  const total = charges.reduce((s, c) => s + +c.amount, 0);
  const paid = charges.filter(c => c.paid_at).reduce((s, c) => s + +c.amount, 0);
  const dmap = Object.fromEntries(dues.map(d => [d.id, d]));
  const overdue = charges.filter(c => !c.paid_at && dueOf(c, dmap[c.due_id])?.due_date < today()).reduce((s, c) => s + +c.amount, 0);
  const ym = planSub ? "2027-07" : today().slice(0, 7);
  v.innerHTML = header("Aidat", "Aidatları dönem dönem gir, ödeyenleri işaretle.") + roBanner("aidat") + `
  <div class="stats">
    <div class="stat"><span>Toplam tahakkuk</span><b>${TL(total)}</b></div>
    <div class="stat"><span>Tahsil edilen</span><b>${TL(paid)}</b></div>
    <div class="stat hl"><span>Bekleyen</span><b>${TL(charges.filter(c => !c.paid_at && isPayOpen(dueOf(c, dmap[c.due_id]))).reduce((s, c) => s + +c.amount, 0))}</b></div>
    <div class="stat"><span>Son ödeme tarihi geçen</span><b>${TL(overdue)}</b></div>
  </div>
  ${ro ? "" : `<form class="card" id="f-due"><h2>Yeni aidat gir</h2>
    <div class="grid g4">
      <label class="f">Ay<input type="month" name="period" value="${ym}" required></label>
      <label class="f">Açıklama<input type="text" name="label" placeholder="${MONTHS[+ym.slice(5) - 1]} ${ym.slice(0, 4)} aidatı"></label>
      <label class="f">Tutar (TL)<input type="number" name="amount" min="0" step="0.01" required></label>
      <label class="f">Son ödeme tarihi<input type="date" name="due_date" required></label>
    </div>
    ${planSub ? `<p class="muted" style="margin:12px 0 0;font-size:.88rem">Taslak dönemde taksit kimseye borç yazılmaz; dönem aktif olunca üyelere uygulanır.</p>` : ""}<details style="margin-top:12px"${planSub ? " hidden" : ""}><summary style="cursor:pointer;font-weight:600">Kimlere uygulanacak? <span class="muted" id="who-n">Tüm aktif üyeler</span></summary>
      <div class="grid g3" style="margin-top:10px">${members.filter(isOfficial).map(m => `<label class="check"><input type="checkbox" name="mem" value="${m.id}" checked> ${esc(m.full_name)}</label>`).join("")}</div>
    </details>
    <div class="row" style="margin-top:14px"><button class="btn" type="submit">Aidatı ekle</button></div>
  </form>`}
  <div class="card"><h2>Aidat dönemleri</h2>
    ${dues.length ? dues.slice().sort((a, b) => (b.due_date || "").localeCompare(a.due_date || "")).map(d => {
      const cs = charges.filter(c => c.due_id === d.id).sort((a, b) => (mmap[a.member_id]?.full_name || "").localeCompare(mmap[b.member_id]?.full_name || "", "tr"));
      const p = cs.filter(c => c.paid_at).length;
      return `<details class="due"><summary><b>${esc(d.label)}</b><span class="muted">${d.kind ? "tutar ve son ödeme kişiye göre" : TL(d.amount)}${d.due_date ? ` · son ödeme ${trDate(d.due_date)}` : ""}</span><div class="spacer"></div>
        ${p < cs.length && !isPayOpen(d) ? notOpenTag(d) : `<span class="tag ${p === cs.length ? "ok" : d.due_date < today() ? "bad" : "warn"}">${p}/${cs.length} ödendi</span>`}</summary>
        <div class="body">${cs.map(c0 => ({ c: c0, cd: dueOf(c0, d) })).map(({ c, cd }) => `<div class="pay-row">${person(mmap[c.member_id] || { full_name: "Silinmiş üye" })}${d.kind ? `<span class="muted fee-note">${TL(c.amount)}${c.due_date ? ` · son ödeme ${trDate(c.due_date)}` : ""}</span>` : ""}
          ${c.paid_at ? `<span class="tag ok">Ödendi · ${trDate(c.paid_at)}</span>` : !isPayOpen(cd) ? notOpenTag(cd) : `<span class="tag ${cd.due_date < today() ? "bad" : "warn"}">${cd.due_date < today() ? "Gecikti" : "Bekliyor"}</span>`}
          ${ro ? "" : c.paid_at ? `<button class="btn ghost sm" data-unpay="${c.id}">Geri al</button>` : `<input type="date" value="${today()}" data-pd="${c.id}" aria-label="Ödeme tarihi" style="width:auto;min-height:32px"><button class="btn sm" data-pay="${c.id}">Ödendi</button>`}
        </div>`).join("")}
        ${ro ? "" : `<div class="row" style="margin-top:10px"><button class="btn danger sm" data-deldue="${d.id}">Bu aidat dönemini sil</button></div>`}</div></details>`;
    }).join("") : `<p class="muted">Henüz aidat girilmedi.</p>`}
  </div>
  <div class="card"><h2>Üye bazında borç</h2><div class="tbl-wrap"><table><thead><tr><th>Üye</th><th class="num">Ödenmemiş dönem</th><th class="num">Gecikmiş</th><th class="num">Toplam borç</th></tr></thead><tbody>
    ${members.map(m => ({ m, d: debtOf(m.id, charges, dues) })).sort((a, b) => b.d.total - a.d.total).map(({ m, d }) => `<tr><td>${person(m)}</td><td class="num">${d.open.length}</td><td class="num">${d.overdue.length ? `<span class="tag bad">${d.overdue.length}</span>` : 0}</td><td class="num"><b>${TL(d.total)}</b></td></tr>`).join("")}
  </tbody></table></div></div>`;
  if (ro) return;
  const f = document.getElementById("f-due");
  f.addEventListener("change", () => { const n = f.querySelectorAll("[name=mem]:checked").length, t = f.querySelectorAll("[name=mem]").length; document.getElementById("who-n").textContent = n === t ? "Tüm aktif üyeler" : `${n} üye seçili`; });
  f.onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(f);
    const period = fd.get("period"); const ids = fd.getAll("mem");
    if (!ids.length) return toast("En az bir üye seçin.", "bad");
    const label = fd.get("label") || `${MONTHS[+period.slice(5) - 1]} ${period.slice(0, 4)} aidatı`;
    try { await store.createDue({ label, period, amount: +fd.get("amount"), due_date: fd.get("due_date"), member_ids: ids }); toast(`${esc(label)} ${ids.length} üyeye eklendi.`); refresh(); } catch (er) { fail(er); }
  };
  v.querySelectorAll("[data-pay]").forEach(b => b.onclick = async () => { const d = v.querySelector(`[data-pd="${b.dataset.pay}"]`).value || today(); try { await store.setChargePaid(b.dataset.pay, d); refreshKeepOpen(v, viewDues); } catch (e) { fail(e); } });
  v.querySelectorAll("[data-unpay]").forEach(b => b.onclick = async () => { try { await store.setChargePaid(b.dataset.unpay, null); refreshKeepOpen(v, viewDues); } catch (e) { fail(e); } });
  v.querySelectorAll("[data-deldue]").forEach(b => b.onclick = async () => { if (!confirm("Bu aidat dönemi ve tüm ödeme kayıtları silinsin mi?")) return; try { await store.deleteDue(b.dataset.deldue); toast("Aidat dönemi silindi."); refresh(); } catch (e) { fail(e); } });
}
async function refreshKeepOpen(v, fn) {
  const y = scrollY; const open = [...v.querySelectorAll("details.due")].map(d => d.open);
  await fn(v); v.querySelectorAll("details.due").forEach((d, i) => d.open = !!open[i]); scrollTo(0, y);
}

/* ---------------------------- Kulüp kasası ---------------------------- */
// Kasa kategorileri kulübün "Kasa Takibi" Excel'ine göre. Bağış yapılan fon artık kategorinin parçası ("Bağış – PolioPlus").
const DON_PREFIX = "Bağış – ";
const FUNDS = ["PolioPlus", "Yıllık Fon (Annual Fund)", "Kalıcı Fon (Endowment)", "Afet Müdahale Fonu", "Diğer"];
const KASA_FUNDS = ["PolioPlus", "Yıllık Fon (Annual Fund)"];
const CATS = {
  gelir: ["Misafir toplantı ücreti", "Rozet satışı", "Diğer gelir"], // aidat tahsilatı Aidat sayfasından kendiliğinden gelir
  gider: ["Bölge katkı payı (BKP)", "UR ödemesi", "Toplantı yeri", ...KASA_FUNDS.map(f => DON_PREFIX + f), "Diğer gider"]
};
// Etkinlik ve projeler önce adıyla açılır; gelir ve giderleri kendi sekmesinden girilir (Excel'deki Etkinlik x / Proje x sayfaları gibi).
// Özette her etkinlik/proje net sonucuyla görünür: artıdaysa Gelirler'de, eksideyse Giderler'de.
const GROUP_CAT = { etkinlik: { gelir: "Etkinlik geliri", gider: "Etkinlik gideri" }, proje: { gelir: "Proje geliri", gider: "Proje gideri" } };
const GROUP_LABEL = { etkinlik: "Etkinlik", proje: "Proje" };
const groupKindOf = c => String(c || "").startsWith("Proje") ? "proje" : String(c || "").startsWith("Etkinlik") ? "etkinlik" : null;
const isDonCat = c => c === "Bağış" || String(c || "").startsWith(DON_PREFIX);
let kasaTab = "ozet", kasaKind = "hepsi", kasaCat = "", kasaAdd = "hareket";
// Güncel dönem kasasının şu anki bakiyesi (planlama kasasının başlangıcı buradan canlı gelir)
async function liveCurrentBalance() {
  const pt = store.getViewTerm?.(); store.setViewTerm?.(null);
  try {
    const [t, txs, charges, dues] = await Promise.all([store.getTerm(), store.listTransactions(), store.listCharges(), store.listDues()]);
    const paid = new Set(dues.filter(d => d.term_id === t.id).map(d => d.id));
    const duesIn = charges.filter(c => c.paid_at && paid.has(c.due_id)).reduce((s, c) => s + +c.amount, 0);
    return +t.opening_balance + duesIn + txs.reduce((s, r) => s + (r.kind === "gelir" ? +r.amount : -r.amount), 0);
  } finally { store.setViewTerm?.(pt); }
}
async function viewTreasury(v) {
  const ro = !can(me, "kasa", "edit");
  const liveOpen = planSub ? await liveCurrentBalance() : null;
  const [term0, txs, charges, dues, meetings, members, savedGroups, guestNames] = await Promise.all([store.getTerm(), store.listTransactions(), store.listCharges(), store.listDues(), store.listMeetings(), store.listMembers(), store.listKasaGroups().catch(() => []), (store.listGuestNames ? store.listGuestNames() : Promise.resolve([])).catch(() => [])]);
  const term = planSub ? { ...term0, opening_balance: liveOpen } : term0;
  // Ödenen aidatlar "Üye aidat tahsilatı" olarak kendiliğinden gelir yazılır.
  const duesIncome = dues.filter(d => d.term_id === term.id).map(d => { const cs = charges.filter(c => c.due_id === d.id && c.paid_at); return { id: "d-" + d.id, date: cs.map(c => c.paid_at).sort().at(-1) || d.due_date, kind: "gelir", category: "Üye aidat tahsilatı", description: `${d.label} (${cs.length} üye)`, amount: cs.reduce((s, c) => s + +c.amount, 0), auto: true }; }).filter(x => x.amount > 0);
  const all = [...txs, ...duesIncome].sort((a, b) => b.date.localeCompare(a.date));
  const sum = list => list.reduce((s, r) => s + +r.amount, 0);

  // Etkinlik/proje listesi: kayıtlı olanlar + kayıtlarda adı geçip listede olmayanlar
  const groups = savedGroups.map(g => ({ ...g }));
  all.forEach(r => { const k = groupKindOf(r.category); if (r.group_name && k && !groups.some(g => g.kind === k && g.name === r.group_name)) groups.push({ id: "n-" + k + "-" + r.group_name, kind: k, name: r.group_name, derived: true }); });
  groups.forEach(g => { g.rows = all.filter(r => r.group_name === g.name && groupKindOf(r.category) === g.kind); g.gi = sum(g.rows.filter(r => r.kind === "gelir")); g.ge = sum(g.rows.filter(r => r.kind === "gider")); g.net = g.gi - g.ge; });
  const inGroup = r => r.group_name && groups.some(g => g.name === r.group_name && g.kind === groupKindOf(r.category));
  const rows = all.filter(r => !inGroup(r));

  // Özet: normal kalemler + etkinlik/proje net sonuçları
  const lines = { gelir: {}, gider: {} };
  rows.forEach(r => { const o = lines[r.kind]; o[r.category || "Diğer"] = (o[r.category || "Diğer"] || 0) + +r.amount; });
  groups.forEach(g => { if (!g.net) return; const side = g.net > 0 ? "gelir" : "gider"; lines[side][`${GROUP_LABEL[g.kind]}: ${g.name}`] = Math.abs(g.net); });
  const inc = Object.values(lines.gelir).reduce((s, x) => s + x, 0), exp = Object.values(lines.gider).reduce((s, x) => s + x, 0);
  const bal = +term.opening_balance + inc - exp;
  const groupByLabel = Object.fromEntries(groups.map(g => [`${GROUP_LABEL[g.kind]}: ${g.name}`, g.id]));
  const sideTbl = (title, kind, total) => `<div class="card" style="margin:0"><h2>${title}</h2><div class="tbl-wrap"><table class="matrix"><thead><tr><th>Kalem</th><th class="num">Tutar</th></tr></thead><tbody>
    ${Object.entries(lines[kind]).sort((a, b) => b[1] - a[1]).map(([c, a]) => `<tr class="kasa-cat" data-cat="${esc(c)}" data-kind="${kind}" ${groupByLabel[c] ? `data-g="${esc(groupByLabel[c])}"` : ""} tabindex="0" role="button"><td>${esc(c)}</td><td class="num">${TL(a)}</td></tr>`).join("") || `<tr><td colspan="2" class="muted">Henüz ${kind} yok.</td></tr>`}
    </tbody><tfoot><tr><th>Toplam</th><th class="num">${TL(total)}</th></tr></tfoot></table></div></div>`;
  const person = r => r.person ? esc(r.person) : '<span class="muted">–</span>';
  const amt = r => `<span style="color:${r.kind === "gelir" ? "var(--ok)" : "var(--bad)"};font-weight:700">${r.kind === "gelir" ? "+" : "−"}${TL(r.amount)}</span>`;
  const delBtn = r => ro ? "" : `<td>${r.auto ? '<span class="muted" style="font-size:.8rem">Aidattan</span>' : `<button class="btn danger sm" data-deltx="${r.id}">Sil</button>`}</td>`;

  const openGroup = kasaTab.startsWith("g:") ? groups.find(g => g.id === kasaTab.slice(2)) : null;
  if (kasaTab.startsWith("g:") && !openGroup) kasaTab = "ozet";
  let body = "";
  if (openGroup) {
    const g = openGroup;
    const side = (kind, title) => {
      const rs = g.rows.filter(r => r.kind === kind).sort((a, b) => a.date.localeCompare(b.date));
      return `<div class="card" style="margin:0"><h2>${title}</h2>
      <div class="tbl-wrap"><table class="matrix"><thead><tr><th>Tarih</th><th>Ne olduğu</th><th class="num">Tutar</th>${ro ? "" : "<th></th>"}</tr></thead><tbody>
      ${rs.map(r => `<tr><td>${trDate(r.date)}</td><td>${esc(r.description)}</td><td class="num">${TL(r.amount)}</td>${ro ? "" : `<td><button class="btn ghost sm" data-deltx="${r.id}" aria-label="Sil">Sil</button></td>`}</tr>`).join("") || `<tr><td colspan="${ro ? 3 : 4}" class="muted">Henüz ${kind} yok.</td></tr>`}
      </tbody><tfoot><tr><th colspan="2">Toplam</th><th class="num">${TL(sum(rs))}</th>${ro ? "" : "<th></th>"}</tr></tfoot></table></div>
      ${ro ? "" : `<form class="g-add" data-kind="${kind}" style="margin-top:12px"><div class="grid g3">
        <label class="f">${kind === "gelir" ? "Gelir tarihi" : "Gider tarihi"}<input type="date" name="date" value="${today()}" required></label>
        <label class="f">Ne olduğu<input type="text" name="description" required placeholder="${kind === "gelir" ? "ör. Bilet satışı" : "ör. Salon kirası"}"></label>
        <label class="f">Tutar (TL)<input type="number" name="amount" min="0.01" step="0.01" required></label>
      </div><div class="row" style="margin-top:10px"><button class="btn sm" type="submit">${kind === "gelir" ? "Gelir ekle" : "Gider ekle"}</button></div></form>`}</div>`;
    };
    body = `<div class="card"><div class="row" style="align-items:center;margin-bottom:12px"><h2 style="margin:0">${esc(g.name)}</h2><span class="tag">${GROUP_LABEL[g.kind]}</span><div class="spacer"></div>
      <span class="tag ${g.net >= 0 ? "ok" : "bad"}">Net ${g.net >= 0 ? "+" : "−"}${TL(Math.abs(g.net))}</span></div>
      <p class="muted" style="margin:-4px 0 14px;font-size:.88rem">Net sonuç özette ${g.net >= 0 ? "Gelirler" : "Giderler"} tarafında görünür ve kasaya bu şekilde yansır.</p>
      <div style="display:grid;gap:14px">${side("gelir", "Gelirler")}${side("gider", "Giderler")}</div>
      ${ro || g.derived ? "" : `<div class="row" style="margin-top:14px"><button class="btn danger sm" id="g-del">${GROUP_LABEL[g.kind] === "Etkinlik" ? "Etkinliği" : "Projeyi"} sil</button></div>`}</div>`;
  } else if (kasaTab === "ozet") {
    body = `<div class="grid g2" style="align-items:start;margin-bottom:10px">${sideTbl("Gelirler", "gelir", inc)}${sideTbl("Giderler", "gider", exp)}</div>
    <p class="muted" style="font-size:.86rem;margin:-4px 0 16px">Bir kaleme tıklarsan ayrıntısı açılır. Etkinlik ve projeler net sonuçlarıyla yazılır: artıdaysa gelirlerde, eksideyse giderlerde.</p>`;
  } else if (kasaTab === "hareket") {
    const cats = [...new Set(rows.map(r => r.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "tr"));
    const shown = rows.filter(r => (kasaKind === "hepsi" || r.kind === kasaKind) && (!kasaCat || r.category === kasaCat));
    body = `<div class="card"><div class="row" style="margin-bottom:12px;align-items:flex-end"><h2 style="margin:0">Kasa hareketleri</h2><div class="spacer"></div>
      <div class="seg" role="group" aria-label="Tür" style="margin-bottom:4px">${[["hepsi", "Hepsi"], ["gelir", "Gelir"], ["gider", "Gider"]].map(([k, l]) => `<button type="button" data-kk="${k}" aria-pressed="${kasaKind === k}">${l}</button>`).join("")}</div>
      <label class="f" style="min-width:200px">Kalem<select id="kasa-cat"><option value="">Tüm kalemler</option>${cats.map(c => `<option ${kasaCat === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label></div>
      <p class="muted" style="margin:-4px 0 12px;font-size:.88rem">${shown.length} hareket. Etkinlik ve proje kayıtları kendi sekmelerinde.</p>
      <div class="tbl-wrap"><table><thead><tr><th>Tarih</th><th>Açıklama</th><th>Kalem</th><th>Ödeyen / Ödemeyi yapan</th><th class="num">Tutar</th>${ro ? "" : "<th></th>"}</tr></thead><tbody>
      ${shown.map(r => `<tr><td>${trDate(r.date)}</td><td>${esc(r.description)}${r.donation_for ? `<br><small class="muted">${esc(r.donation_for)} adına</small>` : ""}</td><td><span class="tag ${r.kind === "gelir" ? "ok" : ""}">${esc(r.category)}</span></td><td>${person(r)}</td><td class="num">${amt(r)}</td>${delBtn(r)}</tr>`).join("") || `<tr><td colspan="6" class="muted">Bu filtrede hareket yok.</td></tr>`}
      </tbody></table></div></div>`;
  } else if (kasaTab === "aidat") {
    const tDues = dues.filter(d => d.term_id === term.id).sort((x, y) => (x.due_date || "").localeCompare(y.due_date || ""));
    const mById = Object.fromEntries(members.map(m => [m.id, m]));
    const mids = [...new Set(charges.filter(c => tDues.some(d => d.id === c.due_id)).map(c => c.member_id))].sort((x, y) => (mById[x]?.full_name || "").localeCompare(mById[y]?.full_name || "", "tr"));
    const manual = rows.filter(r => r.category === "Üye aidat tahsilatı" && !r.auto);
    const manualPeople = [...new Set(manual.map(r => r.person || "Belirtilmedi"))].sort((x, y) => x.localeCompare(y, "tr"));
    const cellOf = (mid, d0) => { const c = charges.find(c => c.member_id === mid && c.due_id === d0.id), d = dueOf(c, d0); if (!c) return '<span class="muted">–</span>'; if (c.paid_at) return `<span class="tag ok">Ödendi · ${trDate(c.paid_at)}</span>`; if (!isPayOpen(d)) return notOpenTag(d); return d.due_date && d.due_date < today() ? '<span class="tag bad">Gecikti</span>' : '<span class="tag warn">Bekliyor</span>'; };
    const paidOf = mid => sum(charges.filter(c => c.member_id === mid && c.paid_at && tDues.some(d => d.id === c.due_id)));
    const debtOfM = mid => sum(charges.filter(c => c.member_id === mid && !c.paid_at && tDues.some(d => d.id === c.due_id && dueOf(c, d).due_date && dueOf(c, d).due_date <= today())));
    const totPaid = mids.reduce((s, m) => s + paidOf(m), 0) + sum(manual), totDebt = mids.reduce((s, m) => s + debtOfM(m), 0);
    body = `<div class="card"><h2>Üye aidat tahsilatları</h2>
      <p class="muted" style="margin:-6px 0 12px;font-size:.88rem">Taksitler Aidat sayfasından gelir; ödendi işaretlenen her taksit kasaya "Üye aidat tahsilatı" olarak yazılır. Borç, son ödeme günü geçmiş ve ödenmemiş taksitlerin toplamıdır.</p>
      <div class="stats" style="margin-bottom:12px"><div class="stat"><span>Tahsil edilen</span><b>${TL(totPaid)}</b></div><div class="stat"><span>Vadesi gelmiş borç</span><b>${TL(totDebt)}</b></div></div>
      ${mids.length || manualPeople.length ? `<div class="tbl-wrap"><table class="matrix"><thead><tr><th>Üye</th>${tDues.map(d => `<th>${esc(d.label)}<br><small class="muted">${d.due_date ? trDate(d.due_date) : ""}</small></th>`).join("")}<th class="num">Ödenen</th><th class="num">Borç</th></tr></thead><tbody>
      ${mids.map(mid => `<tr><td><b>${esc(mById[mid]?.full_name || "Silinmiş üye")}</b></td>${tDues.map(d => `<td>${cellOf(mid, d)}</td>`).join("")}<td class="num">${TL(paidOf(mid))}</td><td class="num">${debtOfM(mid) ? `<b style="color:var(--bad)">${TL(debtOfM(mid))}</b>` : TL(0)}</td></tr>`).join("")}
      ${manualPeople.map(p => { const rs = manual.filter(r => (r.person || "Belirtilmedi") === p); return `<tr><td><b>${esc(p)}</b><br><small class="muted">Panelde hesabı yok</small></td><td colspan="${tDues.length || 1}">${rs.map(r => `<span class="tag ok" style="margin:2px 4px 2px 0">${esc(r.description || "Ödeme")} · ${trDate(r.date)}</span>`).join("")}</td><td class="num">${TL(sum(rs))}</td><td class="num muted">–</td></tr>`; }).join("")}
      </tbody><tfoot><tr><th>Toplam</th>${tDues.map(d => `<th>${charges.filter(c => c.due_id === d.id && c.paid_at).length}/${charges.filter(c => c.due_id === d.id).length} ödendi</th>`).join("")}<th class="num">${TL(totPaid)}</th><th class="num">${TL(totDebt)}</th></tr></tfoot></table></div>` : '<p class="muted" style="margin:0">Henüz aidat tanımlanmadı. Aidat sayfasından taksit ekleyebilirsin.</p>'}</div>`;
  } else if (kasaTab === "rozet") {
    const bs = rows.filter(r => r.category === "Rozet satışı").sort((x, y) => y.date.localeCompare(x.date));
    body = `<div class="card"><h2>Rozet satışları</h2>
      <div class="tbl-wrap"><table class="matrix"><thead><tr><th>Tarih</th><th>Rozet</th><th class="num">Adet</th><th class="num">Bir rozetin bedeli</th><th class="num">Toplam</th><th>Satılan kişi</th>${ro ? "" : "<th></th>"}</tr></thead><tbody>
      ${bs.map(r => `<tr><td>${trDate(r.date)}</td><td>${esc(r.badge || r.description || "–")}</td><td class="num">${r.qty ?? "–"}</td><td class="num">${r.unit_price != null ? TL(r.unit_price) : "–"}</td><td class="num"><b>${TL(r.amount)}</b></td><td>${person(r)}</td>${delBtn(r)}</tr>`).join("") || `<tr><td colspan="7" class="muted">Henüz rozet satışı yok. "Hareket ekle → Gelir → Rozet satışı" ile girebilirsin.</td></tr>`}
      </tbody><tfoot><tr><th colspan="2">Toplam</th><th class="num">${bs.reduce((s, r) => s + (+r.qty || 0), 0)}</th><th></th><th class="num">${TL(sum(bs))}</th><th colspan="${ro ? 1 : 2}"></th></tr></tfoot></table></div></div>`;
  } else {
    const ms = rows.filter(r => r.category === "Misafir toplantı ücreti");
    const nos = [...new Set(ms.map(r => r.meeting_no).filter(Boolean))].sort((a, b) => a - b);
    const ppl = [...new Set(ms.map(r => r.person || "Belirtilmedi"))].sort((a, b) => a.localeCompare(b, "tr"));
    const cell = (p, n) => sum(ms.filter(r => (r.person || "Belirtilmedi") === p && +r.meeting_no === n));
    const noMeet = p => sum(ms.filter(r => (r.person || "Belirtilmedi") === p && !r.meeting_no));
    const label = n => { const m = meetings.find(x => +x.club_no === n); return `${n}${m?.term_no ? "/" + m.term_no : ""}`; };
    body = `<div class="card"><h2>Misafir toplantı tahsilatları</h2>
      <p class="muted" style="margin:-6px 0 12px;font-size:.88rem">"Misafir toplantı ücreti" kalemiyle girilen ödemeler misafir ve toplantı bazında.</p>
      ${ppl.length ? `<div class="tbl-wrap"><table class="matrix"><thead><tr><th>Misafir</th>${nos.map(n => `<th class="num">${label(n)}</th>`).join("")}${ms.some(r => !r.meeting_no) ? '<th class="num">Toplantısız</th>' : ""}<th class="num">Toplam</th></tr></thead><tbody>
      ${ppl.map(p => `<tr><td>${esc(p)}</td>${nos.map(n => `<td class="num">${cell(p, n) ? TL(cell(p, n)) : '<span class="muted">–</span>'}</td>`).join("")}${ms.some(r => !r.meeting_no) ? `<td class="num">${noMeet(p) ? TL(noMeet(p)) : "–"}</td>` : ""}<td class="num"><b>${TL(sum(ms.filter(r => (r.person || "Belirtilmedi") === p)))}</b></td></tr>`).join("")}
      </tbody><tfoot><tr><th>Toplam</th>${nos.map(n => `<th class="num">${TL(sum(ms.filter(r => +r.meeting_no === n)))}</th>`).join("")}${ms.some(r => !r.meeting_no) ? `<th class="num">${TL(sum(ms.filter(r => !r.meeting_no)))}</th>` : ""}<th class="num">${TL(sum(ms))}</th></tr></tfoot></table></div>` : '<p class="muted" style="margin:0">Henüz misafir toplantı ücreti girilmedi.</p>'}</div>`;
  }

  const people = [...new Set([...members.map(m => m.full_name), ...rows.map(r => r.person).filter(Boolean)])].sort((a, b) => a.localeCompare(b, "tr"));
  const meetOpts = meetings.filter(m => m.date <= new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10)).slice().sort((a, b) => b.date.localeCompare(a.date)).map(m => `<option value="${m.club_no}">${m.club_no}${m.term_no ? "/" + m.term_no : ""} · ${trDate(m.date)}</option>`).join("");
  const tabBtn = (k, l, extra = "") => `<button type="button" role="tab" data-kt="${esc(k)}" aria-pressed="${kasaTab === k}" aria-selected="${kasaTab === k}">${extra}${l}</button>`;

  v.innerHTML = header("Kulüp kasası", `${esc(term.name)} dönemi kasa takibi`) + roBanner("kasa") + `
  <div class="stats">
    <div class="stat"><span>${planSub ? "Güncel dönemden devreden" : "Kasa başlangıcı"}</span><b>${TL(term.opening_balance)}</b></div>
    <div class="stat"><span>Toplam gelir</span><b>${TL(inc)}</b></div>
    <div class="stat"><span>Toplam gider</span><b>${TL(exp)}</b></div>
    <div class="stat hl"><span>Güncel kasa</span><b>${TL(bal)}</b></div>
  </div>
  ${ro ? "" : `<div class="card">
    <div class="seg" role="group" aria-label="Ne eklenecek" style="margin-bottom:14px">${[["hareket", "Hareket ekle"], ["etkinlik", "Etkinlik ekle"], ["proje", "Proje ekle"]].map(([k, l]) => `<button type="button" data-ka="${k}" aria-pressed="${kasaAdd === k}">${l}</button>`).join("")}</div>
    ${kasaAdd === "hareket" ? `<form id="f-tx">
    <div class="seg" role="group" aria-label="Tür" style="margin-bottom:12px"><button type="button" data-k="gider" aria-pressed="true">Gider</button><button type="button" data-k="gelir" aria-pressed="false">Gelir</button></div>
    <input type="hidden" name="kind" value="gider">
    <div class="grid g3">
      <label class="f">Tarih<input type="date" name="date" value="${today()}" required></label>
      <label class="f">Kalem<select name="category" id="cat">${CATS.gider.map(c => `<option>${c}</option>`).join("")}</select></label>
      <label class="f" id="amt-f">Tutar (TL)<input type="number" name="amount" min="0.01" step="0.01" required></label>
      <label class="f" id="badge-f" hidden>Hangi rozet<input type="text" name="badge" list="kasa-badges" autocomplete="off" placeholder="ör. Rotaract rozeti"></label>
      <label class="f" id="qty-f" hidden>Rozet sayısı<input type="number" name="qty" min="1" step="1" value="1"></label>
      <label class="f" id="unit-f" hidden>Bir rozetin bedeli (TL)<input type="number" name="unit_price" min="0.01" step="0.01"></label>
      <label class="f" id="desc-f">Açıklama<input type="text" name="description" required placeholder="Ne için?"></label>
      <label class="f" id="person-f"><span id="person-l">Ödemeyi yapan</span><input type="text" name="person" list="kasa-people" autocomplete="off" placeholder="Ad soyad"></label>
      <label class="f" id="guest-f" hidden>Misafir<select name="guest"><option value="">Misafir seç…</option>${[...new Set(guestNames || [])].sort((x, y) => x.localeCompare(y, "tr")).map(n => `<option>${esc(n)}</option>`).join("")}</select></label>
      <label class="f" id="meet-f" hidden>Toplantı<select name="meeting_no"><option value="">Seç…</option>${meetOpts}</select></label>
      <label class="f" id="don-f" hidden>Kim adına<input type="text" name="donation_for" placeholder="ör. Kulüp adına / Ad Soyad"></label>
    </div>
    <datalist id="kasa-people">${people.map(p => `<option value="${esc(p)}">`).join("")}</datalist>
    <datalist id="kasa-badges">${[...new Set(rows.map(r => r.badge).filter(Boolean))].map(b => `<option value="${esc(b)}">`).join("")}</datalist>
    <p class="muted" id="badge-total" hidden style="margin:10px 0 0"></p>
    <div class="row" style="margin-top:14px"><button class="btn" type="submit">Ekle</button></div>
    <p class="muted" style="font-size:.84rem;margin:12px 0 0">Ödenen aidatlar kasaya "Üye aidat tahsilatı" olarak kendiliğinden eklenir. "Bağış – …" kalemleri Bağışlar listesine de düşer.</p>
    </form>` : `<form id="f-grp" class="row" style="align-items:flex-end">
      <label class="f" style="flex:1;min-width:220px">${kasaAdd === "etkinlik" ? "Etkinlik adı" : "Proje adı"}<input type="text" name="name" required autocomplete="off" placeholder="${kasaAdd === "etkinlik" ? "ör. Döneme Merhaba Partisi" : "ör. 10 Kasım Kitap Projesi"}"></label>
      <button class="btn" type="submit" style="margin-bottom:4px">${kasaAdd === "etkinlik" ? "Etkinlik ekle" : "Proje ekle"}</button>
    </form>
    <p class="muted" style="font-size:.84rem;margin:12px 0 0">Eklenince adı aşağıdaki sekmelerin yanında görünür; tıklayınca gelir ve giderlerini ayrı ayrı girersin.</p>`}
  </div>`}
  <div class="seg kasa-tabs" role="tablist" aria-label="Kasa görünümü" style="margin:4px 0 14px;flex-wrap:wrap">${tabBtn("ozet", "Özet")}${tabBtn("hareket", "Hareketler")}${tabBtn("misafir", "Misafir tahsilatları")}${tabBtn("aidat", "Aidatlar")}${tabBtn("rozet", "Rozet satışları")}${["etkinlik", "proje"].map(k => { const gs = groups.filter(g => g.kind === k); const on = openGroup?.kind === k; return `<select class="kasa-pick${on ? " on" : ""}" data-kp="${k}" aria-label="${k === "etkinlik" ? "Etkinlik seç" : "Proje seç"}"><option value="">${k === "etkinlik" ? "Etkinlik" : "Proje"} ▾</option>${gs.map(g => `<option value="${esc(g.id)}" ${openGroup?.id === g.id ? "selected" : ""}>${esc(g.name)}</option>`).join("") || `<option disabled>Henüz ${k} yok</option>`}</select>`; }).join("")}</div>
  ${body}
  ${planSub ? `<div class="card"><p style="margin:0"><b>Kasa başlangıcı: ${TL(term.opening_balance)}</b> <span class="muted">· güncel dönem kasasının şu anki bakiyesi, canlı. Güncel kasaya kayıt girildikçe burası da değişir.</span></p></div>` : ""}
  <form id="f-open" class="card row" style="align-items:flex-end"${planSub ? " hidden" : ""}><fieldset ${ro ? "disabled" : ""} class="row" style="align-items:flex-end;flex:1;border:0;padding:0;margin:0">
    <label class="f" style="flex:1">Kasa başlangıcı (TL) <small>Dönemin ilk günündeki kasa</small><input type="number" step="0.01" name="opening_balance" value="${term.opening_balance}"></label>
    ${ro ? "" : '<button class="btn ghost sm" style="margin-bottom:4px">Güncelle</button>'}</fieldset></form>`;

  const rerender = () => viewTreasury(v);
  v.querySelectorAll("[data-kt]").forEach(b => b.onclick = () => { kasaTab = b.dataset.kt; rerender(); });
  v.querySelectorAll("select[data-kp]").forEach(s => s.onchange = () => { kasaTab = s.value ? "g:" + s.value : "ozet"; rerender(); });
  v.querySelectorAll("[data-kk]").forEach(b => b.onclick = () => { kasaKind = b.dataset.kk; rerender(); });
  const kc = document.getElementById("kasa-cat"); if (kc) kc.onchange = e => { kasaCat = e.target.value; rerender(); };
  v.querySelectorAll("tr.kasa-cat").forEach(tr => { const go = () => { if (tr.dataset.g) kasaTab = "g:" + tr.dataset.g; else { kasaTab = "hareket"; kasaKind = tr.dataset.kind; kasaCat = tr.dataset.cat; } rerender(); }; tr.onclick = go; tr.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }; });
  if (ro) return;
  v.querySelectorAll("[data-ka]").forEach(b => b.onclick = () => { kasaAdd = b.dataset.ka; rerender(); });
  const fg = document.getElementById("f-grp");
  if (fg) fg.onsubmit = async e => {
    e.preventDefault(); const name = fg.name.value.trim(); if (!name) return;
    try { const g = await store.addKasaGroup(kasaAdd, name); toast(`${GROUP_LABEL[kasaAdd]} eklendi.`); kasaTab = "g:" + g.id; rerender(); } catch (er) { fail(er); }
  };
  const f = document.getElementById("f-tx");
  if (f) {
    // Toplantı yalnızca misafir toplantı ücretinde, "Kim adına" yalnızca bağış giderinde açılır.
    const sync = () => {
      const gelir = f.kind.value === "gelir", c = f.category.value;
      const badge = c === "Rozet satışı";
      document.getElementById("person-l").textContent = c === "Misafir toplantı ücreti" ? "Misafir" : badge ? "Satılan kişi" : gelir ? "Ödeyen" : "Ödemeyi yapan";
      document.getElementById("meet-f").hidden = c !== "Misafir toplantı ücreti";
      ["badge-f", "qty-f", "unit-f", "badge-total"].forEach(id => document.getElementById(id).hidden = !badge);
      // Misafir toplantı ücreti: açıklama yok, kişi yalnızca misafir listesinden seçilir
      const misafir = c === "Misafir toplantı ücreti";
      document.getElementById("person-f").hidden = misafir; document.getElementById("guest-f").hidden = !misafir; f.guest.required = misafir;
      document.getElementById("amt-f").hidden = badge; document.getElementById("desc-f").hidden = badge || misafir;
      f.amount.required = !badge; f.description.required = !badge && !misafir; f.badge.required = badge; f.qty.required = badge; f.unit_price.required = badge;
      calc();
      document.getElementById("don-f").hidden = !(!gelir && isDonCat(c));
    };
    f.querySelectorAll("[data-k]").forEach(b => b.onclick = () => {
      f.querySelectorAll("[data-k]").forEach(x => x.setAttribute("aria-pressed", x === b));
      f.kind.value = b.dataset.k; document.getElementById("cat").innerHTML = CATS[b.dataset.k].map(c => `<option>${c}</option>`).join(""); sync();
    });
    // Rozet satışında toplam = rozet sayısı × bir rozetin bedeli
    function calc() { const t = (+f.qty.value || 0) * (+f.unit_price.value || 0); document.getElementById("badge-total").textContent = `Gelire yazılacak tutar: ${f.qty.value || 0} × ${TL(+f.unit_price.value || 0)} = ${TL(t)}`; }
    f.qty.addEventListener("input", calc); f.unit_price.addEventListener("input", calc);
    document.getElementById("cat").addEventListener("change", sync);
    f.onsubmit = async e => {
      e.preventDefault(); const d = Object.fromEntries(new FormData(f)); d.amount = +d.amount;
      if (d.category === "Rozet satışı") { d.qty = +d.qty; d.unit_price = +d.unit_price; d.badge = (d.badge || "").trim(); d.amount = Math.round(d.qty * d.unit_price * 100) / 100; d.description = `${d.badge} × ${d.qty}`; if (!(d.amount > 0)) return toast("Rozet sayısı ve bedeli gerekli.", "bad"); }
      else { d.badge = null; d.qty = null; d.unit_price = null; }
      if (d.category === "Misafir toplantı ücreti") { d.person = d.guest; d.description = "Misafir toplantı ücreti"; }
      delete d.guest;
      for (const k of ["person", "donation_for", "description"]) d[k] = (d[k] || "").trim() || null;
      d.group_name = null;
      d.meeting_no = d.category === "Misafir toplantı ücreti" && d.meeting_no ? +d.meeting_no : null;
      const isDon = d.kind === "gider" && isDonCat(d.category);
      if (isDon) d.donation_fund = d.category.startsWith(DON_PREFIX) ? d.category.slice(DON_PREFIX.length) : null; else { d.donation_fund = null; d.donation_for = null; }
      try { await store.addTransaction(d); toast(isDon ? "Kasa hareketi eklendi; bağış Bağışlar listesine aktarıldı." : "Kasa hareketi eklendi."); rerender(); } catch (er) { fail(er); }
    };
  }
  if (openGroup) {
    v.querySelectorAll("form.g-add").forEach(gf => gf.onsubmit = async e => {
      e.preventDefault(); const d = Object.fromEntries(new FormData(gf)); const kind = gf.dataset.kind;
      const row = { kind, category: GROUP_CAT[openGroup.kind][kind], group_name: openGroup.name, date: d.date, description: d.description.trim(), amount: +d.amount, person: null, meeting_no: null, donation_fund: null, donation_for: null };
      try { await store.addTransaction(row); toast(kind === "gelir" ? "Gelir eklendi." : "Gider eklendi."); rerender(); } catch (er) { fail(er); }
    });
    const gd = document.getElementById("g-del");
    if (gd) gd.onclick = async () => {
      if (!confirm(`"${openGroup.name}" ve ${openGroup.rows.length} gelir/gider kaydı silinsin mi?`)) return;
      try { await store.deleteKasaGroup(openGroup.id); toast("Silindi."); kasaTab = "ozet"; rerender(); } catch (er) { fail(er); }
    };
  }
  document.getElementById("f-open").onsubmit = async e => { e.preventDefault(); try { await store.updateTerm({ opening_balance: +e.target.opening_balance.value }); toast("Kasa başlangıcı güncellendi."); rerender(); } catch (er) { fail(er); } };
  v.querySelectorAll("[data-deltx]").forEach(b => b.onclick = async () => { if (!confirm("Bu kayıt silinsin mi?")) return; try { await store.deleteTransaction(b.dataset.deltx); toast("Silindi."); rerender(); } catch (e) { fail(e); } });
}

/* ------------------------------ Projeler ------------------------------ */
const KIND = { hizmet: "Hizmet projesi", etkinlik: "Etkinlik", ocakbasi: "Ocakbaşı", diger: "Diğer" };
const PSTAT = { planlandi: ["Planlandı", "warn"], devam: ["Devam ediyor", "cran"], tamamlandi: ["Tamamlandı", "ok"], iptal: ["İptal", "bad"] };
let projMode = "liste", calMonth = today().slice(0, 7);
/* ------------------------- Kulüp projeleri (herkes) ------------------------- */
// Hizmet projeleri panelinden girilen projeler; tüm üyeler salt okunur görür.
const PROJ_KIND = { hizmet: "Hizmet projesi", etkinlik: "Etkinlik", ocakbasi: "Ocakbaşı", diger: "Diğer" };
const PROJ_STATUS = { planlandi: ["Planlandı", ""], devam: ["Devam ediyor", "warn"], tamamlandi: ["Tamamlandı", "ok"], iptal: ["İptal edildi", "bad"] };
async function viewClubProjects(v) {
  const list = (await store.listCalendarProjects().catch(() => [])).filter(p => p.title);
  const t = today();
  const up = list.filter(p => p.status !== "iptal" && p.status !== "tamamlandi" && (!p.date || p.date >= t)).sort((a, b) => String(a.date || "9999").localeCompare(String(b.date || "9999")));
  const past = list.filter(p => !up.includes(p)).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  const card = p => {
    const st = PROJ_STATUS[p.status] || [esc(p.status || ""), ""];
    const meta = [p.date ? trDate(p.date) + (p.time ? " · " + esc(p.time) : "") : "Tarih belirlenmedi", p.location ? esc(p.location) : ""].filter(Boolean).join(" · ");
    return `<article class="card kp-card"><div class="kp-top"><span class="tag cran">${esc(PROJ_KIND[p.kind] || "Proje")}</span><span class="tag ${st[1]}">${st[0]}</span></div>
      <h3>${esc(p.title)}</h3><p class="muted kp-meta">${meta}</p>
      ${p.description ? `<p class="kp-desc" style="white-space:pre-line">${esc(p.description)}</p>` : ""}
      ${p.owner ? `<p class="muted kp-owner">Sorumlu: ${esc(p.owner)}</p>` : ""}</article>`;
  };
  v.innerHTML = header("Kulüp projeleri", "Hizmet Projeleri Komitesinin girdiği projeler ve etkinlikler") +
    (list.length ? `<h2 class="kp-h">Yaklaşan ve devam eden <span class="tag">${up.length}</span></h2>
      ${up.length ? `<div class="kp-list">${up.map(card).join("")}</div>` : '<p class="muted">Şu an planlanan proje yok.</p>'}
      ${past.length ? `<h2 class="kp-h">Geçmiş projeler <span class="tag">${past.length}</span></h2><div class="kp-list">${past.map(card).join("")}</div>` : ""}`
      : '<div class="card empty"><p>Henüz proje girilmedi. Projeler Hizmet Projeleri Komitesi tarafından eklenince burada görünür.</p></div>');
}

/* ------------------------- Planlama: projeler ve notlar ------------------------- */
// 2027-28 için planlanan projeler (yalnızca planlama modunda; asbaşkan ekler/düzenler)
async function viewPlannedProjects(v) {
  const list = (await store.listProjects().catch(() => [])).sort((a, b) => String(a.date || "9999").localeCompare(String(b.date || "9999")));
  const card = p => {
    const st = PROJ_STATUS[p.status] || [esc(p.status || ""), ""];
    const meta = [p.date ? trDate(p.date) + (p.time ? " · " + esc(p.time) : "") : "Tarih belirlenmedi", p.location ? esc(p.location) : ""].filter(Boolean).join(" · ");
    return `<article class="card kp-card"><div class="kp-top"><span class="tag cran">${esc(PROJ_KIND[p.kind] || "Proje")}</span><span class="tag ${st[1]}">${st[0]}</span></div>
      <h3>${esc(p.title)}</h3><p class="muted kp-meta">${meta}</p>
      ${p.description ? `<p class="kp-desc" style="white-space:pre-line">${esc(p.description)}</p>` : ""}
      ${p.owner ? `<p class="muted kp-owner">Sorumlu: ${esc(p.owner)}</p>` : ""}
      <div class="row kp-acts"><button type="button" class="btn ghost sm" data-pe="${p.id}">Düzenle</button><button type="button" class="btn ghost sm danger-t" data-pd="${p.id}">Sil</button></div></article>`;
  };
  v.innerHTML = header("Planlanan projeler", "2027-2028 dönemi için planlanan projeler ve etkinlikler. Takvimde de görünür.", `<button class="btn" id="pp-add">Proje ekle</button>`) +
    (list.length ? `<div class="kp-list">${list.map(card).join("")}</div>` : '<div class="card empty"><p>Henüz planlanan proje yok. "Proje ekle" ile başla.</p></div>') +
    `<dialog id="pp-dlg"></dialog>`;
  const dlg = document.getElementById("pp-dlg");
  const open = p => {
    p ||= { kind: "hizmet", status: "planlandi" };
    dlg.innerHTML = `<form method="dialog"><h2>${p.id ? "Projeyi düzenle" : "Yeni planlanan proje"}</h2>
      <div class="grid g2">
        <label class="f">Proje adı<input type="text" name="title" required value="${esc(p.title || "")}"></label>
        <label class="f">Tür<select name="kind">${Object.entries(PROJ_KIND).map(([k, l]) => `<option value="${k}" ${p.kind === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="f">Tarih <small>Boş bırakılabilir</small><input type="date" name="date" min="2027-07-01" max="2028-06-30" value="${esc(p.date || "")}"></label>
        <label class="f">Saat<input type="text" name="time" placeholder="ör. 14.00" value="${esc(p.time || "")}"></label>
        <label class="f">Yer<input type="text" name="location" value="${esc(p.location || "")}"></label>
        <label class="f">Sorumlu<input type="text" name="owner" value="${esc(p.owner || "")}"></label>
        <label class="f">Durum<select name="status">${Object.entries(PROJ_STATUS).map(([k, [l]]) => `<option value="${k}" ${p.status === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      </div>
      <label class="f" style="margin-top:12px">Açıklama<textarea name="description" rows="4">${esc(p.description || "")}</textarea></label>
      <div class="row" style="margin-top:14px"><button class="btn" value="ok">Kaydet</button><button class="btn ghost" value="cancel" formnovalidate>Vazgeç</button></div></form>`;
    dlg.showModal();
    const f = dlg.querySelector("form");
    f.onsubmit = async e => {
      if (e.submitter?.value !== "ok") return;
      e.preventDefault();
      const fd = new FormData(f), s = k => String(fd.get(k) || "").trim();
      const row = { title: s("title"), kind: s("kind"), date: s("date") || null, time: s("time") || null, location: s("location") || null, owner: s("owner") || null, status: s("status"), description: s("description") || null };
      if (!row.title) return;
      if (p.plan_meta) row.plan_meta = metaForDate(p, row.date);
      try { await store.saveProject(p.id ? { id: p.id, ...row } : row); dlg.close(); toast(p.id ? "Proje güncellendi." : "Proje eklendi."); viewPlannedProjects(v); } catch (er) { fail(er); }
    };
  };
  document.getElementById("pp-add").onclick = () => open(null);
  v.querySelectorAll("[data-pe]").forEach(b => b.onclick = () => open(list.find(p => p.id === b.dataset.pe)));
  v.querySelectorAll("[data-pd]").forEach(b => b.onclick = async () => {
    const p = list.find(x => x.id === b.dataset.pd);
    if (!confirm(`"${p.title}" planlanan projelerden silinsin mi?`)) return;
    try { await store.deleteProject(p.id); toast("Proje silindi."); viewPlannedProjects(v); } catch (er) { fail(er); }
  });
}

// Asbaşkanın planlama notları (otomatik kaydedilir; yalnızca planlayıcı görür)
async function viewPlanNotes(v) {
  const notes = await store.getPlanNotes();
  v.innerHTML = header("Notlar", "2027-2028 dönemi için kendi notların. Yalnızca sen (ve site sahibi) görürsün; yazdıkça kaydedilir.", '<span class="muted bp-save" id="pn-save" role="status" aria-live="polite"></span>') +
    `<div class="card"><label class="sr" for="pn">Planlama notları</label><textarea id="pn" class="pn-area" rows="18" placeholder="ör. Bütçe öncelikleri, aday komite başkanları, dönem hedefleri, yapılacaklar…">${esc(notes || "")}</textarea></div>`;
  const ta = document.getElementById("pn"), st = document.getElementById("pn-save");
  let t = null;
  ta.oninput = () => {
    st.textContent = "Kaydediliyor…"; clearTimeout(t);
    t = setTimeout(async () => { try { await store.savePlanNotes(ta.value); st.textContent = "Kaydedildi"; } catch (e) { st.textContent = ""; fail(e); } }, 600);
  };
}

async function viewProjects(v) {
  const ro = !can(me, "projeler", "edit");
  const [projects, meetings] = await Promise.all([store.listProjects(), store.listMeetings()]);
  projects.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  // Saat, yer ve durum alanları kaldırıldı: tarihi geçmiş proje "yapıldı" sayılır.
  const up = projects.filter(p => p.date >= today() && p.status !== "iptal");
  const doneP = projects.filter(p => p.date && p.date < today() && p.status !== "iptal");
  v.innerHTML = header("Hizmet projeleri", "Projeleri planla; liste ve takvim birlikte güncellenir.", ro ? "" : `<button class="btn" id="newp">Yeni proje</button>`) + roBanner("projeler") + `
  <div class="stats">
    <div class="stat hl"><span>Yaklaşan</span><b>${up.length}</b></div>
    <div class="stat"><span>Toplam</span><b>${projects.length}</b></div>
    <div class="stat"><span>Yapılan</span><b>${doneP.length}</b></div>
    <div class="stat"><span>Sitede görünen</span><b>${projects.filter(p => p.public).length}</b></div>
  </div>
  <div class="row" style="margin-bottom:14px"><div class="seg" role="group" aria-label="Görünüm"><button data-mode="liste" aria-pressed="${projMode === "liste"}">Liste</button><button data-mode="takvim" aria-pressed="${projMode === "takvim"}">Takvim</button></div></div>
  <div id="pbody"></div><dialog id="dlg"></dialog>`;
  const body = document.getElementById("pbody");
  if (projMode === "liste") {
    body.innerHTML = `<div class="card">${projects.length ? projects.map(p => {
      const d = p.date ? new Date(p.date + "T12:00:00") : null;
      return `<div class="proj"><div class="date">${d ? `<b>${d.getDate()}</b><span>${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}</span>` : "<span>Tarih yok</span>"}</div>
        <div><h3>${esc(p.title)}</h3><div class="row"><span class="tag">${KIND[p.kind] || ""}</span>${p.public ? '<span class="tag cran">Sitede</span>' : ""}<span class="muted" style="font-size:.86rem">${[p.committee, p.owner].filter(Boolean).map(esc).join(" · ")}</span></div>
        ${p.description ? `<p style="white-space:pre-line">${esc(p.description)}</p>` : ""}${p.plan ? `<p class="muted" style="white-space:pre-line"><b style="color:var(--ink)">Nasıl yapılacak:</b> ${esc(p.plan)}</p>` : ""}</div>
        <div class="acts row">${ro ? "" : `<button class="btn ghost sm" data-ep="${p.id}">Düzenle</button>`}</div></div>`;
    }).join("") : '<p class="muted">Henüz proje yok. "Yeni proje" ile ilkini planla.</p>'}</div>`;
  } else {
    const [y, m] = calMonth.split("-").map(Number);
    const first = new Date(y, m - 1, 1), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
    const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
    const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    body.innerHTML = `<div class="row" style="margin-bottom:10px"><button class="btn ghost sm" id="prev" aria-label="Önceki ay">‹</button><h2 style="margin:0;font-size:1.15rem;min-width:150px;text-align:center">${MONTHS[m - 1]} ${y}</h2><button class="btn ghost sm" id="next" aria-label="Sonraki ay">›</button><button class="btn ghost sm" id="tdy">Bugün</button><div class="spacer"></div><span class="legend"><span><span class="tag cran">Proje</span></span><span><span class="tag" style="background:#EEF3FB;color:var(--royal)">Toplantı</span></span></span></div>
    <div class="cal">${["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"].map(d => `<div class="dow">${d}</div>`).join("")}
    ${cells.map(d => { const k = iso(d); return `<div class="day ${d.getMonth() !== m - 1 ? "out" : ""} ${k === today() ? "today" : ""}"><span class="n">${d.getDate()}</span>
      ${meetings.filter(x => x.date === k).map(x => `<span class="ev meet">${x.term_no}. toplantı 19.30</span>`).join("")}
      ${projects.filter(p => p.date === k).map(p => `<button class="ev ${p.date < today() ? "done" : ""}" data-ep="${p.id}" title="${esc(p.title)}">${esc(p.title)}</button>`).join("")}</div>`; }).join("")}</div>`;
    const shift = n => { const d = new Date(y, m - 1 + n, 1); calMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; viewProjects(v); };
    document.getElementById("prev").onclick = () => shift(-1);
    document.getElementById("next").onclick = () => shift(1);
    document.getElementById("tdy").onclick = () => { calMonth = today().slice(0, 7); viewProjects(v); };
  }
  v.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { projMode = b.dataset.mode; viewProjects(v); });
  v.querySelectorAll("[data-ep]").forEach(b => b.onclick = () => ro ? null : editProject(projects.find(p => p.id === b.dataset.ep), v));
  const np = document.getElementById("newp"); if (np) np.onclick = () => editProject(null, v);
}
function editProject(p, v, after = viewProjects) {
  p ||= { title: "", kind: "hizmet", date: "", time: "", location: "", description: "", plan: "", owner: me.full_name, status: "planlandi", public: false };
  const dlg = document.getElementById("dlg");
  dlg.innerHTML = `<form method="dialog">
    <h2>${p.id ? "Projeyi düzenle" : "Yeni proje"}</h2>
    <label class="f">Proje adı<input type="text" name="title" value="${esc(p.title)}" required></label>
    <div class="grid g3">
      <label class="f">Tür<select name="kind">${Object.entries(KIND).map(([k, l]) => `<option value="${k}" ${p.kind === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="f">Tarih<input type="date" name="date" value="${esc(p.date)}" required></label>
      <label class="f">Sorumlu<input type="text" name="owner" value="${esc(p.owner)}"></label>
      <label class="f">Komite<select name="committee"><option value="">Seç…</option>${COMMITTEES.map(c => `<option ${p.committee === c ? "selected" : ""}>${c}</option>`).join("")}</select></label>
    </div>
    <label class="f">Kısa açıklama<textarea name="description" rows="2">${esc(p.description)}</textarea></label>
    <label class="f">Nasıl yapılacak? <small>Adımlar, ihtiyaçlar, görev dağılımı</small><textarea name="plan" rows="4">${esc(p.plan)}</textarea></label>
    <label class="check"><input type="checkbox" name="public" ${p.public ? "checked" : ""}> Kulüp sitesindeki takvimde göster</label>
    <div class="row"><button class="btn" value="save">Kaydet</button><button class="btn ghost" value="cancel" formnovalidate>Vazgeç</button><div class="spacer"></div>${p.id ? `<button class="btn danger" value="delete" formnovalidate>Sil</button>` : ""}</div>
  </form>`;
  if (!dlg.open) dlg.showModal();
  dlg.querySelector("form").onsubmit = async e => {
    const act = e.submitter?.value;
    try {
      if (act === "delete") { if (!confirm("Proje silinsin mi?")) { e.preventDefault(); return; } await store.deleteProject(p.id); toast("Proje silindi."); }
      else if (act === "save") {
        const fd = new FormData(e.target); const d = Object.fromEntries(fd); d.public = fd.has("public");
        if (p.plan_meta) d.plan_meta = metaForDate(p, d.date);
        await store.saveProject(p.id ? { ...d, id: p.id } : d); toast(p.id ? "Proje güncellendi." : "Proje listeye ve takvime eklendi.");
        if (d.date) calMonth = d.date.slice(0, 7);
      } else return;
      after(v);
    } catch (er) { fail(er); }
  };
}

/* ----------------------------- Instagram ----------------------------- */
/* ------------------------- Site düzenleme (HİTK) ------------------------- */
let siteSid = null, siteTab = "metin", siteLang = "index.html";
// Doğrudan düzenleyici: anasayfanın GitHub'daki güncel hâli okunur, düzenlenebilir metinler bölüm bölüm listelenir.
// Her metin kaynakta ">eski</etiket>" biçiminde aranır; bulunamayanlar (kodla üretilen kartlar vb.) listelenmez.
const SITE_TAGS = { h1: "Başlık", h2: "Başlık", h3: "Ara başlık", h4: "Ara başlık", p: "Paragraf", li: "Liste öğesi", summary: "Soru", small: "Küçük yazı", span: "Kısa yazı", a: "Bağlantı / buton", time: "Tarih", b: "Kalın yazı", label: "Form etiketi", figcaption: "Görsel açıklaması", blockquote: "Alıntı", dt: "Terim", dd: "Açıklama" };
const escHtml = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
async function siteBlocks(file) {
  const src = await fetch(`https://raw.githubusercontent.com/cankilicaslan/anittepe-rotaract/main/${file}?t=${Date.now()}`, { cache: "no-store" }).then(r => { if (!r.ok) throw new Error("Anasayfa okunamadı."); return r.text(); });
  const doc = new DOMParser().parseFromString(src, "text/html");
  const sel = Object.keys(SITE_TAGS).join(",");
  const cands = [...doc.body.querySelectorAll(sel)].filter(el => !el.closest("script,style,svg,noscript,template,select,button,.marquee-track[aria-hidden]") && el.textContent.trim().length > 1);
  const set = new Set(cands);
  const blocks = [];
  for (const el of cands) {
    if ([...el.querySelectorAll(sel)].some(c => set.has(c))) continue; // içinde başka düzenlenebilir öğe varsa onlar ayrı listelenir
    const tag = el.tagName.toLowerCase(), inner = el.innerHTML, key = `>${inner}</${tag}>`;
    const n = src.split(key).length - 1;
    if (!n) continue;
    const sec = el.closest("section,header,nav,main");
    const title = el.closest("footer") ? "Alt bilgi" : sec?.querySelector("h2")?.textContent.trim() || (sec?.tagName === "HEADER" || sec?.tagName === "NAV" ? "Üst menü" : "Giriş");
    if (blocks.some(b => b.key === key)) continue;
    blocks.push({ id: blocks.length, tag, key, inner, n, section: title, plain: el.children.length === 0, value: el.children.length === 0 ? el.textContent : inner });
  }
  return { src, blocks };
}
async function siteDirect(box, rerender) {
  let data;
  try { data = await siteBlocks(siteLang); } catch (e) { box.innerHTML = `<p class="muted" style="margin:0">${esc(e.message)} Sayfayı yenileyip tekrar dene.</p>`; return; }
  const { blocks } = data, changed = new Map();
  const sections = [...new Set(blocks.map(b => b.section))];
  box.innerHTML = `<div class="row se-tools">
      <label class="f" style="flex:0 0 auto">Sayfa<select id="se-lang"><option value="index.html" ${siteLang === "index.html" ? "selected" : ""}>Türkçe anasayfa</option><option value="en/index.html" ${siteLang === "en/index.html" ? "selected" : ""}>İngilizce anasayfa</option></select></label>
      <label class="f" style="flex:1 1 220px">Ara<input type="search" id="se-q" placeholder="Değiştirmek istediğin metinden bir parça yaz"></label>
    </div>
    <p class="muted" style="font-size:.86rem;margin:4px 0 12px">Geleneksel projeler, takvim ve sıradaki toplantı kartları kod içinde tutulduğu için burada listelenmez; onlar için "Yapay zekâ ile" sekmesini kullan.</p>
    <div id="se-secs">${sections.map((s, i) => `<details class="se-sec" ${i === 0 ? "open" : ""}><summary><b>${esc(s)}</b> <span class="muted">${blocks.filter(b => b.section === s).length} metin</span></summary>
      ${blocks.filter(b => b.section === s).map(b => `<label class="f se-item" data-b="${b.id}"><span>${SITE_TAGS[b.tag] || b.tag}${b.plain ? "" : " · HTML içerir"}${b.n > 1 ? ` · ${b.n} yerde geçiyor, hepsi değişir` : ""}</span><textarea rows="${Math.min(8, Math.max(1, Math.ceil(b.value.length / 70)))}" data-b="${b.id}">${esc(b.value)}</textarea></label>`).join("")}</details>`).join("")}</div>
    <div class="se-bar" id="se-bar" hidden><span id="se-count"></span><button type="button" class="btn ghost sm" id="se-reset">Değişiklikleri at</button><button type="button" class="btn sm" id="se-review">Gözden geçir ve yayınla</button></div>
    <div id="se-review-box"></div>`;
  const bar = box.querySelector("#se-bar");
  const upd = () => { bar.hidden = !changed.size; box.querySelector("#se-count").textContent = `${changed.size} metin değişti`; };
  box.querySelectorAll("textarea[data-b]").forEach(t => t.addEventListener("input", () => {
    const b = blocks[+t.dataset.b];
    if (t.value === b.value) changed.delete(b.id); else changed.set(b.id, t.value);
    t.closest(".se-item").classList.toggle("on", changed.has(b.id)); upd();
  }));
  box.querySelector("#se-lang").onchange = e => { siteLang = e.target.value; rerender(); };
  box.querySelector("#se-q").addEventListener("input", e => {
    const q = e.target.value.trim().toLocaleLowerCase("tr");
    box.querySelectorAll(".se-sec").forEach(d => { let any = false;
      d.querySelectorAll(".se-item").forEach(it => { const hit = !q || it.querySelector("textarea").value.toLocaleLowerCase("tr").includes(q); it.hidden = !hit; any ||= hit; });
      d.hidden = !any; if (q && any) d.open = true; });
  });
  box.querySelector("#se-reset").onclick = () => rerender();
  box.querySelector("#se-review").onclick = () => {
    const edits = [...changed].map(([id, val]) => { const b = blocks[id], inner = b.plain ? escHtml(val) : val;
      return { file: siteLang, old_str: b.key, new_str: `>${inner}</${b.tag}>`, ...(b.n > 1 ? { all: true } : {}) }; });
    const rb = box.querySelector("#se-review-box");
    rb.innerHTML = `<div class="se-review"><h3 style="margin:0 0 6px">Yayınlanacak değişiklikler</h3>${siteDiff(edits.map(e => ({ ...e, old_str: e.old_str.slice(1, e.old_str.lastIndexOf("</")), new_str: e.new_str.slice(1, e.new_str.lastIndexOf("</")) })))}
      <label class="f" style="margin-top:10px">Not (isteğe bağlı)<input type="text" id="se-note" maxlength="300" placeholder="ör. Toplantı saati güncellendi"></label>
      <div class="row" style="margin-top:10px"><button type="button" class="btn" id="se-pub">Yayınla</button><button type="button" class="btn ghost" id="se-cancel">Düzenlemeye dön</button></div></div>`;
    rb.scrollIntoView({ block: "start", behavior: "smooth" });
    rb.querySelector("#se-cancel").onclick = () => { rb.innerHTML = ""; };
    rb.querySelector("#se-pub").onclick = async e => {
      const btn = e.currentTarget; btn.disabled = true; btn.textContent = "Yayınlanıyor…";
      try { await store.siteEdit({ action: "direct", edits, note: rb.querySelector("#se-note").value }); toast("Yayınlandı. Sitede 1–2 dakika içinde görünür.", "ok"); rerender(); }
      catch (err) { toast(esc(err.message), "bad"); btn.disabled = false; btn.textContent = "Yayınla"; }
    };
  };
}
const SITE_STATUS = { onerildi: ["Onay bekliyor", "warn"], yayinlandi: ["Yayınlandı", "ok"], reddedildi: ["Vazgeçildi", ""], hata: ["Uygulanamadı", "bad"], yanit: ["Yanıt", ""] };
const dt = s => s ? new Date(s).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "";
const plain = h => { const d = document.createElement("div"); d.innerHTML = h; return (d.textContent || "").replace(/\s+/g, " ").trim(); };
const nl2br = s => s.split("\n").join("<br>");
function siteDiff(edits) {
  return edits.map(e => { const o = plain(e.old_str), n = plain(e.new_str), textOnly = o !== n;
    return `<div class="sdiff"><small class="muted">${e.file === "en/index.html" ? "İngilizce sayfa" : "Türkçe sayfa"}</small>
      ${textOnly ? `<div class="d-old" aria-label="Eski">${esc(o) || "<i>(boş)</i>"}</div><div class="d-new" aria-label="Yeni">${esc(n) || "<i>(silinecek)</i>"}</div>` : `<p class="muted" style="margin:4px 0">Görünen metin aynı; bağlantı ya da görsel gibi kod kısmı değişiyor.</p>`}
      <details><summary>HTML farkı</summary><pre class="d-old">${esc(e.old_str)}</pre><pre class="d-new">${esc(e.new_str)}</pre></details></div>`; }).join("");
}
/* ---------------- HİTK: anasayfa haberleri ---------------- */
// Haber kartları formla düzenlenir; "Yayınla" TR ve EN anasayfanın haber bölümünü baştan yazar (en yeni haber en başta, geniş kart).
async function newsImage(file) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Görsel açılamadı.")); i.src = URL.createObjectURL(file); });
  const k = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
  return c.toDataURL("image/jpeg", 0.84);
}
let newsDraft = null;
/* ---------------- Canlı quiz (sunucu ekranı) ---------------- */
let quizTimer = 0, quizChan = null;
const QZ_CATS = [["aa", "Anıttepe Rotaract"], ["rotary", "Rotary"], ["rotaract", "Rotaract"]];
const QZ_LV = [[1, "Kolay"], [2, "Orta"], [3, "Zor"]];
const QZ_SHAPES = ['<svg viewBox="0 0 30 30" aria-hidden="true"><path d="M15 3 28 27H2z" fill="#fff"/></svg>', '<svg viewBox="0 0 30 30" aria-hidden="true"><path d="M15 2 28 15 15 28 2 15z" fill="#fff"/></svg>', '<svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="13" fill="#fff"/></svg>', '<svg viewBox="0 0 30 30" aria-hidden="true"><rect x="3" y="3" width="24" height="24" rx="3" fill="#fff"/></svg>'];
const quizStop = () => { clearInterval(quizTimer); quizTimer = 0; if (quizChan) { quizChan.close(); quizChan = null; } };
async function viewQuiz(v) {
  quizStop();
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem("quiz-oyun") || "null"); } catch { return null; } })();
  if (saved?.id) return quizStage(v, saved.id);
  let pool = {};
  try { pool = await store.quizPool(); } catch (e) { v.innerHTML = header("Canlı quiz") + `<div class="card"><p class="err" style="margin:0">${esc(e.message)}</p></div>`; return; }
  const pref = (() => { try { return JSON.parse(localStorage.getItem("quiz-ayar") || "null"); } catch { return null; } })() || { cats: ["aa", "rotary", "rotaract"], levels: [1, 2], count: 10, seconds: 20 };
  const total = Object.values(pool).reduce((x, y) => x + y, 0);
  v.innerHTML = header("Canlı quiz", "Rotary bilgi yarışması: oyunu oluştur, ekrana yansıt; herkes QR kodu okutup adını yazarak telefonundan yanıtlasın.") + `
    <form class="card qz-setup" id="qz-f">
      <fieldset><legend>Kategoriler</legend><div class="qz-chips">${QZ_CATS.map(([k, l]) => `<label class="qz-chip"><input type="checkbox" name="cat" value="${k}" ${pref.cats.includes(k) ? "checked" : ""}><span>${l}</span></label>`).join("")}</div></fieldset>
      <fieldset><legend>Zorluk</legend><div class="qz-chips">${QZ_LV.map(([k, l]) => `<label class="qz-chip"><input type="checkbox" name="lv" value="${k}" ${pref.levels.includes(k) ? "checked" : ""}><span>${l}</span></label>`).join("")}</div></fieldset>
      <div class="grid g2">
        <label class="f">Soru sayısı<select name="count">${[5, 8, 10, 12, 15, 20, 25, 30].map(n => `<option ${n === pref.count ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        <label class="f">Cevaplama süresi<select name="seconds">${[10, 15, 20, 30, 45, 60].map(n => `<option value="${n}" ${n === pref.seconds ? "selected" : ""}>${n} saniye</option>`).join("")}</select></label>
      </div>
      <p class="muted qz-avail" id="qz-av" role="status"></p>
      <button class="btn" id="qz-go">Oyunu oluştur</button>
      <p class="muted" style="margin:0">Havuzda toplam ${total} soru var. Her oyunda seçtiğin kategori ve zorluklardan rastgele sorular gelir.</p>
    </form>`;
  const f = document.getElementById("qz-f"), av = document.getElementById("qz-av"), go = document.getElementById("qz-go");
  const read = () => ({ cats: [...f.querySelectorAll("[name=cat]:checked")].map(x => x.value), levels: [...f.querySelectorAll("[name=lv]:checked")].map(x => +x.value), count: +f.count.value, seconds: +f.seconds.value });
  const upd = () => { const o = read(); const n = o.cats.reduce((s, c) => s + o.levels.reduce((t, l) => t + (pool[c + ":" + l] || 0), 0), 0); av.textContent = !o.cats.length ? "En az bir kategori seç." : !o.levels.length ? "En az bir zorluk seç." : `Bu seçimle ${n} soru var${n < o.count ? `; oyunda ${n} soru sorulacak` : ""}.`; go.disabled = !o.cats.length || !o.levels.length || n < 3; };
  f.onchange = upd; upd();
  f.onsubmit = async e => {
    e.preventDefault(); const o = read(); go.disabled = true; go.textContent = "Oluşturuluyor…";
    try { localStorage.setItem("quiz-ayar", JSON.stringify(o)); } catch {}
    try { const g = await store.quizCreate(o); try { sessionStorage.setItem("quiz-oyun", JSON.stringify({ id: g.id })); } catch {} quizStage(v, g.id); }
    catch (er) { fail(er); go.disabled = false; go.textContent = "Oyunu oluştur"; }
  };
}
async function quizStage(v, id) {
  let s;
  try { s = await store.quizHost(id); } catch (e) { try { sessionStorage.removeItem("quiz-oyun"); } catch {} fail(e); return viewQuiz(v); }
  const joinUrl = `${location.origin}/quiz/?k=${s.code}`;
  let qrSvg = "";
  try { const qrcode = (await import("https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm")).default; const qr = qrcode(0, "M"); qr.addData(joinUrl); qr.make(); qrSvg = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true }); } catch { qrSvg = ""; }
  v.innerHTML = header("Canlı quiz", `Oyun kodu ${s.code}`, `<button class="btn ghost sm" id="qz-fs">Tam ekran</button><button class="btn danger sm" id="qz-end">Oyunu kapat</button>`) + `<div class="qz-stage" id="qz-st"></div>`;
  const st = document.getElementById("qz-st");
  quizChan = store.quizChannel(s.code);
  let busy = false, autoRevealed = -1, lastKey = "", deadline = 0;
  document.getElementById("qz-fs").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : st.requestFullscreen?.())?.catch?.(() => {});
  document.getElementById("qz-end").onclick = async () => {
    if (s.status !== "done" && !confirm("Oyun kapatılsın mı? Oyuncular sonuç ekranına geçer.")) return;
    try { if (s.status !== "done") { await store.quizAction("end", id); quizChan?.ping(); } } catch {}
    quizStop(); try { sessionStorage.removeItem("quiz-oyun"); } catch {} viewQuiz(v);
  };
  const act = async (name, nick) => { if (busy) return; busy = true; try { s = await store.quizAction(name, id, nick); quizChan?.ping(); draw(true); } catch (e) { fail(e); } busy = false; };
  const L = ["A", "B", "C", "D"];
  const board = n => `<ol class="qz-board">${s.players.slice(0, n).map((p, i) => `<li><span>${i + 1}. ${esc(p.nick)}</span><b>${p.score}</b></li>`).join("")}</ol>`;
  function draw(force) {
    const key = `${s.status}|${s.q_index}`;
    if (s.status === "question" && s.remaining != null) deadline = performance.now() + s.remaining * 1000;
    // Lobi ve soru sırasında yalnızca sayaçlar güncellenir; ekran baştan çizilmez
    if (!force && key === lastKey) {
      const pc = st.querySelector("#qz-pc"), pl = st.querySelector("#qz-pl"), an = st.querySelector("#qz-an");
      if (pc) pc.textContent = s.players.length;
      if (pl) pl.innerHTML = s.players.map(p => `<button type="button" class="qz-nick" data-nick="${esc(p.nick)}" title="Oyundan çıkar">${esc(p.nick)}</button>`).join("") || '<span class="muted">Henüz kimse katılmadı.</span>';
      if (an) an.textContent = `${s.answered} / ${s.players.length} cevapladı`;
      bindNicks(); return;
    }
    lastKey = key;
    const q = s.question;
    if (s.status === "lobby") {
      st.className = "qz-stage lobby";
      st.innerHTML = `<div class="qz-join"><div class="qz-qr">${qrSvg || ""}</div><div class="qz-jtext"><p class="qz-kick">Telefonunla QR kodu okut</p><p class="qz-url">${esc(joinUrl.replace(/^https?:\/\//, ""))}</p><p class="qz-code">${s.code.slice(0, 3)} ${s.code.slice(3)}</p><p class="qz-sub">${s.total} soru · soru başına ${s.seconds} saniye</p></div></div>
        <div class="qz-lobby"><h2><span id="qz-pc">${s.players.length}</span> kişi katıldı</h2><div class="qz-nicks" id="qz-pl"></div><button class="btn qz-big" id="qz-start">Başlat</button></div>`;
      st.querySelector("#qz-start").onclick = () => { if (!s.players.length && !confirm("Henüz kimse katılmadı. Yine de başlatılsın mı?")) return; act("next"); };
      draw(false);
    } else if (s.status === "question") {
      st.className = "qz-stage play";
      st.innerHTML = `<div class="qz-top"><span>Soru ${s.q_index + 1} / ${s.total}</span><span class="qz-timer" id="qz-t"></span><span id="qz-an"></span></div>
        <h2 class="qz-q">${esc(q.q)}</h2>
        <div class="qz-opts">${q.options.map((o, i) => `<div class="qz-opt" data-i="${i}">${QZ_SHAPES[i]}<span>${esc(o)}</span></div>`).join("")}</div>
        <div class="qz-act"><button class="btn ghost" id="qz-rev">Cevabı göster</button></div>`;
      st.querySelector("#qz-rev").onclick = () => act("reveal");
      draw(false);
    } else if (s.status === "reveal") {
      st.className = "qz-stage play";
      const max = Math.max(1, ...s.counts);
      st.innerHTML = `<div class="qz-top"><span>Soru ${s.q_index + 1} / ${s.total}</span><span>${s.answered} / ${s.players.length} cevapladı</span></div>
        <h2 class="qz-q">${esc(q.q)}</h2>
        <div class="qz-opts reveal">${q.options.map((o, i) => `<div class="qz-opt ${i === q.answer ? "right" : "dim"}" data-i="${i}">${QZ_SHAPES[i]}<span>${esc(o)}</span><em class="qz-bar"><i style="width:${Math.round(s.counts[i] / max * 100)}%"></i><b>${s.counts[i]}</b></em></div>`).join("")}</div>
        <div class="qz-mid"><div><h3>Sıralama</h3>${board(5)}</div></div>
        <div class="qz-act"><button class="btn qz-big" id="qz-next">${s.q_index + 1 >= s.total ? "Sonuçları göster" : "Sonraki soru"}</button></div>`;
      st.querySelector("#qz-next").onclick = () => act("next");
    } else {
      st.className = "qz-stage done";
      const [a1, a2, a3] = s.players;
      st.innerHTML = `<h2 class="qz-q">Kazananlar</h2><div class="qz-podium">${[[a2, 2], [a1, 1], [a3, 3]].map(([p, n]) => p ? `<div class="qz-p p${n}"><b>${esc(p.nick)}</b><span>${p.score} puan</span><i>${n}</i></div>` : "").join("")}</div>${board(10)}
        <div class="qz-act"><button class="btn qz-big" id="qz-new">Yeni oyun</button></div>`;
      st.querySelector("#qz-new").onclick = () => { quizStop(); try { sessionStorage.removeItem("quiz-oyun"); } catch {} viewQuiz(v); };
    }
  }
  function bindNicks() {
    st.querySelectorAll(".qz-nick").forEach(b => b.onclick = () => { if (confirm(`“${b.dataset.nick}” oyundan çıkarılsın mı?`)) act("kick", b.dataset.nick); });
  }
  function tick() {
    const t = st.querySelector("#qz-t");
    if (t && s.status === "question") t.textContent = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
  }
  draw(true);
  const raf = () => { if (!document.body.contains(st)) return; tick(); requestAnimationFrame(raf); }; raf();
  quizTimer = setInterval(async () => {
    if (!document.body.contains(st)) return quizStop();
    if (busy || s.status === "done" || (s.status === "reveal")) return;
    try { s = await store.quizHost(id); } catch { return; }
    // Süre bittiğinde ya da herkes cevapladığında cevap kendiliğinden açılır
    if (s.status === "question" && autoRevealed !== s.q_index && (s.remaining <= 0 || (s.players.length && s.answered >= s.players.length))) { autoRevealed = s.q_index; return act("reveal"); }
    draw(false);
  }, 1000);
}

async function viewNews(v) {
  if (!newsDraft) {
    v.innerHTML = header("Anasayfa haberleri") + `<div class="card"><p class="muted" style="margin:0">Haberler yükleniyor…</p></div>`;
    try { newsDraft = (await store.listNews()).map(n => ({ ...n })); }
    catch (e) { v.innerHTML = header("Anasayfa haberleri") + `<div class="card"><p class="err" style="margin:0">${esc(e.message)}</p></div>`; return; }
  }
  const ro = !hasRole(me, "pr") || !!preview;
  const items = newsDraft;
  const src = n => n.preview || (n.img ? "../" + n.img : "");
  const card = (n, i) => `<article class="card nw-card" data-i="${i}">
    <div class="nw-media">
      <div class="nw-art" style="background:${esc(n.bg || "linear-gradient(135deg,#A30C4D,#D41367)")}">${src(n) ? `<img src="${esc(src(n))}" alt="" style="object-position:50% ${n.pos ?? 50}%">` : '<span class="muted">Görsel yok</span>'}</div>
      <label class="btn ghost sm nw-pick">Görsel ${src(n) ? "değiştir" : "seç"}<input type="file" accept="image/*" class="sr" data-k="image"></label>
      ${src(n) ? `<label class="f nw-pos">Görselin dikey konumu<input type="range" min="0" max="100" value="${n.pos ?? 50}" data-k="pos"></label>` : ""}
    </div>
    <div class="nw-fields">
      <div class="grid g2">
        <label class="f">Tarih<input type="date" value="${esc(n.date)}" data-k="date" required></label>
        <label class="f">Bağlantı <small>Instagram gönderisi vb. (isteğe bağlı)</small><input type="url" value="${esc(n.link)}" data-k="link" placeholder="https://www.instagram.com/p/…"></label>
      </div>
      <label class="f">Başlık<input type="text" maxlength="140" value="${esc(n.title_tr)}" data-k="title_tr" required></label>
      <label class="f">Kısa metin<textarea rows="2" maxlength="400" data-k="text_tr">${esc(n.text_tr)}</textarea></label>
      <details class="nw-en"${n.title_en ? "" : " open"}><summary>İngilizce sayfa${n.title_en ? "" : " (boş bırakılırsa Türkçe metin kullanılır)"}</summary>
        <label class="f">Title<input type="text" maxlength="140" value="${esc(n.title_en)}" data-k="title_en"></label>
        <label class="f">Short text<textarea rows="2" maxlength="400" data-k="text_en">${esc(n.text_en)}</textarea></label>
      </details>
      <div class="row nw-acts">${i === 0 ? '<span class="tag cran">Anasayfada büyük kart</span>' : ""}<span class="spacer"></span><button type="button" class="btn ghost sm" data-del="${i}">Haberi kaldır</button></div>
    </div>
  </article>`;
  v.innerHTML = header("Anasayfa haberleri", "Anasayfadaki Haberler bölümünü buradan güncelle. Yayınla dediğinde Türkçe ve İngilizce sayfa birlikte güncellenir; en yeni haber en başta ve büyük görünür.",
    ro ? "" : `<div class="row"><button class="btn ghost" id="nw-add">Yeni haber ekle</button><button class="btn" id="nw-pub">Yayınla</button></div>`) +
    `<p class="muted nw-note">${items.length} haber · değişiklikler "Yayınla"ya basana kadar sitede görünmez. <a href="../#haberler" target="_blank" rel="noopener">Anasayfada gör</a></p>
    ${items.map(card).join("") || '<div class="card"><p class="muted" style="margin:0">Haber yok. "Yeni haber ekle" ile başla.</p></div>'}`;
  if (ro) { lockView(v); return; }
  const at = el => items[+el.closest("[data-i]").dataset.i];
  v.querySelectorAll("[data-k]").forEach(el => {
    const k = el.dataset.k;
    if (k === "image") el.onchange = async () => {
      const f = el.files[0]; if (!f) return;
      try { const url = await newsImage(f); Object.assign(at(el), { preview: url, image_data: url.split(",")[1], image_ext: "jpg", pos: 50 }); viewNews(v); } catch (e) { fail(e); }
    };
    else if (k === "pos") el.oninput = () => { at(el).pos = +el.value; el.closest(".nw-card").querySelector(".nw-art img").style.objectPosition = `50% ${el.value}%`; };
    else el.oninput = () => { at(el)[k] = el.value; };
  });
  v.querySelectorAll("[data-del]").forEach(b => b.onclick = () => { const n = items[+b.dataset.del]; if (!confirm(`"${n.title_tr || "Bu haber"}" kaldırılsın mı? (Yayınla'ya basınca siteden de kalkar)`)) return; items.splice(+b.dataset.del, 1); viewNews(v); });
  document.getElementById("nw-add").onclick = () => { items.unshift({ date: today(), title_tr: "", text_tr: "", title_en: "", text_en: "", link: "", img: "", pos: 50, bg: "" }); viewNews(v); v.querySelector('[data-k="title_tr"]')?.focus(); };
  document.getElementById("nw-pub").onclick = async e => {
    const bad = items.findIndex(n => !n.date || !n.title_tr.trim() || !n.text_tr.trim());
    if (bad >= 0) { toast(`${bad + 1}. haberde tarih, başlık ve kısa metin gerekli.`, "bad"); v.querySelectorAll(".nw-card")[bad]?.scrollIntoView({ block: "center" }); return; }
    if (!confirm(`${items.length} haber anasayfada yayınlansın mı?`)) return;
    const b = e.target; b.disabled = true; b.textContent = "Yayınlanıyor…";
    try { await store.publishNews(items.map(({ preview, ...n }) => n)); newsDraft = null; toast("Haberler yayınlandı. Sitede 1–2 dakika içinde görünür.", "ok"); viewNews(v); }
    catch (er) { fail(er); b.disabled = false; b.textContent = "Yayınla"; }
  };
}

async function viewSite(v) {
  const rerender = () => viewSite(v), uid = () => crypto.randomUUID();
  const rows = await store.listSiteEdits();
  if (!siteSid) siteSid = rows.find(r => r.user_id === me.id)?.session_id || uid();
  const thread = rows.filter(r => r.session_id === siteSid).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const act = r => r.status === "onerildi" ? `<div class="row" style="margin-top:10px"><button class="btn sm" data-se="publish" data-id="${r.id}">Yayınla</button><button class="btn ghost sm" data-se="reject" data-id="${r.id}">Vazgeç</button></div>`
    : r.status === "yayinlandi" ? `<div class="row" style="margin-top:10px;align-items:center"><span class="muted" style="font-size:.86rem">Yayınlandı · ${dt(r.published_at)}. Sitede 1–2 dakika içinde görünür.</span><a class="btn ghost sm" href="https://anitteperotaract.org/" target="_blank" rel="noopener">Siteyi aç</a><button class="btn ghost sm" data-se="revert" data-id="${r.id}">Geri al</button></div>` : "";
  const bubble = r => `<div class="chat-me"><div class="bub"><p>${nl2br(esc(r.prompt))}</p><small>${esc(r.user_name || "")} · ${dt(r.created_at)}</small></div></div>
    <div class="chat-ai"><div class="bub"><p>${nl2br(esc(r.reply || ""))}</p>
      ${r.status !== "yanit" ? `<span class="tag ${SITE_STATUS[r.status]?.[1] || ""}">${SITE_STATUS[r.status]?.[0] || esc(r.status)}</span>` : ""}
      ${r.error ? `<p class="muted" style="font-size:.86rem;margin:6px 0 0">${esc(r.error)}</p>` : ""}
      ${r.edits?.length ? siteDiff(r.edits) : ""}${act(r)}</div></div>`;
  const tabs = `<div class="seg" role="tablist" aria-label="Düzenleme yöntemi" style="margin:4px 0 14px">${[["metin", "Metinleri düzenle"], ["ai", "Yapay zekâ ile"]].map(([k, l]) => `<button type="button" role="tab" aria-pressed="${siteTab === k}" aria-selected="${siteTab === k}" data-st="${k}">${l}</button>`).join("")}</div>`;
  v.innerHTML = header("Site düzenleme", siteTab === "metin" ? "Anasayfadaki metinleri buradan düzelt; değişiklikleri gözden geçirip tek tıkla yayınla." : "Anasayfada neyin değişmesini istediğini yaz. Yapay zekâ değişikliği hazırlar; sen önce farkı görür, sonra yayınlarsın.", siteTab === "ai" ? `<button class="btn ghost" id="se-new">Yeni sohbet</button>` : "") + tabs + (siteTab === "metin" ? `<div class="card" id="se-direct"><p class="muted" style="margin:0">Anasayfa yükleniyor…</p></div>` : `
  <div class="card chat">
    <div class="chat-log" id="se-log">${thread.map(bubble).join("") || `<p class="muted" style="margin:0">Örnek: "Toplantı saatini 20.00 yap" ya da "Haberlere 26 Kasım'daki kan bağışı etkinliğini ekle; başlık: …, metin: …".</p>`}</div>
    <form id="se-f" class="chat-form">
      <label class="f">İsteğin<textarea name="prompt" rows="3" maxlength="4000" required placeholder="Anasayfada neyi, nasıl değiştirelim?"></textarea></label>
      <div class="row"><button class="btn" type="submit">Gönder</button><span class="muted" id="se-wait" hidden style="font-size:.88rem">Değişiklik hazırlanıyor, bu 30–60 saniye sürebilir…</span></div>
    </form>
  </div>`) + `
  <div class="card"><h2>Kayıtlar</h2><p class="muted" style="margin:-6px 0 12px;font-size:.88rem">Tüm istekler, yapay zekâ yanıtları ve yayınlanan değişiklikler burada saklanır. Bir satıra tıklayınca o sohbet açılır.</p>
    <div class="tbl-wrap"><table><thead><tr><th>Tarih</th><th>Kişi</th><th>İstek</th><th>Durum</th><th class="num">Değişiklik</th><th>Commit</th></tr></thead><tbody>
    ${rows.map(r => `<tr data-sid="${esc(r.session_id)}" style="cursor:pointer"><td>${dt(r.created_at)}</td><td>${esc(r.user_name || "–")}</td><td>${esc(r.prompt.length > 90 ? r.prompt.slice(0, 90) + "…" : r.prompt)}</td><td><span class="tag ${SITE_STATUS[r.status]?.[1] || ""}">${SITE_STATUS[r.status]?.[0] || esc(r.status)}</span></td><td class="num">${r.edits?.length || 0}</td><td>${(r.commit_urls || []).map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener">${i + 1}</a>`).join(" ") || "–"}</td></tr>`).join("") || '<tr><td colspan="6" class="muted">Henüz kayıt yok.</td></tr>'}
    </tbody></table></div></div>`;
  v.querySelectorAll("[data-st]").forEach(b => b.onclick = () => { siteTab = b.dataset.st; rerender(); });
  v.querySelectorAll("tr[data-sid]").forEach(tr => tr.onclick = () => { siteSid = tr.dataset.sid; siteTab = "ai"; rerender(); window.scrollTo(0, 0); });
  if (siteTab === "metin") return siteDirect(document.getElementById("se-direct"), rerender);
  const log = document.getElementById("se-log"); log.scrollTop = log.scrollHeight;
  document.getElementById("se-new").onclick = () => { siteSid = uid(); rerender(); };
  v.querySelectorAll("[data-se]").forEach(b => b.onclick = async () => {
    const a = b.dataset.se;
    if (a === "publish" && !confirm("Bu değişiklik canlı siteye yayınlanacak. Devam edilsin mi?")) return;
    v.querySelectorAll("[data-se]").forEach(x => x.disabled = true); b.textContent = a === "publish" ? "Yayınlanıyor…" : "İşleniyor…";
    try { await store.siteEdit({ action: a, id: b.dataset.id }); toast(a === "publish" ? "Yayınlandı. Sitede 1–2 dakika içinde görünür." : a === "revert" ? "Geri alma önerisi hazır; kontrol edip yayınla." : "Öneriden vazgeçildi.", "ok"); }
    catch (e) { toast(esc(e.message), "bad"); }
    rerender();
  });
  const f = document.getElementById("se-f");
  f.prompt.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) f.requestSubmit(); });
  f.onsubmit = async e => {
    e.preventDefault(); const prompt = f.prompt.value.trim(); if (!prompt) return;
    const btn = f.querySelector("button"); btn.disabled = true; btn.textContent = "Gönderiliyor…"; document.getElementById("se-wait").hidden = false;
    try { await store.siteEdit({ action: "propose", prompt, session_id: siteSid }); rerender(); }
    catch (err) { toast(esc(err.message), "bad"); btn.disabled = false; btn.textContent = "Gönder"; document.getElementById("se-wait").hidden = true; }
  };
}

async function viewInstagram(v) {
  v.innerHTML = header("Instagram paylaşımı", "Fotoğrafı sürükle, türü seç, bilgileri gir; görsel ve açıklama hazırlansın.") + roBanner("instagram") +
    (store.mode === "demo" ? `<div class="banner info">Demo modunda Instagram'a doğrudan paylaşım ve yapay zekâ kapalı. Görseli indirip açıklamayı kopyalayabilirsin. Gerçek paylaşım için kurulum rehberine bak.</div>` : "") + `<div id="composer"></div>`;
  const { mountComposer } = await import("./composer.js?v=202612171622");
  composerInst = mountComposer(document.getElementById("composer"), { store, me, toast: (m, k) => toast(esc(m), k === "error" ? "bad" : ""), readOnly: !can(me, "instagram", "edit") });
}

/* --------------------------- Başkan Mektubu --------------------------- */
// #mektup: sayılar listesi; #mektup/<id>: mektubun düzenleyicisi.
async function viewLetter(v) {
  const id = route[0] || null;
  v.innerHTML = (id ? "" : header("Başkan Mektubu", "İki ayda bir yayımlanan mektubu hazırla, PDF olarak indir ve sitede yayımla.")) + roBanner("mektup") + `<div id="letter"></div>`;
  const { mountLetterEditor } = await import("./letter-editor.js?v=202612171622");
  const host = document.getElementById("letter");
  if (!host || !v.isConnected) return;
  letterInst = mountLetterEditor(host, { store, me, toast: (m, k) => toast(esc(m), k === "error" ? "bad" : ""), readOnly: !can(me, "mektup", "edit"), letterId: id });
}

/* ------------------------------- Takvim ------------------------------- */
const DAYS_TR = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
const CAL_TYPES = {
  toplanti: "Toplantı", hizmet: "Proje", etkinlik: "Etkinlik", ocakbasi: "Ocakbaşı", diger: "Diğer", aidat: "Aidat ödemesi", kulup: "Diğer kulüpler", ozel: "Özel gün"
};
let cal2Month = today().slice(0, 7);
const calOff = new Set();
const longDate = iso => { const d = new Date(iso + "T12:00:00"); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${DAYS_TR[d.getDay()]}`; };

async function calendarItems() {
  const [meetings, projects, dues, charges, clubs, rsvps] = await Promise.all([
    store.listMeetings(), store.listCalendarProjects(), store.listDues(), store.listCharges(), planSub ? [] : store.listClubEvents(), planSub ? [] : store.listRsvps()
  ]);
  const items = [];
  if (planSub) (await store.listPlanItems("gun")).forEach(g => items.push({ date: g.d1, type: "ozel", time: "", title: g.title, sub: g.d2 ? `${longDate(g.d1)} – ${longDate(g.d2)}` : "", desc: g.note, ref: g }));
  meetings.forEach(m => items.push({ date: m.date, type: "toplanti", time: mTime(m).replace(":", "."), title: `${m.term_no}. toplantı${m.label ? ` (${m.label})` : ""}`, sub: `Kulübümüzün ${m.club_no}. toplantısı · ${mPlace(m)}${m.note ? " · " + m.note : ""}`, ref: m }));
  projects.filter(p => p.date && p.status !== "iptal").forEach(p => items.push({ date: p.date, type: CAL_TYPES[p.kind] ? p.kind : "diger", time: p.time || "", title: p.title + (["secim", "soru"].includes(dateState(p)) ? " (kesin değil)" : ""), sub: [p.plan_meta?.end > p.date ? `${longDate(p.date)} – ${longDate(p.plan_meta.end)}` : "", p.location, p.owner].filter(Boolean).join(" · "), desc: p.description, ref: p, done: p.status === "tamamlandi" }));
  dues.filter(d => d.due_date).forEach(d => {
    const mine = charges.find(c => c.due_id === d.id && c.member_id === me.id);
    const paidN = charges.filter(c => c.due_id === d.id && c.paid_at).length, allN = charges.filter(c => c.due_id === d.id).length;
    items.push({ date: d.due_date, type: "aidat", time: "", title: `Aidat son günü`, sub: `${d.label} · ${TL(d.amount)}${mine ? (mine.paid_at ? " · Ödedin" : " · Henüz ödemedin") : ""}${can(me, "aidat", "view") ? ` · ${paidN}/${allN} ödendi` : ""}`, ref: d, done: !!mine?.paid_at });
  });
  // Kendi yeni üye taksitleri
  charges.filter(c => c.due_date && c.member_id === me.id).forEach(c => { const d = dues.find(x => x.id === c.due_id); if (d) items.push({ date: c.due_date, type: "aidat", time: "", title: `Aidat son günü`, sub: `${d.label} · ${TL(c.amount)}${c.paid_at ? " · Ödedin" : " · Henüz ödemedin"}`, ref: dueOf(c, d), done: !!c.paid_at }); });
  clubs.forEach(e => {
    const mine = rsvps.find(r => r.event_id === e.id && r.member_id === me.id);
    items.push({ date: e.date, type: "kulup", time: e.time || "", title: `${e.club}: ${e.title}`, sub: [e.location, mine ? (mine.status === "katiliyorum" ? "Katılıyorsun" : "Katılamıyorsun") : "Yanıt vermedin"].filter(Boolean).join(" · "), desc: e.description, ref: e });
  });
  return items.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

async function viewCalendar(v) {
  const items = (await calendarItems()).filter(i => !calOff.has(i.type));
  const [y, m] = cal2Month.split("-").map(Number);
  const first = new Date(y, m - 1, 1), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const weeks = Math.ceil((((first.getDay() + 6) % 7) + new Date(y, m, 0).getDate()) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const monthItems = items.filter(i => i.date.startsWith(cal2Month));
  const canAdd = can(me, "projeler", "edit");
  const idx = new Map(); items.forEach((it, i) => idx.set(it, i));
  v.innerHTML = header("Takvim", "Toplantılar, projeler, etkinlikler, ocakbaşları, aidat günleri ve diğer kulüplerin etkinlikleri. Yeni bir kayıt eklendiğinde takvim kendiliğinden güncellenir.",
    `<div class="row">${canAdd ? `<button class="btn" id="cal-add">Yeni ekle</button>` : ""}<button class="btn ghost" id="cal-png">PNG indir</button><button class="btn ghost" id="cal-pdf">PDF indir</button></div>`) + `
  <div class="row" style="margin-bottom:12px">
    <button class="btn ghost sm" id="c-prev" aria-label="Önceki ay">‹</button>
    <h2 style="margin:0;font-size:1.2rem;min-width:160px;text-align:center">${MONTHS[m - 1]} ${y}</h2>
    <button class="btn ghost sm" id="c-next" aria-label="Sonraki ay">›</button>
    <button class="btn ghost sm" id="c-today">Bu ay</button>
    <div class="spacer"></div>
    <div class="cal-filters" role="group" aria-label="Takvimde göster">${Object.entries(CAL_TYPES).filter(([k]) => planSub ? k !== "kulup" : k !== "ozel").map(([k, l]) => `<button type="button" class="cf t-${k}" data-f="${k}" aria-pressed="${!calOff.has(k)}">${l}</button>`).join("")}</div>
  </div>
  <div id="cal-export" class="cal-export">
    <div class="cal-print-head"><img src="../assets/logo-cranberry.webp" alt=""><div><b>${MONTHS[m - 1]} ${y} takvimi</b><span>Ankara Anıttepe Rotaract Kulübü · Toplantılar iki haftada bir perşembe 19.30, Hybrid Hub</span></div></div>
    <div class="cal cal2">${["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"].map(d => `<div class="dow">${d}</div>`).join("")}
    ${cells.map(d => { const k = iso(d); const n = items.filter(i => i.date === k).length; return `<div class="day ${d.getMonth() !== m - 1 ? "out" : ""} ${k === today() ? "today" : ""} ${n ? "has" : ""}" data-day="${k}" ${n ? `role="button" tabindex="0" aria-label="${longDate(k)}, ${n} kayıt"` : ""}><span class="n">${d.getDate()}</span>
      ${items.filter(i => i.date === k).map(i => `<button type="button" class="ev t-${i.type} ${i.done ? "done" : ""}" data-i="${idx.get(i)}" title="${esc(i.title)}">${i.time ? `<i>${esc(i.time)}</i> ` : ""}${esc(i.title)}</button>`).join("")}</div>`; }).join("")}
    </div>
    <div class="agenda">
      <h3>${MONTHS[m - 1]} ayında ${monthItems.length ? monthItems.length + " kayıt" : "kayıt yok"}</h3>
      ${monthItems.map(i => `<button type="button" class="ag-row" data-i="${idx.get(i)}"><span class="ag-date">${longDate(i.date)}${i.time ? ` · ${esc(i.time)}` : ""}</span><span class="tag t-${i.type}">${CAL_TYPES[i.type]}</span><span class="ag-t"><b>${esc(i.title)}</b>${i.sub ? `<small>${esc(i.sub)}</small>` : ""}</span></button>`).join("")}
    </div>
  </div>
  <dialog id="dlg"></dialog>`;
  const shift = n => { const d = new Date(y, m - 1 + n, 1); cal2Month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; viewCalendar(v); };
  document.getElementById("c-prev").onclick = () => shift(-1);
  document.getElementById("c-next").onclick = () => shift(1);
  document.getElementById("c-today").onclick = () => { cal2Month = planSub ? "2027-07" : today().slice(0, 7); viewCalendar(v); };
  v.querySelectorAll("[data-f]").forEach(b => b.onclick = () => { calOff.has(b.dataset.f) ? calOff.delete(b.dataset.f) : calOff.add(b.dataset.f); viewCalendar(v); });
  v.querySelectorAll("[data-i]").forEach(b => b.onclick = e => { e.stopPropagation(); calDetail(items[+b.dataset.i], v); });
  const small = () => matchMedia("(max-width: 640px)").matches;
  v.querySelectorAll(".cal2 .day.has").forEach(d => {
    const open = () => {
      const list = items.filter(i => i.date === d.dataset.day);
      if (!small() && list.length === 1) return calDetail(list[0], v);
      const dlg = document.getElementById("dlg");
      dlg.innerHTML = `<form method="dialog"><h2>${longDate(d.dataset.day)}</h2><div class="agenda" style="margin:0">${list.map(i => `<button type="button" class="ag-row" data-j="${idx.get(i)}"><span class="tag t-${i.type}">${CAL_TYPES[i.type]}</span><span class="ag-t"><b>${i.time ? esc(i.time) + " · " : ""}${esc(i.title)}</b>${i.sub ? `<small>${esc(i.sub)}</small>` : ""}</span></button>`).join("")}</div><div class="row"><button class="btn ghost" value="close">Kapat</button></div></form>`;
      if (!dlg.open) dlg.showModal();
      dlg.querySelectorAll("[data-j]").forEach(b => b.onclick = () => calDetail(items[+b.dataset.j], v));
    };
    d.addEventListener("click", open);
    d.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
  });
  if (canAdd) document.getElementById("cal-add").onclick = () => editProject({ title: "", kind: "etkinlik", date: `${cal2Month}-${cal2Month === today().slice(0, 7) ? today().slice(8) : "01"}`, time: "", location: "", description: "", plan: "", owner: me.full_name, status: "planlandi", public: false }, v, viewCalendar);
  document.getElementById("cal-png").onclick = () => exportCalendar("png", `${MONTHS[m - 1]}-${y}`);
  document.getElementById("cal-pdf").onclick = () => exportCalendar("pdf", `${MONTHS[m - 1]}-${y}`);
}

function calDetail(it, v) {
  const dlg = document.getElementById("dlg");
  const canEditProj = ["hizmet", "etkinlik", "ocakbasi", "diger"].includes(it.type) && can(me, "projeler", "edit");
  const canAnnounce = can(me, "duyuru", "edit") && it.type !== "aidat" && it.type !== "ozel";
  dlg.innerHTML = `<form method="dialog">
    <div class="row"><span class="tag t-${it.type}">${CAL_TYPES[it.type]}</span><span class="muted">${longDate(it.date)}${it.time ? " · " + esc(it.time) : ""}</span></div>
    <h2>${esc(it.title)}</h2>
    ${it.sub ? `<p style="margin:0">${esc(it.sub)}</p>` : ""}
    ${it.desc ? `<p class="muted" style="margin:0;white-space:pre-line">${esc(it.desc)}</p>` : ""}
    ${it.type === "kulup" && it.ref.link ? `<p style="margin:0"><a href="${esc(it.ref.link)}" target="_blank" rel="noopener">Etkinlik bağlantısı</a></p>` : ""}
    <div class="row">
      ${canEditProj ? `<button class="btn" value="edit">Düzenle</button>` : ""}
      ${it.type === "kulup" ? `<button class="btn" value="club">Katılım durumunu seç</button>` : ""}
      ${canAnnounce ? `<button class="btn ghost" value="announce">Duyuru gönder</button>` : ""}
      <button class="btn ghost" value="close">Kapat</button>
    </div></form>`;
  if (!dlg.open) dlg.showModal();
  dlg.querySelector("form").onsubmit = e => {
    const a = e.submitter?.value;
    if (a === "edit") setTimeout(() => editProject(it.ref, v, viewCalendar));
    if (a === "club") location.hash = "#kulupler";
    if (a === "announce") { sessionStorage.setItem("ar-announce", JSON.stringify(announceTemplate(it))); location.hash = "#duyurular"; }
  };
}

const H2C = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
const JSPDF = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
async function exportCalendar(kind, name) {
  const src = document.getElementById("cal-export");
  toast("Takvim hazırlanıyor…");
  const box = document.createElement("div");
  box.className = "cal-export-frame";
  box.appendChild(src.cloneNode(true));
  document.body.appendChild(box);
  try {
    await loadScript(H2C);
    if (kind === "pdf") await loadScript(JSPDF);
    await document.fonts.ready;
    const canvas = await window.html2canvas(box.firstElementChild, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false });
    const file = `anittepe-rotaract-takvim-${name.toLocaleLowerCase("tr").replace(/[^a-z0-9ğüşıöç-]+/g, "-")}`;
    if (kind === "png") {
      const a = document.createElement("a"); a.href = canvas.toDataURL("image/png"); a.download = file + ".png"; a.click();
    } else {
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
      const W = 297, Hh = 210, mg = 8, iw = W - mg * 2, ih = canvas.height * iw / canvas.width;
      const img = canvas.toDataURL("image/jpeg", 0.92);
      // Uzun aylar birden fazla sayfaya bölünür
      let y = 0; const pageH = Hh - mg * 2;
      while (y < ih) { if (y > 0) pdf.addPage(); pdf.addImage(img, "JPEG", mg, mg - y, iw, ih); y += pageH; }
      pdf.save(file + ".pdf");
    }
    toast(kind === "png" ? "Takvim PNG olarak indirildi." : "Takvim PDF olarak indirildi.");
  } catch (e) { fail(e); } finally { box.remove(); }
}

/* ---------------------- Diğer kulüplerin etkinlikleri ---------------------- */
async function viewClubEvents(v) {
  const [events, rsvps, members] = await Promise.all([store.listClubEvents(), store.listRsvps(), store.listMembers()]);
  const mmap = Object.fromEntries(members.map(x => [x.id, x]));
  const admin = hasRole(me, "baskan");
  const up = events.filter(e => e.date >= today()), past = events.filter(e => e.date < today()).reverse();
  const card = e => {
    const rs = rsvps.filter(r => r.event_id === e.id), mine = rs.find(r => r.member_id === me.id)?.status;
    const yes = rs.filter(r => r.status === "katiliyorum").map(r => mmap[r.member_id]?.full_name).filter(Boolean);
    const no = rs.filter(r => r.status === "katilamiyorum").map(r => mmap[r.member_id]?.full_name).filter(Boolean);
    const d = new Date(e.date + "T12:00:00");
    const mayEdit = admin || e.created_by === me.id;
    return `<div class="proj"><div class="date"><b>${d.getDate()}</b><span>${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}</span></div>
      <div><span class="tag t-kulup">${esc(e.club)}</span><h3 style="margin-top:6px">${esc(e.title)}</h3>
        <p class="muted" style="margin:0;font-size:.88rem">${[DAYS_TR[d.getDay()], e.time, e.location].filter(Boolean).map(esc).join(" · ")}</p>
        ${e.description ? `<p style="white-space:pre-line">${esc(e.description)}</p>` : ""}${e.link ? `<p><a href="${esc(e.link)}" target="_blank" rel="noopener">Etkinlik bağlantısı</a></p>` : ""}
        <div class="row" style="margin-top:10px">
          <div class="seg rsvp" role="group" aria-label="Katılım durumun"><button type="button" data-ev="${e.id}" data-v="katiliyorum" aria-pressed="${mine === "katiliyorum"}">Katılıyorum</button><button type="button" data-ev="${e.id}" data-v="katilamiyorum" aria-pressed="${mine === "katilamiyorum"}">Katılamıyorum</button></div>
          <span class="tag ok">${yes.length} katılıyor</span><span class="tag">${no.length} katılamıyor</span>
        </div>
        ${yes.length || no.length ? `<details style="margin-top:8px"><summary style="cursor:pointer;font-size:.88rem;font-weight:600">Kimler yanıt verdi?</summary><p style="font-size:.88rem;margin:6px 0 0"><b>Katılıyor:</b> ${esc(yes.join(", ") || "Henüz kimse")}</p><p style="font-size:.88rem;margin:4px 0 0"><b>Katılamıyor:</b> ${esc(no.join(", ") || "Kimse")}</p></details>` : ""}
      </div>
      <div class="acts row">${can(me, "duyuru", "edit") ? `<button class="btn ghost sm" data-ann="${e.id}">Duyur</button>` : ""}${mayEdit ? `<button class="btn ghost sm" data-ed="${e.id}">Düzenle</button>` : ""}</div></div>`;
  };
  v.innerHTML = header("Diğer kulüplerin etkinlikleri", "Başka kulüplerin etkinlik ve organizasyonlarını ekle; herkes katılıp katılamayacağını işaretlesin.", `<button class="btn" id="ce-add">Etkinlik ekle</button>`) + `
  <div class="card"><h2>Yaklaşan etkinlikler</h2>${up.length ? up.map(card).join("") : '<p class="muted">Yaklaşan bir etkinlik yok. "Etkinlik ekle" ile ilkini gir.</p>'}</div>
  ${past.length ? `<details class="card"><summary style="cursor:pointer;font-weight:700">Geçmiş etkinlikler (${past.length})</summary>${past.map(card).join("")}</details>` : ""}
  <dialog id="dlg"></dialog>`;
  v.querySelectorAll(".rsvp button").forEach(b => b.onclick = async () => {
    const was = b.getAttribute("aria-pressed") === "true";
    try { await store.setRsvp(b.dataset.ev, was ? null : b.dataset.v); toast(was ? "Yanıtın kaldırıldı." : b.dataset.v === "katiliyorum" ? "Katılacağını işaretledin." : "Katılamayacağını işaretledin."); refreshKeep(v, viewClubEvents); } catch (e) { fail(e); }
  });
  v.querySelectorAll("[data-ed]").forEach(b => b.onclick = () => editClubEvent(events.find(e => e.id === b.dataset.ed), v));
  v.querySelectorAll("[data-ann]").forEach(b => b.onclick = () => { const e = events.find(x => x.id === b.dataset.ann); sessionStorage.setItem("ar-announce", JSON.stringify(announceTemplate({ type: "kulup", date: e.date, time: e.time, title: `${e.club}: ${e.title}`, sub: e.location, desc: e.description, ref: e }))); location.hash = "#duyurular"; });
  document.getElementById("ce-add").onclick = () => editClubEvent(null, v);
}
function editClubEvent(e, v) {
  e ||= { club: "", title: "", date: today(), time: "", location: "", link: "", description: "" };
  const dlg = document.getElementById("dlg");
  dlg.innerHTML = `<form method="dialog">
    <h2>${e.id ? "Etkinliği düzenle" : "Diğer kulübün etkinliğini ekle"}</h2>
    <div class="grid g2">
      <label class="f">Kulüp<input type="text" name="club" value="${esc(e.club)}" required placeholder="ör. Ankara Çankaya Rotaract"></label>
      <label class="f">Etkinlik adı<input type="text" name="title" value="${esc(e.title)}" required></label>
      <label class="f">Tarih<input type="date" name="date" value="${esc(e.date)}" required></label>
      <label class="f">Saat<input type="time" name="time" value="${esc(e.time)}"></label>
      <label class="f">Yer<input type="text" name="location" value="${esc(e.location)}"></label>
      <label class="f">Bağlantı <small>Davet, Instagram gönderisi…</small><input type="url" name="link" value="${esc(e.link)}" placeholder="https://"></label>
    </div>
    <label class="f">Açıklama<textarea name="description" rows="3">${esc(e.description)}</textarea></label>
    <div class="row"><button class="btn" value="save">Kaydet</button><button class="btn ghost" value="cancel" formnovalidate>Vazgeç</button><div class="spacer"></div>${e.id ? `<button class="btn danger" value="delete" formnovalidate>Sil</button>` : ""}</div>
  </form>`;
  if (!dlg.open) dlg.showModal();
  dlg.querySelector("form").onsubmit = async ev => {
    const a = ev.submitter?.value;
    try {
      if (a === "delete") { if (!confirm("Etkinlik ve katılım yanıtları silinsin mi?")) { ev.preventDefault(); return; } await store.deleteClubEvent(e.id); toast("Etkinlik silindi."); }
      else if (a === "save") { const d = Object.fromEntries(new FormData(ev.target)); await store.saveClubEvent(e.id ? { ...d, id: e.id } : d); toast(e.id ? "Etkinlik güncellendi." : "Etkinlik eklendi; takvimde de görünüyor."); }
      else return;
      viewClubEvents(v);
    } catch (er) { fail(er); }
  };
}

/* ------------------------------ Duyurular ------------------------------ */
const CLUB_MAIL = "anitteperotaract1996@gmail.com";
const SIGN = "\n\nAnkara Anıttepe Rotaract Kulübü";
function announceTemplate(it) {
  const when = `${longDate(it.date)}${it.time ? " " + it.time : ""}`;
  if (it.type === "toplanti") return { kind: "toplanti", subject: `${when}: ${it.ref.term_no}. toplantımız`, body: `Merhaba,\n\nDönemimizin ${it.ref.term_no}., kulübümüzün ${it.ref.club_no}. toplantısı ${when}, saat ${mTime(it.ref)}'da ${mPlace(it.ref)}'da.${it.ref.note ? "\n\nGündem: " + it.ref.note : ""}\n\nGelemeyeceksen lütfen sekreterimize haber ver.` + SIGN };
  if (it.type === "kulup") return { kind: "etkinlik", subject: `${it.title} · ${when}`, body: `Merhaba,\n\n${it.title} etkinliği ${when}${it.sub ? ", " + it.sub : ""}.${it.desc ? "\n\n" + it.desc : ""}\n\nKatılıp katılamayacağını üye panelindeki "Diğer kulüplerin etkinlikleri" sayfasından işaretleyebilirsin: https://anitteperotaract.org/uye/#kulupler` + SIGN };
  const label = CAL_TYPES[it.type] || "Etkinlik";
  return { kind: it.type === "hizmet" ? "proje" : "etkinlik", subject: `${label}: ${it.title} · ${when}`, body: `Merhaba,\n\n${it.title} ${when}${it.ref?.location ? ", " + it.ref.location : ""}.${it.desc ? "\n\n" + it.desc : ""}\n\nSeni de aramızda görmek isteriz.` + SIGN };
}
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isPhone = () => /Android|iPhone|iPod/i.test(navigator.userAgent);
const smsNumber = p => { const d = String(p || "").replace(/\D/g, ""); if (!d) return ""; const n = d.startsWith("90") ? d.slice(2) : d.startsWith("0") ? d.slice(1) : d; return n.length === 10 ? "+90" + n : ""; };

async function viewAnnounce(v) {
  const ro = !can(me, "duyuru", "edit");
  const [members, items, log, guests] = await Promise.all([store.listMembers(), calendarItems(), store.listAnnouncements(), store.listGuests().catch(() => [])]);
  const tr = (a, b) => a.full_name.localeCompare(b.full_name, "tr");
  // Alıcı havuzu: aktif üyeler + misafirler (misafirlerin de e-posta/telefonu varsa onlara da gider).
  const active = [
    ...members.filter(m => m.status === "active").sort(tr).map(m => ({ ...m, kind: "uye" })),
    ...(guests || []).filter(g => g.full_name).sort(tr).map(g => ({ ...g, kind: "misafir" }))
  ];
  const memberCount = active.filter(p => p.kind === "uye").length, guestCount = active.length - memberCount;
  const upcoming = items.filter(i => i.date >= today() && i.type !== "aidat").slice(0, 12);
  let pre = null; try { pre = JSON.parse(sessionStorage.getItem("ar-announce") || "null"); sessionStorage.removeItem("ar-announce"); } catch {}
  if (!pre && upcoming[0]) pre = announceTemplate(upcoming.find(i => i.type === "toplanti") || upcoming[0]);
  pre ||= { kind: "diger", subject: "", body: "Merhaba,\n\n" + SIGN };

  v.innerHTML = header("Duyurular", "Toplantı ve etkinlik duyurularını üyelerin e-postasına ve telefonuna gönder.") + (ro ? roBanner("duyuru") : "") +
    (store.mode === "demo" ? `<div class="banner info">Demo modunda gönderim senin cihazından yapılır: "E-posta ile gönder" e-posta uygulamanı, "SMS gönder" telefonunun mesaj uygulamasını alıcılar ve metin hazır şekilde açar; son adımda Gönder'e sen basarsın. Sunucudan otomatik gönderim için kurulum rehberindeki e-posta ve SMS adımları gerekir.</div>` : "") + `
  <form class="card" id="f-ann"><fieldset ${ro ? "disabled" : ""}>
    <label class="f">Hazır metin <small>Takvimdeki yaklaşan kayıtlardan biriyle doldur</small>
      <select id="tpl"><option value="">Seç…</option>${upcoming.map((i, k) => `<option value="${k}">${longDate(i.date)} · ${esc(CAL_TYPES[i.type])}: ${esc(i.title)}</option>`).join("")}</select></label>
    <div class="grid" style="margin-top:12px">
      <label class="f">Konu<input type="text" name="subject" value="${esc(pre.subject)}" required></label>
      <label class="f">Mesaj <small>SMS'te de aynı metin gider; kısa tutmak iyi olur</small><textarea name="body" rows="8" required>${esc(pre.body)}</textarea></label>
      <p class="muted" style="margin:-6px 0 0;font-size:.84rem" id="smslen"></p>
    </div>
    <fieldset class="an-rcpt"><legend>Alıcılar</legend>
      <div class="an-modes" role="radiogroup" aria-label="Kime gönderilsin">
        <label class="an-mode"><input type="radio" name="rmode" value="all" checked><span><b>Herkese</b><small>${memberCount} üye + ${guestCount} misafir</small></span></label>
        <label class="an-mode"><input type="radio" name="rmode" value="members"><span><b>Sadece üyelere</b><small>${memberCount} aktif üye</small></span></label>
        <label class="an-mode"><input type="radio" name="rmode" value="pick"><span><b>Kişi seç</b><small id="pick-sum">Listeden seçilen kişilere</small></span></label>
      </div>
      <div class="row an-pick-row" id="pick-row" hidden><button type="button" class="btn ghost sm" id="r-pick">Kişi listesini aç</button><span class="muted" id="pick-names"></span></div>
      <p class="muted an-count" id="rc" role="status" aria-live="polite"></p>
    </fieldset>
    <input type="hidden" name="kind" value="${esc(pre.kind)}">
    <div class="row" style="margin-top:16px">
      <button type="button" class="btn" id="s-mail">E-posta ile gönder</button>
      <button type="button" class="btn" id="s-sms">SMS gönder</button>      <div class="spacer"></div>
      <button type="button" class="btn ghost sm" id="c-mail">E-postaları kopyala</button>
      <button type="button" class="btn ghost sm" id="c-tel">Numaraları kopyala</button>
    </div>
    <p class="muted" style="font-size:.84rem;margin:10px 0 0">${store.mode === "supabase" ? "E-posta, kulüp Gmail hesabından her üyeye ayrı ayrı otomatik gider; alıcılar birbirinin adresini görmez." : "E-postada alıcılar gizli (BCC) eklenir, birbirlerinin adresini görmezler."} SMS, telefondan açıldığında mesaj uygulamanda toplu mesaj olarak hazırlanır.</p>
  </fieldset></form>
  <div class="card"><h2>Gönderilen duyurular</h2>${log.length ? `<div class="tbl-wrap"><table><thead><tr><th>Tarih</th><th>Konu</th><th>Kanal</th><th class="num">Alıcı</th></tr></thead><tbody>${log.map(a => `<tr><td>${trDate(a.created_at.slice(0, 10))}</td><td>${esc(a.subject)}</td><td>${(a.channels || []).map(c => `<span class="tag">${c === "email" ? "E-posta" : "SMS"}</span>`).join(" ")}</td><td class="num">${(a.recipient_ids || []).length}</td></tr>`).join("")}</tbody></table></div>` : '<p class="muted">Henüz duyuru gönderilmedi.</p>'}</div>`;
  if (ro) return;
  const f = document.getElementById("f-ann");
  const picked = new Set();
  const mode = () => f.querySelector("[name=rmode]:checked")?.value || "all";
  const sel = () => mode() === "all" ? active : mode() === "members" ? active.filter(p => p.kind === "uye") : active.filter(p => picked.has(p.id));
  const upd = () => {
    const s = sel(), noM = s.filter(m => !m.email).length, noP = s.filter(m => !smsNumber(m.phone)).length;
    document.getElementById("pick-row").hidden = mode() !== "pick";
    document.getElementById("pick-sum").textContent = picked.size ? `${picked.size} kişi seçildi` : "Listeden seçilen kişilere";
    const names = active.filter(p => picked.has(p.id)).map(p => p.full_name);
    document.getElementById("pick-names").textContent = names.length ? names.slice(0, 3).join(", ") + (names.length > 3 ? ` ve ${names.length - 3} kişi daha` : "") : "Henüz kimse seçilmedi.";
    document.getElementById("rc").textContent = `${s.length} kişiye gidecek · ${s.length - noM} e-posta · ${s.length - noP} telefon${noM || noP ? ` (${noM ? noM + " kişinin e-postası" : ""}${noM && noP ? ", " : ""}${noP ? noP + " kişinin telefonu" : ""} yok)` : ""}`;
    const n = f.body.value.length; document.getElementById("smslen").textContent = `${n} karakter · yaklaşık ${Math.max(1, Math.ceil(n / 153))} SMS`;
  };
  f.addEventListener("input", upd); f.addEventListener("change", upd); upd();
  document.getElementById("tpl").onchange = e => { const it = upcoming[+e.target.value]; if (!it) return; const t = announceTemplate(it); f.subject.value = t.subject; f.body.value = t.body; f.kind.value = t.kind; upd(); };
  // Kişi seç: aramalı, Üyeler / Misafirler gruplu liste penceresi
  const openPicker = () => {
    let d = document.getElementById("an-pick"); if (!d) { d = document.createElement("dialog"); d.id = "an-pick"; d.className = "an-pick-dlg"; document.body.appendChild(d); }
    const tmp = new Set(picked);
    const group = (kind, title) => { const list = active.filter(p => p.kind === kind); return list.length ? `<section class="an-grp" data-g="${kind}"><div class="an-grp-h"><b>${title} <span class="muted">(${list.length})</span></b><span><button type="button" class="btn ghost sm" data-ga="${kind}">Tümü</button><button type="button" class="btn ghost sm" data-gn="${kind}">Hiçbiri</button></span></div>
      <div class="an-list">${list.map(p => `<label class="check an-p" data-q="${esc(p.full_name.toLocaleLowerCase("tr"))}"><input type="checkbox" value="${p.id}" ${tmp.has(p.id) ? "checked" : ""}> <span>${esc(p.full_name)}</span>${!p.email ? '<span class="tag warn">e-posta yok</span>' : ""}${!smsNumber(p.phone) ? '<span class="tag warn">telefon yok</span>' : ""}</label>`).join("")}</div></section>` : ""; };
    d.innerHTML = `<form method="dialog"><h2>Kişi seç</h2>
      <input type="search" class="an-q" placeholder="İsim ara" aria-label="Kişi ara" autocomplete="off">
      <div class="an-groups">${group("uye", "Üyeler")}${group("misafir", "Misafirler")}</div>
      <div class="row an-pick-foot"><span class="muted" id="an-n"></span><div class="spacer"></div><button class="btn ghost" value="cancel" formnovalidate>Vazgeç</button><button class="btn" value="ok">Seçimi kullan</button></div></form>`;
    const cnt = () => { d.querySelector("#an-n").textContent = `${tmp.size} kişi seçili`; };
    d.onchange = e => { const c = e.target.closest("input[type=checkbox]"); if (!c) return; c.checked ? tmp.add(c.value) : tmp.delete(c.value); cnt(); };
    d.onclick = e => {
      const ga = e.target.closest("[data-ga]"), gn = e.target.closest("[data-gn]");
      if (ga || gn) { const g = (ga || gn).dataset.ga || (ga || gn).dataset.gn; d.querySelectorAll(`[data-g="${g}"] .an-p:not([hidden]) input`).forEach(c => { c.checked = !!ga; ga ? tmp.add(c.value) : tmp.delete(c.value); }); cnt(); return; }
      if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close("cancel"); }
    };
    d.querySelector(".an-q").oninput = e => { const q = e.target.value.trim().toLocaleLowerCase("tr"); d.querySelectorAll(".an-p").forEach(l => { l.hidden = !!q && !l.dataset.q.includes(q); }); };
    // Seçim, kapanma olayını beklemeden düğmeye basıldığı anda uygulanır.
    d.querySelector("form").onsubmit = e => { if (e.submitter?.value !== "ok") return; picked.clear(); tmp.forEach(id => picked.add(id)); if (!picked.size) toast("Kimse seçilmedi.", "bad"); upd(); };
    cnt(); d.showModal(); setTimeout(() => d.querySelector(".an-q").focus());
  };
  document.getElementById("r-pick").onclick = openPicker;
  f.querySelectorAll("[name=rmode]").forEach(r => r.addEventListener("change", () => { if (r.checked && r.value === "pick" && !picked.size) openPicker(); }));
  const log1 = (channels, sent_via, result) => store.saveAnnouncement({ kind: f.kind.value, subject: f.subject.value, body: f.body.value, channels, recipient_ids: sel().map(m => m.id), sent_via, result }).catch(() => {});
  const copy = async (txt, what) => { try { await navigator.clipboard.writeText(txt); toast(`${what} panoya kopyalandı.`); } catch { prompt("Kopyalayın:", txt); } };
  const mailBtn = document.getElementById("s-mail");
  const openMailApp = async () => {
    if (!f.reportValidity()) return;
    const to = sel().map(m => m.email).filter(Boolean);
    if (!to.length) return toast("Seçili kişilerin hiçbirinin e-postası yok.", "bad");
    const url = `mailto:${CLUB_MAIL}?bcc=${to.map(encodeURIComponent).join(",")}&subject=${encodeURIComponent(f.subject.value)}&body=${encodeURIComponent(f.body.value)}`;
    if (url.length > 1900) toast("Alıcı çok fazla olduğu için bazı e-posta uygulamaları kesebilir; gerekirse adresleri kopyalayıp yapıştır.");
    location.href = url; await log1(["email"], "cihaz"); toast(`E-posta uygulaman ${to.length} alıcıyla açıldı. Gönder'e bastığında duyuru gider.`);
  };
  // Supabase modunda e-posta sunucudan (kulüp Gmail'i) otomatik gider; demo modunda e-posta uygulaması açılır.
  mailBtn.onclick = store.mode !== "supabase" ? openMailApp : async () => {
    if (!f.reportValidity()) return;
    const to = sel().filter(m => m.email);
    if (!to.length) return toast("Seçili kişilerin hiçbirinin e-postası yok.", "bad");
    if (!confirm(`"${f.subject.value}" duyurusu ${to.length} kişiye e-posta ile gönderilsin mi?`)) return;
    mailBtn.disabled = true; mailBtn.textContent = "Gönderiliyor…";
    try {
      const r = await store.sendAnnouncement({ kind: f.kind.value, subject: f.subject.value, body: f.body.value, recipient_ids: to.map(m => m.id), channels: ["email"] });
      if (r.skipped?.email) throw new Error(r.skipped.email);
      const failed = r.email?.failed ?? 0;
      toast(`E-posta gönderildi: ${r.email?.sent ?? 0} kişi.${failed ? ` ${failed} kişiye gidemedi. ${(r.errors || []).join(" ")}` : ""}`, failed ? "bad" : undefined);
      viewAnnounce(v);
    } catch (e) { fail(e); mailBtn.disabled = false; mailBtn.textContent = "E-posta ile gönder"; }
  };  document.getElementById("s-sms").onclick = async () => {
    if (!f.reportValidity()) return;
    const nums = sel().map(m => smsNumber(m.phone)).filter(Boolean);
    if (!nums.length) return toast("Seçili kişilerin hiçbirinin telefonu yok.", "bad");
    const body = encodeURIComponent(f.body.value);
    if (!isPhone()) { await copy(nums.join(", "), `${nums.length} telefon numarası`); toast("SMS telefonda açılır. Bu sayfayı telefondan açıp tekrar dene; numaralar şimdilik panoya kopyalandı."); return; }
    location.href = isIOS() ? `sms:/open?addresses=${nums.join(",")}&body=${body}` : `sms:${nums.join(",")}?body=${body}`;
    await log1(["sms"], "cihaz"); toast(`Mesaj uygulaman ${nums.length} alıcıyla açıldı. Gönder'e bastığında SMS gider.`);
  };
  document.getElementById("c-mail").onclick =() => copy(sel().map(m => m.email).filter(Boolean).join(", "), "E-posta adresleri");
  document.getElementById("c-tel").onclick = () => copy(sel().map(m => smsNumber(m.phone)).filter(Boolean).join(", "), "Telefon numaraları");
}

/* ------------------------- WhatsApp: ortak yardımcılar ------------------------- */
const waNumber = p => smsNumber(p).replace("+", "");            // wa.me 90XXXXXXXXXX biçimi ister
const waOpen = (text, phone = "") => window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
const lsGet = (k, d = "") => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const copyText = async (txt, what = "Metin") => { try { await navigator.clipboard.writeText(txt); toast(`${what} panoya kopyalandı.`); } catch { prompt("Kopyalayın:", txt); } };
// İmza: gönderen o görevin sahibiyse görev adı, değilse (ör. başkan) kendi unvanı yazılır.
// Görüntüleme modu: sayfadaki tüm alan ve düğmeleri kapat (bağlantılar çalışmaya devam eder).
const lockView = root => root.querySelectorAll("input, textarea, select, button").forEach(el => { if (el.tagName === "SELECT" || el.tagName === "BUTTON") el.disabled = true; else el.readOnly = true; });
const signature = (role, label) => `${me.full_name}\n${hasRole(me, role) ? label : me.title || label} · Ankara Anıttepe Rotaract Kulübü`;

/* ---------------- Sekreter: WhatsApp toplantı duyurusu ---------------- */
// Bulunma hâli eki (-da/-de/-ta/-te): yer adı için son ünlü ve son ünsüze, saat için okunuşa göre.
const locSuffix = word => {
  const w = String(word).trim().toLocaleLowerCase("tr"); if (!w) return "";
  const t = w.match(/(\d{1,2})[.:](\d{2})$/);
  if (t) {
    const said = +t[2] || +t[1], u = said % 10, tens = said - u;
    const UN = { 1: "de", 2: "de", 3: "te", 4: "te", 5: "te", 6: "da", 7: "de", 8: "de", 9: "da" }, TEN = { 10: "da", 20: "de", 30: "da", 40: "ta", 50: "de" };
    return "’" + (u ? UN[u] : TEN[tens] || "da");
  }
  const vowels = w.match(/[aıoueiöü]/g) || ["a"], back = "aıou".includes(vowels.at(-1));
  return "’" + ("fstkçşhp".includes(w.at(-1)) ? "t" : "d") + (back ? "a" : "e");
};
// Toplantı duyurusu: kulübün sabit WhatsApp şablonu. Yalnızca toplantı numaraları ve tarihler değişir; imzalar sabittir.
const WA_SIGN = `Rtc. Simay Oğuzkurt
Ankara Anıttepe Rotaract Kulübü
2026-27 Dönem Başkanı

Rtc. Oğulcan Görgülü
Ankara Anıttepe Rotaract Kulübü
2026-27 Dönem Sekreteri`;
async function viewWaMeeting(v) {
  const meetings = await store.listMeetings();
  if (!meetings.length) { v.innerHTML = header("Toplantı duyurusu", "WhatsApp") + `<div class="card"><p class="muted" style="margin:0">Bu dönem için henüz toplantı tanımlanmamış.</p></div>`; return; }
  const next = meetings.find(m => m.date >= today()) || meetings.at(-1);
  v.innerHTML = header("Toplantı duyurusu", "Seçtiğin toplantı için WhatsApp grubuna atılacak duyuru metnini hazırlar.") + roBanner("wa-toplanti") + `
  <div class="grid g2 wa-grid">
    <form class="card" id="f-wam">
      <h2>Toplantı</h2>
      <label class="f">Toplantı<select name="mid">${meetings.map(m => `<option value="${m.id}" ${m.id === next.id ? "selected" : ""}>${m.term_no}. toplantı · kulübün ${m.club_no}. · ${trDate(m.date)}${m.date < today() ? " · yapıldı" : ""}${m.label ? ` (${esc(m.label)})` : ""}</option>`).join("")}</select></label>
      <p class="muted" style="font-size:.86rem;margin:12px 0 0">Metin kulübün sabit duyuru şablonundan oluşur. Toplantıyı seçtiğinde toplantı numaraları, toplantı tarihi ve katılım için son gün (bir gün öncesi) kendiliğinden değişir. Tarih Yoklama sayfasındaki toplantı tarihinden gelir.</p>
    </form>
    <div class="card">
      <h2>WhatsApp mesajı</h2>
      <p class="muted" style="margin-top:-6px;font-size:.86rem">Gerekirse buradan düzenleyebilirsin; başka bir toplantı seçince metin yeniden oluşur.</p>
      <textarea id="wa-text" rows="22" class="wa-text" aria-label="WhatsApp mesajı"></textarea>
      <div class="row" style="margin-top:12px">
        <button type="button" class="btn wa" id="wa-send">WhatsApp grubunda paylaş</button>
        <button type="button" class="btn ghost" id="wa-copy">Metni kopyala</button>
      </div>
      <p class="muted" style="font-size:.84rem;margin:10px 0 0">WhatsApp metin hazır açılır; kulüp grubunu seçip gönderirsin.</p>
    </div>
  </div>`;
  const f = document.getElementById("f-wam"), out = document.getElementById("wa-text");
  const build = () => {
    const m = meetings.find(x => x.id === f.mid.value);
    const d = new Date(m.date + "T12:00:00"), prev = new Date(d); prev.setDate(d.getDate() - 1);
    const fullDate = x => `${x.getDate()} ${MONTHS[x.getMonth()]} ${x.getFullYear()} ${DAYS_TR[x.getDay()]}`;
    const p2 = n => String(n).padStart(2, "0");
    const dotDate = `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()} ${DAYS_TR[d.getDay()]}`;
    return [
      "Kıymetli Anıttepe Rotaract Kulübü Üye ve Misafirleri,", "",
      `Kulübümüzün *${m.club_no}.* ve dönemin *${m.term_no}. toplantısı,* *${fullDate(d)}* günü, saat *${mTime(m)}’da ${mPlace(m)}’da* gerçekleştirilecektir.`, "",
      `Katılım durumunuzu ve katılamamanız halinde sebebini, *${fullDate(prev)}* akşamına kadar bildirmeniz gerekmektedir.`, "",
      "Toplantımızda smart casual dress code olduğunu hatırlatmak isteriz.", "",
      `🗓️ : *${dotDate}*`,
      `⏰ : *${mTime(m)}*`,
      "💃🏻 : *Smart Casual*",
      `📍 : *${mPlace(m)}*`,
      "https://maps.app.goo.gl/SuKHmR4eTei8gXPK7", "",
      "En derin Rotaract Sevgi ve Saygılarımızla,", "",
      WA_SIGN,
    ].join("\n");
  };
  out.value = build();
  f.mid.onchange = () => { out.value = build(); };
  if (!can(me, "wa-toplanti", "edit")) { lockView(v); return; }
  document.getElementById("wa-send").onclick = () => { waOpen(out.value); toast("WhatsApp açıldı. Kulüp grubunu seçip gönder."); };
  document.getElementById("wa-copy").onclick = () => copyText(out.value, "Duyuru metni");
}

/* ---------------- Sayman: WhatsApp aidat / ödeme hatırlatma ---------------- */
async function viewWaDues(v) {
  const [members, charges, dues, payInfo] = await Promise.all([store.listMembers(), store.listCharges(), store.listDues(), store.getSetting("wa_pay").catch(() => null)]);
  const active = members.filter(m => m.status === "active");
  // Yalnızca vadesi geçmiş ya da 15 gün içinde dolacak aidatlar hatırlatılır (ileriki ayların aidatı borç sayılmaz).
  const soon = (() => { const d = new Date(); d.setDate(d.getDate() + 15); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  const dueNow = id => { const d = debtOf(id, charges, dues); const open = d.open.filter(c => !c.due.due_date || c.due.due_date <= soon); return { ...d, open, total: open.reduce((s, c) => s + +c.amount, 0) }; };
  const debtors = active.map(m => ({ m, d: dueNow(m.id) })).filter(x => x.d.total > 0)
    .sort((a, b) => b.d.total - a.d.total || a.m.full_name.localeCompare(b.m.full_name, "tr"));
  const gDues = dues.filter(d => d.due_date); // tarihsiz yeni üye kalemleri grup duyurusuna girmez
  const openDues = gDues.filter(d => charges.some(c => c.due_id === d.id && !c.paid_at)).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const defDue = openDues.find(d => d.due_date >= today()) || openDues.at(-1) || gDues.at(-1);
  const DEF_PERSONAL = "{ad} selamlar,\n\n{kalemler} için {borc} tutarındaki ödemen henüz bize ulaşmamış görünüyor. Uygun olduğunda aşağıdaki hesaba aktarmanı rica ederim. 🙏\n\n{odeme}\n\nÖdemeyi yaptıysan bu mesajı dikkate alma, teşekkür ederim. 💗";
  const sent = new Set();
  v.innerHTML = header("Aidat hatırlatma", "Aidat ve ödeme hatırlatmalarını WhatsApp'tan gruba ya da kişiye özel gönder.") + roBanner("wa-aidat") + `
  <div class="card">
    <h2>Ödeme bilgisi</h2>
    <label class="f">IBAN ve ödeme açıklaması <small>Grup ve kişiye özel mesajlara eklenir; kulüp genelinde kayıtlıdır</small><textarea id="pay" rows="3" readonly placeholder="IBAN: TR.. .... .... ....\nAlıcı: ...">${esc(payInfo ?? lsGet("ar-wa-pay"))}</textarea></label>
    <div class="row" style="margin-top:10px"><button type="button" class="btn ghost sm" id="pay-edit">Değiştir</button><button type="button" class="btn sm" id="pay-save" hidden>Kaydet</button><button type="button" class="btn ghost sm" id="pay-cancel" hidden>Vazgeç</button></div>
  </div>
  <div class="grid g2 wa-grid">
    <div class="card">
      <h2>Gruba genel hatırlatma</h2>
      ${gDues.length ? `<label class="f">Aidat<select id="gdue">${gDues.map(d => `<option value="${d.id}" ${d.id === defDue?.id ? "selected" : ""}>${esc(d.label)} · ${TL(d.amount)} · son gün ${trDate(d.due_date)}</option>`).join("")}</select></label>
      <textarea id="gtext" rows="11" class="wa-text" style="margin-top:12px" aria-label="Grup mesajı"></textarea>
      <div class="row" style="margin-top:12px"><button type="button" class="btn wa" id="gsend">WhatsApp grubunda paylaş</button><button type="button" class="btn ghost" id="gcopy">Metni kopyala</button></div>
      <p class="muted" style="font-size:.84rem;margin:10px 0 0">Grup mesajında kimsenin adı ya da borcu yazmaz.</p>` : `<p class="muted" style="margin:0">Henüz aidat oluşturulmadı.</p>`}
    </div>
    <div class="card">
      <h2>Kişiye özel mesaj şablonu</h2>
      <p class="muted" style="margin-top:-6px;font-size:.86rem">Kullanılabilir alanlar: {ad}, {borc}, {kalemler}, {odeme}, {imza}</p>
      <textarea id="ptpl" rows="9" class="wa-text" aria-label="Kişiye özel mesaj şablonu">${esc(lsGet("ar-wa-ptpl3", DEF_PERSONAL))}</textarea>
      <div class="row" style="margin-top:8px"><button type="button" class="btn ghost sm" id="preset">Varsayılan şablona dön</button></div>
    </div>
  </div>
  <div class="card"><h2>Hatırlatılacak üyeler <span class="muted" style="font-weight:600">${debtors.length} kişi · toplam ${TL(debtors.reduce((s, x) => s + x.d.total, 0))}</span></h2>
    ${debtors.length ? `<p class="muted" style="margin-top:-6px;font-size:.86rem">Vadesi geçmiş ya da 15 gün içinde dolacak ödenmemiş aidatlar.</p><div class="tbl-wrap"><table><thead><tr><th>Üye</th><th>Ödenmemiş</th><th class="num">Borç</th><th>Telefon</th><th></th></tr></thead><tbody>
    ${debtors.map(({ m, d }) => `<tr><td>${person(m)}</td><td>${d.open.map(c => `<span class="tag ${c.due.due_date < today() ? "bad" : ""}">${esc(c.due.label)}</span>`).join(" ")}</td><td class="num"><b>${TL(d.total)}</b></td>
      <td>${waNumber(m.phone) ? esc(m.phone) : '<span class="tag warn">Telefon yok</span>'}</td>
      <td><button type="button" class="btn wa sm" data-wa="${m.id}" ${waNumber(m.phone) ? "" : "disabled"}>WhatsApp'tan hatırlat</button></td></tr>`).join("")}
    </tbody></table></div>` : `<p class="muted" style="margin:0">Herkesin aidatı ödenmiş. 🎉</p>`}
  </div>`;
  const pay = document.getElementById("pay"), ptpl = document.getElementById("ptpl");
  const roWa = !can(me, "wa-aidat", "edit");
  pay.oninput = () => gfill();
  // Ödeme bilgisi kilitli durur; "Değiştir" ile düzenlenir, "Kaydet" ile herkes için güncellenir.
  {
    const ed = document.getElementById("pay-edit"), sv = document.getElementById("pay-save"), cn = document.getElementById("pay-cancel");
    let before = pay.value;
    const mode = on => { pay.readOnly = !on; ed.hidden = on; sv.hidden = !on; cn.hidden = !on; if (on) pay.focus(); };
    ed.onclick = () => { before = pay.value; mode(true); };
    cn.onclick = () => { pay.value = before; mode(false); gfill(); };
    sv.onclick = async () => {
      sv.disabled = true;
      try { await store.setSetting("wa_pay", pay.value.trim()); before = pay.value; mode(false); toast("Ödeme bilgisi kaydedildi.", "ok"); }
      catch (e) { toast(esc(e.message), "bad"); }
      finally { sv.disabled = false; }
    };
    if (roWa) ed.hidden = true;
  }
  ptpl.oninput = () => lsSet("ar-wa-ptpl3", ptpl.value);
  document.getElementById("preset").onclick = () => { ptpl.value = DEF_PERSONAL; lsSet("ar-wa-ptpl3", DEF_PERSONAL); };
  const gsel = document.getElementById("gdue"), gtext = document.getElementById("gtext");
  function gfill() {
    if (!gsel) return;
    const d = dues.find(x => x.id === gsel.value);
    // Kulübün sabit aidat hatırlatma şablonu: yalnızca taksit numarası, son gün ve tutar aidattan gelir.
    const no = (d.label.match(/(\d+)\s*\./) || [])[1];
    const what = no ? `${no}. taksit` : d.label;
    gtext.value = [
      "Sevgili Anıttepe Ailesi,", "",
      `${what} ödemeleri için son tarih ${longDate(d.due_date)} günüdür. ${Math.round(+d.amount)}₺ tutarındaki ödemeyi belirtilen hesaba aktarmanız önemle rica olur.`, "",
      ...(pay.value.trim() ? [pay.value.trim(), ""] : []),
      "En derin Rotaractor sevgi ve saygılarımızla,", "",
      "Rtc. Umut Ekin Akkuş",
      "Ankara Anıttepe Rotaract Kulübü",
      "2026-27 Dönem Saymanı",
    ].join("\n");
  }
  if (gsel) {
    gsel.onchange = gfill; gfill();
    document.getElementById("gsend").onclick = () => { waOpen(gtext.value); toast("WhatsApp açıldı. Kulüp grubunu seçip gönder."); };
    document.getElementById("gcopy").onclick = () => copyText(gtext.value, "Hatırlatma metni");
  }
  if (roWa) { lockView(v); return; }
  v.querySelectorAll("[data-wa]").forEach(b => b.onclick = () => {
    const { m, d } = debtors.find(x => x.m.id === b.dataset.wa);
    const text = ptpl.value
      .replaceAll("{ad}", m.full_name.split(" ")[0])
      .replaceAll("{borc}", TL(d.total))
      .replaceAll("{kalemler}", (() => { const ns = d.open.map(c => (c.due.label.match(/^(\d+)\.\s*taksit/) || [])[1]); if (ns.every(Boolean)) { const s = ns.map(n => n + "."); return (s.length > 1 ? s.slice(0, -1).join(", ") + " ve " + s.at(-1) : s[0]) + " taksit"; } return d.open.map(c => c.due.label).join(", "); })())
      .replaceAll("{odeme}", pay.value.trim())
      .replaceAll("{imza}", "Rtc. Umut Ekin Akkuş"+String.fromCharCode(10)+"Ankara Anıttepe Rotaract Kulübü"+String.fromCharCode(10)+"2026-27 Dönem Saymanı")
      .replace(/\n{3,}/g, "\n\n");
    waOpen(text, waNumber(m.phone));
    sent.add(m.id); b.textContent = "Tekrar gönder"; b.classList.add("ghost");
    toast(`${esc(m.full_name)} için WhatsApp açıldı. Gönder'e bas.`);
  });
}

/* ---------------------------- Fotoğraf arşivi ---------------------------- */
const ALBUM_TYPES = { toplanti: ["Toplantılar", "Toplantı"], ocakbasi: ["Ocakbaşları", "Ocakbaşı"], proje: ["Projeler", "Proje"], etkinlik: ["Etkinlik ve organizasyonlar", "Etkinlik / organizasyon"], diger: ["Diğer", "Diğer"] };
const uploadLink = id => `${location.origin}${location.pathname}${location.search}#yukle/${id}`;
const albumHref = a => `#arsiv/${a.type}/${a.id}`;
// Görevi olan herkes (YK ya da komite) klasörleri yönetir: ad/tarih/tür değiştirir, siler.
const canManageAlbums = () => can(me, "arsiv-yonetim", "edit") || hasAnyRole(me);
// Fotoğraf (ve içindekilerle klasör) silme: HİTK, Başkan, Sekreter; diğerleri yalnızca kendi yüklediğini siler
const canDeletePhotos = () => ["pr", "baskan", "sekreter"].some(r => hasRole(me, r));
const crumbs = list => `<nav class="crumbs" aria-label="Konum">${list.map(([href, label], i) => i < list.length - 1 ? `<a href="${href}">${esc(label)}</a><span aria-hidden="true">›</span>` : `<span aria-current="page">${esc(label)}</span>`).join("")}</nav>`;
const shareLinkBox = a => `<div class="linkbox">
    <label class="f">Yükleme linki<input type="text" readonly value="${esc(uploadLink(a.id))}" id="ul-${a.id}"></label>
    <div class="row"><button type="button" class="btn sm" data-copy="${a.id}">Linki kopyala</button><button type="button" class="btn wa sm" data-wash="${a.id}">WhatsApp'ta paylaş</button><a class="btn ghost sm" href="#yukle/${a.id}">Yükleme sayfasını aç</a></div>
  </div>`;
function bindShare(root, albums) {
  root.querySelectorAll("[data-copy]").forEach(b => b.onclick = () => copyText(uploadLink(b.dataset.copy), "Yükleme linki"));
  root.querySelectorAll("[data-wash]").forEach(b => b.onclick = () => {
    const a = albums.find(x => x.id === b.dataset.wash);
    waOpen(`📸 *${a.name}* (${trDate(a.date)}) fotoğraflarını arşivimize yükleyelim!\n\nÜye hesabınla giriş yapıp telefonundan fotoğrafları seçmen yeterli:\n${uploadLink(a.id)}`);
  });
}

// Üye ve misafir fotoğrafları: profil fotoğraflarından canlı oluşur (kopya tutulmaz). Biri profil
// fotoğrafını değiştirince burada da hemen değişir. İndirilen dosyanın adı kişinin adıdır.
const PEOPLE_DIR = "kisiler";
// Klasör kapakları: fotoğrafı olmayan klasörde türüne özel renkli kapak, kişi klasörlerinde yüz kolajı
const COVER_ICONS = {
  toplanti: '<path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 20a6 6 0 0 1 12 0M10 20a6 6 0 0 1 12 0"/>',
  ocakbasi: '<path d="M12 3c1 3 4 4.5 4 8.5a4 4 0 0 1-8 0c0-1.6.7-2.8 1.6-3.8.2 1.3.9 2.2 1.9 2.6C11 8 11 5.5 12 3Z"/><path d="M5 21h14M7 18l10 3M17 18 7 21"/>',
  proje: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>',
  etkinlik: '<path d="m12 3 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9Z"/>',
  diger: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  kisiler: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0"/>',
};
const typeCover = (k, note = "") => `<div class="fcov fcov-${COVER_ICONS[k] ? k : "diger"}"><svg viewBox="0 0 24 24" aria-hidden="true">${COVER_ICONS[k] || COVER_ICONS.diger}</svg>${note ? `<span>${esc(note)}</span>` : ""}</div>`;
const mosaicCover = list => { const pics = list.filter(p => p.photo_url).slice(0, 4); const n = pics.length >= 4 ? 4 : pics.length >= 2 ? 2 : 1;
  return `<div class="fmos fmos-${n}">${pics.slice(0, n).map(p => `<img src="${esc(p.photo_url)}" alt="" loading="lazy">`).join("")}</div>`; };
const fileSafe = s => String(s || "foto").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
async function peoplePhotos() {
  // Misafirlerin yalnızca adı ve fotoğrafı herkese açık (guest_photos)
  const [members, guests] = await Promise.all([store.listMembers().catch(() => []), (store.listGuestPhotos ? store.listGuestPhotos() : Promise.resolve([])).catch(() => [])]);
  const has = p => p.photo_url && /^https?:|^\.\.\/|^data:/.test(p.photo_url);
  const by = (a, b) => a.full_name.localeCompare(b.full_name, "tr");
  return {
    uyeler: members.filter(m => m.status !== "passive" && has(m)).sort(by),
    misafirler: guests.filter(has).sort(by),
    guestAccess: true,
  };
}
async function downloadAs(url, name) {
  try {
    const blob = await (await fetch(url)).blob();
    const ext = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${fileSafe(name)}.${ext}` });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch { window.open(url, "_blank", "noopener"); }
}
async function viewPeopleArchive(v, sub) {
  const P = await peoplePhotos();
  const SUBS = [["uyeler", "Üyeler"], ...(P.guestAccess ? [["misafirler", "Misafirler"]] : [])];
  if (!sub || !SUBS.some(([k]) => k === sub)) {
    v.innerHTML = crumbs([["#arsiv", "Fotoğraf arşivi"], ["", "Üye ve misafir fotoğrafları"]]) +
      header("Üye ve misafir fotoğrafları", "Profil fotoğraflarından kendiliğinden oluşur; biri fotoğrafını değiştirince burada da güncellenir.") +
      `<div class="folder-grid">${SUBS.map(([k, label]) => { const list = P[k]; return `<a class="folder" href="#arsiv/${PEOPLE_DIR}/${k}">
        <div class="cover"><img src="../assets/arsiv/${k}.svg" alt="" loading="lazy"></div>
        <div class="meta"><b>${label}</b><span>${list.length} fotoğraf</span></div></a>`; }).join("")}</div>`;
    return;
  }
  const label = SUBS.find(([k]) => k === sub)[1], list = P[sub];
  v.innerHTML = crumbs([["#arsiv", "Fotoğraf arşivi"], [`#arsiv/${PEOPLE_DIR}`, "Üye ve misafir fotoğrafları"], ["", label]]) +
    header(label, `${list.length} fotoğraf · dosya adları kişinin adıyla`, list.length ? `<button type="button" class="btn ghost" id="pp-all">Tümünü indir</button>` : "") +
    (list.length ? `<div class="photo-grid people-grid">${list.map((p, i) => `<figure class="pp-item"><button type="button" class="ph" data-i="${i}" aria-label="${esc(p.full_name)} fotoğrafını büyüt"><img src="${esc(p.photo_url)}" alt="${esc(p.full_name)}" loading="lazy"></button>
      <figcaption><b>${esc(p.full_name)}</b><button type="button" class="btn ghost sm" data-dl="${i}">İndir</button></figcaption></figure>`).join("")}</div>`
      : `<div class="card"><p class="muted" style="margin:0">Bu klasörde henüz fotoğraf yok. Profil fotoğrafı eklenince burada görünür.</p></div>`) +
    `<dialog id="lb" class="lightbox"></dialog>`;
  v.querySelectorAll("[data-dl]").forEach(b => b.onclick = () => { const p = list[+b.dataset.dl]; downloadAs(p.photo_url, p.full_name); });
  const all = document.getElementById("pp-all");
  if (all) all.onclick = async () => { all.disabled = true; for (const p of list) { await downloadAs(p.photo_url, p.full_name); await new Promise(r => setTimeout(r, 350)); } all.disabled = false; };
  const lb = document.getElementById("lb"); let cur = 0;
  const show = i => {
    cur = (i + list.length) % list.length; const p = list[cur];
    lb.innerHTML = `<div class="lb-top"><span>${cur + 1} / ${list.length} · ${esc(p.full_name)}</span><div class="spacer"></div>
      <button type="button" class="btn ghost sm" id="lb-dl">İndir</button><button type="button" class="btn ghost sm" id="lb-x" aria-label="Kapat">Kapat</button></div>
      <div class="lb-body"><button type="button" class="lb-nav" id="lb-prev" aria-label="Önceki">‹</button><img src="${esc(p.photo_url)}" alt="${esc(p.full_name)}"><button type="button" class="lb-nav" id="lb-next" aria-label="Sonraki">›</button></div>`;
    lb.querySelector("#lb-x").onclick = () => lb.close();
    const lbd = lb.querySelector("#lb-dl"); if (lbd) lbd.onclick = () => downloadAs(p.photo_url, p.full_name);
    lb.querySelector("#lb-prev").onclick = () => show(cur - 1);
    lb.querySelector("#lb-next").onclick = () => show(cur + 1);
    if (!lb.open) lb.showModal();
  };
  v.querySelectorAll(".ph").forEach(b => b.onclick = () => show(+b.dataset.i));
}

async function viewArchive(v) {
  const [type, albumId] = route;
  if (type === PEOPLE_DIR) return viewPeopleArchive(v, albumId);
  if (albumId) return viewAlbum(v, albumId);
  const [albums, people] = await Promise.all([store.listAlbums(), peoplePhotos()]);
  const manager = canManageAlbums();

  if (type && ALBUM_TYPES[type]) {
    const list = albums.filter(a => a.type === type).sort((a, b) => b.date.localeCompare(a.date));
    v.innerHTML = crumbs([["#arsiv", "Fotoğraf arşivi"], ["", ALBUM_TYPES[type][0]]]) + header(ALBUM_TYPES[type][0], `${list.length} etkinlik · ${list.reduce((s, a) => s + a.photo_count, 0)} fotoğraf`) +
      (list.length ? `<div class="album-grid">${list.map(a => `<div class="album-item"><a class="album-card" href="${albumHref(a)}">
        <div class="cover">${a.cover_url ? `<img src="${esc(a.cover_url)}" alt="" loading="lazy">` : typeCover(a.type, "Henüz fotoğraf yok")}</div>
        <div class="meta"><b>${esc(a.name)}</b><span>${trDate(a.date)} · ${a.photo_count} fotoğraf</span></div></a>${manager ? `<div class="album-acts"><button type="button" class="btn ghost sm" data-aedit="${a.id}" aria-label="${esc(a.name)} klasörünü düzenle">Düzenle</button>${canDeletePhotos() ? `<button type="button" class="btn ghost sm danger-t" data-adel="${a.id}" aria-label="${esc(a.name)} klasörünü sil">Sil</button>` : ""}</div>` : ""}</div>`).join("")}</div><dialog id="adlg"></dialog>`
        : `<div class="card"><p class="muted" style="margin:0">Bu klasörde henüz etkinlik yok.${manager ? " Fotoğraf arşivi ana sayfasından yükleme linki oluşturabilirsin." : ""}</p></div>`);
    v.querySelectorAll("[data-aedit]").forEach(b => b.onclick = () => editAlbumDialog(list.find(a => a.id === b.dataset.aedit), () => viewArchive(v)));
    v.querySelectorAll("[data-adel]").forEach(b => b.onclick = async () => {
      const a = list.find(x => x.id === b.dataset.adel);
      if (!confirm(`"${a.name}" klasörü ve içindeki ${a.photo_count} fotoğraf kalıcı olarak silinsin mi? Bu geri alınamaz.`)) return;
      try { await store.deleteAlbum(a.id); toast("Klasör silindi."); viewArchive(v); } catch (e) { fail(e); }
    });
    return;
  }

  v.innerHTML = header("Fotoğraf arşivi", "Toplantı, ocakbaşı, proje ve etkinliklerde çekilen fotoğraflar.") +
    (manager ? `<form class="card" id="f-album">
      <h2>Yeni yükleme linki</h2>
      <p class="muted" style="margin-top:-6px;font-size:.88rem">Etkinliği oluştur, linki paylaş. Üyeler giriş yapıp fotoğraflarını telefonlarından doğrudan yükler.</p>
      <div class="grid g3">
        <label class="f">Etkinlik türü<select name="type" required>${Object.entries(ALBUM_TYPES).map(([k, [, one]]) => `<option value="${k}">${one}</option>`).join("")}</select></label>
        <label class="f">Etkinlik adı<input type="text" name="name" required placeholder="ör. Kitap toplama kampanyası"></label>
        <label class="f">Tarih<input type="date" name="date" required value="${today()}"></label>
      </div>
      <div class="row" style="margin-top:14px"><button class="btn">Link oluştur</button></div>
      <div id="newlink"></div>
    </form>` : "") +
    `<div class="folder-grid">${Object.entries(ALBUM_TYPES).map(([k, [label]]) => {
      const list = albums.filter(a => a.type === k), cover = list.find(a => a.cover_url);
      if (k === "diger" && !list.length) return "";
      return `<a class="folder" href="#arsiv/${k}">
        <div class="cover">${cover ? `<img src="${esc(cover.cover_url)}" alt="" loading="lazy">` : typeCover(k)}</div>
        <div class="meta"><b>${label}</b><span>${list.length} etkinlik · ${list.reduce((s, a) => s + a.photo_count, 0)} fotoğraf</span></div></a>`;
    }).join("")}${(() => { const c = people.uyeler[0] || people.misafirler[0]; return `<a class="folder" href="#arsiv/${PEOPLE_DIR}">
        <div class="cover"><img src="../assets/arsiv/kisiler.svg" alt="" loading="lazy"></div>
        <div class="meta"><b>Üye ve misafir fotoğrafları</b><span>2 klasör · ${people.uyeler.length + people.misafirler.length} fotoğraf</span></div></a>`; })()}</div>`;

  const f = document.getElementById("f-album");
  if (f) f.onsubmit = async e => {
    e.preventDefault();
    const btn = f.querySelector("button"); btn.disabled = true;
    try {
      const a = await store.createAlbum({ type: f.type.value, name: f.name.value, date: f.date.value });
      document.getElementById("newlink").innerHTML = `<div class="banner info" style="margin-top:14px"><b>${esc(a.name)}</b> için yükleme linki hazır. Kulüp grubunda paylaşabilirsin.</div>` + shareLinkBox(a);
      bindShare(f, [a]);
      f.name.value = "";
      toast("Yükleme linki oluşturuldu.");
    } catch (er) { fail(er); }
    btn.disabled = false;
  };
}

// Klasör (albüm) adı, tarihi ve türü
function editAlbumDialog(a, done) {
  const dlg = document.getElementById("adlg"); if (!a || !dlg) return;
  dlg.innerHTML = `<form method="dialog"><h2>Klasörü düzenle</h2>
    <div class="grid g2">
      <label class="f">Klasör adı<input type="text" name="name" required value="${esc(a.name)}"></label>
      <label class="f">Tarih<input type="date" name="date" required value="${esc(a.date)}"></label>
      <label class="f">Ana klasör<select name="type">${Object.entries(ALBUM_TYPES).map(([k, [label]]) => `<option value="${k}" ${k === a.type ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    </div>
    <div class="row" style="margin-top:14px"><button class="btn" value="ok">Kaydet</button><button class="btn ghost" value="cancel" formnovalidate>Vazgeç</button></div></form>`;
  dlg.showModal();
  const f = dlg.querySelector("form");
  f.onsubmit = async e => {
    if (e.submitter?.value !== "ok") return;
    e.preventDefault();
    const name = f.name.value.trim(); if (!name) return;
    try { await store.updateAlbum(a.id, { name, date: f.date.value, type: f.type.value }); dlg.close(); toast("Klasör güncellendi."); if (f.type.value !== a.type) location.hash = `#arsiv/${f.type.value}`; else done(); } catch (er) { fail(er); }
  };
}

async function viewAlbum(v, albumId) {
  const album = await store.getAlbum(albumId);
  if (!album) { v.innerHTML = crumbs([["#arsiv", "Fotoğraf arşivi"], ["", "Bulunamadı"]]) + `<div class="card"><p class="muted" style="margin:0">Bu albüm bulunamadı ya da silinmiş.</p></div>`; return; }
  const photos = await store.listPhotos(albumId);
  const manager = canManageAlbums();
  const T = ALBUM_TYPES[album.type] || ALBUM_TYPES.diger;
  v.innerHTML = crumbs([["#arsiv", "Fotoğraf arşivi"], [`#arsiv/${album.type}`, T[0]], ["", album.name]]) +
    header(esc(album.name), `${T[1]} · ${trDate(album.date)} · ${photos.length} fotoğraf`, `<a class="btn" href="#yukle/${album.id}">Fotoğraf yükle</a>`) +
    (manager ? `<details class="card"><summary style="cursor:pointer;font-weight:700">Yükleme linki ve albüm ayarları</summary>${shareLinkBox(album)}
      <div class="row" style="margin-top:14px"><button type="button" class="btn ghost sm" id="editalbum">Adını ve tarihini düzenle</button>${canDeletePhotos() ? `<button type="button" class="btn danger sm" id="delalbum">Albümü ve tüm fotoğrafları sil</button>` : ""}</div></details><dialog id="adlg"></dialog>` : "") +
    (photos.some(p => p.uploaded_by === me.id) ? `<p class="muted" style="font-size:.86rem;margin:4px 0 0">Kendi yüklediğin fotoğrafların köşesinde silme düğmesi var; yanlış yüklediğini oradan kaldırabilirsin.</p>` : "") +
    (photos.length ? `<div class="photo-grid">${photos.map((p, i) => `<div class="ph-wrap"><button type="button" class="ph" data-i="${i}" aria-label="Fotoğraf ${i + 1}${p.uploader ? ", yükleyen " + esc(p.uploader) : ""}"><img src="${esc(p.thumb_url)}" alt="" loading="lazy"></button>${p.uploaded_by === me.id ? `<button type="button" class="ph-del" data-del="${i}" aria-label="Yüklediğin ${i + 1}. fotoğrafı sil" title="Sil">✕</button>` : ""}</div>`).join("")}</div>`
      : `<div class="card"><p class="muted" style="margin:0">Bu albümde henüz fotoğraf yok. İlk yükleyen sen ol.</p></div>`) +
    `<dialog id="lb" class="lightbox"></dialog>`;
  bindShare(v, [album]);
  const ea = document.getElementById("editalbum");
  if (ea) ea.onclick = () => editAlbumDialog(album, () => viewAlbum(v, albumId));
  const del = document.getElementById("delalbum");
  if (del) del.onclick = async () => {
    if (!confirm(`"${album.name}" albümü ve içindeki ${photos.length} fotoğraf kalıcı olarak silinsin mi? Bu geri alınamaz.`)) return;
    try { await store.deleteAlbum(album.id); toast("Albüm silindi."); location.hash = `#arsiv/${album.type}`; } catch (e) { fail(e); }
  };
  const lb = document.getElementById("lb");
  let cur = 0;
  const show = i => {
    cur = (i + photos.length) % photos.length; const p = photos[cur];
    const mine = p.uploaded_by === me.id;
    lb.innerHTML = `<div class="lb-top"><span>${cur + 1} / ${photos.length}${p.uploader ? " · " + esc(p.uploader) : ""}</span><div class="spacer"></div>
      <button type="button" class="btn ghost sm" id="lb-dl">İndir</button><a class="btn ghost sm" href="${esc(p.url)}" target="_blank" rel="noopener">Tam boy aç</a>
      ${mine || canDeletePhotos() ? `<button type="button" class="btn ghost sm" id="lb-del">Sil</button>` : ""}
      <button type="button" class="btn ghost sm" id="lb-x" aria-label="Kapat">Kapat</button></div>
      <div class="lb-body"><button type="button" class="lb-nav" id="lb-prev" aria-label="Önceki">‹</button><img src="${esc(p.url)}" alt="${esc(album.name)} fotoğrafı ${cur + 1}"><button type="button" class="lb-nav" id="lb-next" aria-label="Sonraki">›</button></div>`;
    lb.querySelector("#lb-x").onclick = () => lb.close();
    lb.querySelector("#lb-prev").onclick = () => show(cur - 1);
    lb.querySelector("#lb-next").onclick = () => show(cur + 1);
    lb.querySelector("#lb-dl").onclick = () => downloadAs(p.url, `${album.name} ${cur + 1}`);
    const d = lb.querySelector("#lb-del");
    if (d) d.onclick = async () => { if (!confirm("Bu fotoğraf silinsin mi?")) return; try { await store.deleteAlbumPhoto(p); lb.close(); toast("Fotoğraf silindi."); viewAlbum(v, albumId); } catch (e) { fail(e); } };
    if (!lb.open) lb.showModal();
  };
  lb.addEventListener("keydown", e => { if (e.key === "ArrowLeft") show(cur - 1); if (e.key === "ArrowRight") show(cur + 1); });
  let x0 = null;
  lb.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener("touchend", e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) show(cur + (dx < 0 ? 1 : -1)); x0 = null; });
  v.querySelectorAll(".ph").forEach(b => b.onclick = () => show(+b.dataset.i));
  // Üye yalnızca kendi yüklediği fotoğrafı ızgaradan silebilir
  v.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => {
    const p = photos[+b.dataset.del];
    if (!confirm("Yüklediğin bu fotoğraf silinsin mi?")) return;
    try { await store.deleteAlbumPhoto(p); toast("Fotoğraf silindi."); viewAlbum(v, albumId); } catch (e) { fail(e); }
  });
}

async function viewUpload(v) {
  const [albumId] = route;
  const album = albumId ? await store.getAlbum(albumId) : null;
  if (!album) { v.innerHTML = header("Fotoğraf yükle") + `<div class="card"><p class="muted" style="margin:0">Bu yükleme linki geçersiz ya da albüm silinmiş. Linki paylaşan kişiye sorabilirsin.</p><p style="margin:12px 0 0"><a href="#arsiv">Fotoğraf arşivine git</a></p></div>`; return; }
  const T = ALBUM_TYPES[album.type] || ALBUM_TYPES.diger;
  v.innerHTML = header("Fotoğraf yükle", `${T[1]} · ${esc(album.name)} · ${trDate(album.date)}`) + `
  <div class="card upload-card">
    <label class="drop" id="drop">
      <input type="file" accept="image/*" multiple id="files" class="sr">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M12 4v12M7 9l5-5 5 5"/></svg>
      <b>Fotoğrafları seç</b>
      <span>Telefonundan birden fazla fotoğrafı aynı anda seçebilirsin.</span>
    </label>
    <div id="up-status" class="up-status" aria-live="polite"></div>
    <div class="photo-grid sm" id="up-grid"></div>
    <div class="row" style="margin-top:14px"><a class="btn ghost" href="${albumHref(album)}">Albümü gör</a></div>
  </div>`;
  const input = document.getElementById("files"), status = document.getElementById("up-status"), grid = document.getElementById("up-grid"), drop = document.getElementById("drop");
  let done = 0, failed = 0, total = 0, busy = 0;
  const paint = () => { status.innerHTML = total ? `<div class="bar"><i style="width:${Math.round((done + failed) / total * 100)}%"></i></div><p>${done} / ${total} fotoğraf yüklendi${failed ? ` · <span style="color:var(--bad)">${failed} yüklenemedi</span>` : ""}${done + failed === total ? " · tamamlandı ✓" : "…"}</p>` : ""; };
  const run = async files => {
    const list = [...files].filter(f => f.type.startsWith("image/") || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name));
    if (!list.length) return;
    total += list.length; paint();
    const queue = [...list];
    const worker = async () => {
      while (queue.length) {
        const f = queue.shift(); busy++;
        try {
          const row = await store.uploadAlbumPhoto(album.id, f);
          done++;
          const u = URL.createObjectURL(f); const im = document.createElement("img"); im.src = u; im.alt = ""; im.onload = () => URL.revokeObjectURL(u);
          const c = document.createElement("div"); c.className = "ph-wrap";
          const ph = document.createElement("div"); ph.className = "ph"; ph.appendChild(im); c.appendChild(ph);
          // Yanlış yüklenen fotoğraf hemen geri alınabilir
          const x = document.createElement("button"); x.type = "button"; x.className = "ph-del"; x.textContent = "✕"; x.title = "Sil"; x.setAttribute("aria-label", "Bu fotoğrafı sil");
          x.onclick = async () => {
            if (!confirm("Bu fotoğraf silinsin mi?")) return;
            try { await store.deleteAlbumPhoto(row); c.remove(); done--; total--; paint(); toast("Fotoğraf silindi."); } catch (e) { fail(e); }
          };
          c.appendChild(x); grid.prepend(c);
        } catch (e) { failed++; console.error(e); if (failed === 1) toast(`Bir fotoğraf yüklenemedi: ${esc(e.message)}`, "bad"); }
        busy--; paint();
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (!busy && done + failed === total) toast(`${done} fotoğraf "${esc(album.name)}" albümüne eklendi.`);
  };
  input.onchange = () => { run(input.files); input.value = ""; };
  drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); run(e.dataTransfer.files); });
}

/* ------------------------------- Bağışlar ------------------------------- */
const COMMITTEES = ["Hizmet Projeleri", "Üyelik ve Üyeliği Geliştirme", "Uluslararası Hizmetler", "Halkla İlişkiler ve Tanıtım", "Kulüp Hizmetleri", "Afet", "Meslek Hizmetleri", "Interact", "Hobi", "Diğer"];
async function viewDonations(v) {
  const ro = !can(me, "bagis", "edit");
  const list = await store.listDonations();
  const total = list.reduce((s, d) => s + +d.amount, 0);
  const pending = list.filter(d => !d.district_form_at).length;
  const byFund = {}; list.forEach(d => { const k = d.fund || "Belirtilmedi"; byFund[k] = (byFund[k] || 0) + +d.amount; });
  v.innerHTML = header("Bağışlar", "Rotary Vakfı ve benzeri fonlara yapılan bağışlar; kim adına, ne kadar ve bölge formunun girilip girilmediği.") + roBanner("bagis") + `
  <div class="stats">
    <div class="stat hl"><span>Toplam bağış</span><b>${TL(total)}</b></div>
    <div class="stat"><span>Bağış sayısı</span><b>${list.length}</b></div>
    <div class="stat"><span>Bölge formu bekleyen</span><b>${pending}</b></div>
    <div class="stat"><span>Bölge formu girilen</span><b>${list.length - pending}</b></div>
  </div>
  <div class="card"><p class="muted" style="margin:0;font-size:.9rem">Kulüp kasasına <b>Gider → Bağış – (fon adı)</b> kaleminde bir hareket eklendiğinde bağış bu listeye kendiliğinden düşer. Fon kalemden gelir; kimin adına yapıldığını kasaya girerken ya da buradan düzenleyebilirsin.</p></div>
  ${Object.keys(byFund).length ? `<div class="card"><h2>Fonlara göre</h2>${Object.entries(byFund).sort((a, b) => b[1] - a[1]).map(([k, a]) => `<div style="margin-bottom:10px"><div class="row" style="font-size:.9rem"><span>${esc(k)}</span><div class="spacer"></div><b>${TL(a)}</b></div><div class="bar"><i style="width:${a / Math.max(...Object.values(byFund)) * 100}%"></i></div></div>`).join("")}</div>` : ""}
  <div class="card"><h2>Bağış listesi</h2>
    ${list.length ? `<div class="tbl-wrap"><table><thead><tr><th>Tarih</th><th>Fon</th><th>Kim adına</th><th class="num">Tutar</th><th>Bölge formu girildi</th></tr></thead><tbody>
    ${list.map(d => `<tr data-id="${d.id}">
      <td>${trDate(d.date)}</td>
      <td>${ro ? esc(d.fund || "–") : `<select data-f="fund" aria-label="Fon"><option value="">Seç…</option>${FUNDS.map(f => `<option ${d.fund === f ? "selected" : ""}>${f}</option>`).join("")}${d.fund && !FUNDS.includes(d.fund) ? `<option selected>${esc(d.fund)}</option>` : ""}</select>`}</td>
      <td>${ro ? esc(d.on_behalf || "–") : `<input type="text" data-f="on_behalf" value="${esc(d.on_behalf || "")}" placeholder="ör. Kulüp adına / Ad Soyad" aria-label="Kim adına">`}</td>
      <td class="num"><b>${TL(d.amount)}</b>${d.note ? `<br><small class="muted">${esc(d.note)}</small>` : ""}</td>
      <td><label class="check" style="margin:0"><input type="checkbox" data-form ${d.district_form_at ? "checked" : ""} ${ro ? "disabled" : ""}> ${d.district_form_at ? (ro ? `<span>${trDate(d.district_form_at)}</span>` : "") : '<span class="muted">Girilmedi</span>'}</label>${d.district_form_at && !ro ? `<input type="date" data-fd value="${d.district_form_at}" aria-label="Bölge formunun girildiği tarih" style="margin-top:6px">` : ""}</td>
    </tr>`).join("")}</tbody></table></div>` : `<p class="muted" style="margin:0">Henüz bağış yok. Kulüp kasasına "Bağış – …" kaleminde gider eklendiğinde burada görünür.</p>`}
  </div>`;
  if (ro) return;
  const save = async (id, patch, msg) => { try { await store.updateDonation(id, patch); if (msg) toast(msg); viewDonations(v); } catch (e) { fail(e); } };
  v.querySelectorAll("tr[data-id]").forEach(tr => {
    const id = tr.dataset.id;
    tr.querySelector('[data-f="fund"]').onchange = e => save(id, { fund: e.target.value || null }, "Fon kaydedildi.");
    const ob = tr.querySelector('[data-f="on_behalf"]'); ob.onchange = () => save(id, { on_behalf: ob.value.trim() || null }, "Kaydedildi.");
    const fd = tr.querySelector("[data-fd]"); if (fd) fd.onchange = () => fd.value && save(id, { district_form_at: fd.value }, "Tarih kaydedildi.");
    tr.querySelector("[data-form]").onchange = e => save(id, { district_form_at: e.target.checked ? today() : null }, e.target.checked ? "Bölge formu girildi olarak işaretlendi." : "İşaret kaldırıldı.");
  });
}

/* ----------------------------- Proje formları ----------------------------- */
let pfFilter = "hepsi", pfCom = "";
async function viewProjectForms(v) {
  const ro = !can(me, "proje-form", "edit");
  const all = await store.listProjects();
  // Yapılan projeler: tarihi gelmiş ya da proje formu girilmiş olanlar
  const done = all.filter(p => p.status !== "iptal" && (p.form_submitted_at || (p.date && p.date <= today())))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const withForm = done.filter(p => p.form_submitted_at);
  const comOf = p => p.committee || "Belirtilmedi";
  const byCom = {};
  done.forEach(p => { const k = comOf(p); byCom[k] ||= { done: 0, form: 0 }; byCom[k].done++; if (p.form_submitted_at) byCom[k].form++; });
  const shown = done.filter(p => (!pfCom || comOf(p) === pfCom) && (pfFilter === "hepsi" || (pfFilter === "girildi" ? p.form_submitted_at : !p.form_submitted_at)));
  const comOptions = [...COMMITTEES, ...(byCom["Belirtilmedi"] ? ["Belirtilmedi"] : [])];
  v.innerHTML = header("Proje formları", "Yapılan projeler, hangi komiteden yapıldığı ve bölgeye proje formunun girildiği tarih.", ro ? "" : `<button class="btn" id="pf-add">Proje ekle</button>`) + roBanner("proje-form") + `
  <div class="stats">
    <div class="stat hl"><span>Yapılan proje</span><b>${done.length}</b></div>
    <div class="stat"><span>Proje formu girilen</span><b>${withForm.length}</b></div>
    <div class="stat"><span>Form bekleyen</span><b>${done.length - withForm.length}</b></div>
    <div class="stat"><span>Proje yapan komite</span><b>${Object.keys(byCom).filter(k => k !== "Belirtilmedi").length}</b></div>
  </div>
  <div class="card"><h2>Komitelere göre</h2>
    <p class="muted" style="margin:-6px 0 10px;font-size:.88rem">Bir komiteye tıklayınca aşağıdaki liste o komiteye göre süzülür.</p>
    ${Object.keys(byCom).length ? `<div class="tbl-wrap"><table><thead><tr><th>Komite</th><th class="num">Yapılan proje</th><th class="num">Proje formu girilen</th><th class="num">Form bekleyen</th><th>Oran</th></tr></thead><tbody>
    ${Object.entries(byCom).sort((a, b) => b[1].done - a[1].done).map(([k, c]) => `<tr class="pf-com ${pfCom === k ? "sel" : ""}" data-com="${esc(k)}" tabindex="0" role="button" aria-pressed="${pfCom === k}"><td><b>${esc(k)}</b></td><td class="num">${c.done}</td><td class="num">${c.form}</td><td class="num">${c.done - c.form}</td><td><div class="row" style="flex-wrap:nowrap"><div class="bar" style="flex:1"><i style="width:${c.form / c.done * 100}%"></i></div><b style="min-width:44px;text-align:right">${pct(c.form / c.done)}</b></div></td></tr>`).join("")}
    </tbody></table></div>` : `<p class="muted" style="margin:0">Henüz proje yok.${ro ? "" : ' "Proje ekle" ile ilkini gir.'}</p>`}
  </div>
  <div class="card">
    <div class="row" style="margin-bottom:12px;align-items:flex-end"><h2 style="margin:0">Projeler</h2><div class="spacer"></div>
      <label class="f" style="min-width:220px">Komite<select id="pf-com"><option value="">Tüm komiteler</option>${comOptions.map(c => `<option ${pfCom === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
      <div class="seg" role="group" aria-label="Proje formu durumu" style="margin-bottom:4px">${[["hepsi", "Hepsi"], ["girildi", "Form girilen"], ["bekleyen", "Form bekleyen"]].map(([k, l]) => `<button type="button" data-pf="${k}" aria-pressed="${pfFilter === k}">${l}</button>`).join("")}</div>
    </div>
    <p class="muted" style="margin:-4px 0 12px;font-size:.88rem">${shown.length} proje gösteriliyor${pfCom ? ` · ${esc(pfCom)}` : ""}. Hizmet projeleri sayfasında tarihi gelen projeler de buraya kendiliğinden düşer.</p>
    ${shown.length ? `<div class="tbl-wrap"><table><thead><tr><th>Proje</th><th>Komite</th><th>Proje tarihi</th><th>Proje formu girildi</th>${ro ? "" : "<th></th>"}</tr></thead><tbody>
    ${shown.map(p => `<tr data-id="${p.id}">
      <td><b>${esc(p.title)}</b>${p.owner ? `<br><small class="muted">${esc(p.owner)}</small>` : ""}</td>
      <td>${p.committee ? esc(p.committee) : '<span class="muted">Belirtilmedi</span>'}</td>
      <td>${p.date ? trDate(p.date) : "–"}</td>
      <td>${p.form_submitted_at ? `<span class="tag ok">${trDate(p.form_submitted_at)}</span>` : (ro ? '<span class="muted">Girilmedi</span>' : '<button type="button" class="btn ghost sm" data-today>Bugün girildi</button>')}</td>
      ${ro ? "" : '<td><button type="button" class="btn ghost sm" data-edit>Düzenle</button></td>'}
    </tr>`).join("")}</tbody></table></div>` : '<p class="muted" style="margin:0">Bu filtrede proje yok.</p>'}
  </div>
  <dialog id="dlg"></dialog>`;

  const rerender = () => viewProjectForms(v);
  v.querySelectorAll("[data-pf]").forEach(b => b.onclick = () => { pfFilter = b.dataset.pf; rerender(); });
  document.getElementById("pf-com").onchange = e => { pfCom = e.target.value; rerender(); };
  v.querySelectorAll("tr.pf-com").forEach(tr => {
    const pick = () => { pfCom = pfCom === tr.dataset.com ? "" : tr.dataset.com; rerender(); };
    tr.onclick = pick; tr.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } };
  });
  if (ro) return;
  document.getElementById("pf-add").onclick = () => projectFormDialog(null, rerender);
  v.querySelectorAll("tr[data-id]").forEach(tr => {
    const p = done.find(x => x.id === tr.dataset.id);
    tr.querySelector("[data-edit]").onclick = () => projectFormDialog(p, rerender);
    const t = tr.querySelector("[data-today]");
    if (t) t.onclick = async () => { try { await store.updateProjectForm(p.id, { form_submitted_at: today() }); toast("Proje formu bugün girildi olarak kaydedildi."); rerender(); } catch (e) { fail(e); } };
  });
}
// Proje ekle / düzenle: proje adı, komite, proje tarihi, proje formunun girildiği tarih
function projectFormDialog(p, after) {
  const isNew = !p;
  p ||= { title: "", committee: pfCom && pfCom !== "Belirtilmedi" ? pfCom : "", date: today(), form_submitted_at: "" };
  const dlg = document.getElementById("dlg");
  dlg.innerHTML = `<form method="dialog" id="f-pf">
    <h2>${isNew ? "Proje ekle" : "Projeyi düzenle"}</h2>
    <label class="f">Proje adı<input type="text" name="title" value="${esc(p.title)}" required></label>
    <div class="grid g2">
      <label class="f">Hangi komiteden<select name="committee" required><option value="">Seç…</option>${COMMITTEES.map(c => `<option ${p.committee === c ? "selected" : ""}>${c}</option>`).join("")}</select></label>
      <label class="f">Proje hangi tarihte yapıldı<input type="date" name="date" value="${esc(p.date || "")}" required></label>
      <label class="f">Proje formu hangi tarihte girildi <small>Girilmediyse boş bırak</small><input type="date" name="form_submitted_at" value="${esc(p.form_submitted_at || "")}"></label>
    </div>
    <p class="err" id="pf-err" role="alert" hidden></p>
    <div class="row"><button class="btn" value="save">Kaydet</button><button class="btn ghost" value="cancel" formnovalidate>Vazgeç</button></div>
  </form>`;
  if (!dlg.open) dlg.showModal();
  dlg.querySelector("form").onsubmit = async e => {
    if (e.submitter?.value !== "save") return;
    e.preventDefault();
    const fd = new FormData(e.target), d = Object.fromEntries(fd);
    const err = document.getElementById("pf-err");
    if (!d.title.trim() || !d.committee || !d.date) { err.textContent = "Proje adı, komite ve proje tarihi zorunlu."; err.hidden = false; return; }
    if (d.form_submitted_at && d.form_submitted_at < d.date) { err.textContent = "Proje formu, projeden önceki bir tarihte girilmiş olamaz."; err.hidden = false; return; }
    const row = { title: d.title.trim(), committee: d.committee, date: d.date, form_submitted_at: d.form_submitted_at || null };
    try {
      if (isNew) await store.createProjectForm(row); else await store.updateProjectForm(p.id, row);
      dlg.close(); toast(isNew ? "Proje eklendi." : "Proje güncellendi."); after();
    } catch (er) { err.textContent = er.message; err.hidden = false; }
  };
}

boot();
