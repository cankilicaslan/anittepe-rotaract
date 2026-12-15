// Gelecek dönem planı ekranları: yapılacaklar, yıllık plan, proje fikirleri, parti.
// Yalnızca planlayıcı (asbaşkan ve site sahibi) görür. İçerik veritabanındadır (term_plan_items, projects.plan_meta).
const PLAN_MONTHS = ["2027-07", "2027-08", "2027-09", "2027-10", "2027-11", "2027-12", "2028-01", "2028-02", "2028-03", "2028-04", "2028-05", "2028-06"];
const GUN = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
const KINDS = { hizmet: "Hizmet projesi", etkinlik: "Etkinlik", ocakbasi: "Ocakbaşı", diger: "Diğer" };

// Proje tarihinin durumu: "belli" | "secim" (birden çok seçenek) | "soru" (kesinleşmedi) | "ay" (yalnızca ay) | "yok"
export function dateState(p) {
  const m = p.plan_meta || {};
  if (p.date && m.alt?.length > 1 && m.alt.some(a => a.d === p.date)) return "secim";
  if (p.date) return m.soru ? "soru" : "belli";
  return m.ay ? "ay" : "yok";
}
export const projMonth = p => p.date ? p.date.slice(0, 7) : p.plan_meta?.ay || null;
export const projEnd = p => p.date && p.plan_meta?.end > p.date ? p.plan_meta.end : null;
// Seçilen tarih kesinleşir: seçenekler kalkar, çok günlükse bitiş tarihi yazılır.
export function chooseDate(p, alt) {
  const { alt: _a, soru: _s, end: _e, ...rest } = p.plan_meta || {};
  return { id: p.id, date: alt.d, plan_meta: alt.e ? { ...rest, end: alt.e } : rest };
}
// Tarih değişince eski seçenekler, "kesinleşmedi" işareti ve bitiş tarihi geçersizdir.
export function metaForDate(p, date) {
  if (!p.plan_meta || (date || null) === (p.date || null)) return p.plan_meta ?? null;
  const { alt: _a, soru: _s, end: _e, ...rest } = p.plan_meta;
  return rest;
}
export const progress = list => ({ done: list.filter(i => i.done).length, all: list.length });
// Renk paletindeki Türkçe renk adları → örnek renk
const RENK = { siyah: "#1b1b1b", altın: "#c9a227", gold: "#c9a227", beyaz: "#ffffff", mavi: "#2f6fd0", turkuaz: "#2ab7b7", sarı: "#f4cf3a", pembe: "#f08bb4", lacivert: "#1c2a52", bordo: "#6d1430", krem: "#f3e8d2", turuncu: "#f08a24", gümüş: "#b9bec6", "denim mavisi": "#48698f", fuşya: "#d4218a", mor: "#7442a8", yeşil: "#2f8f5b", kırmızı: "#cf2a2a" };
export const palette = s => String(s || "").split(",").map(x => x.trim()).filter(Boolean).map(ad => ({ ad, renk: RENK[ad.toLocaleLowerCase("tr")] || null }));

// Özel gün fikrinin türü: story (sarı) ya da proje/etkinlik (yeşil)
export const ideaKind = note => !note ? "" : /story/i.test(note) ? "story" : "proje";

const UI = { gorev: "hepsi", yil: "hepsi", odak: "", fikir: "hepsi" };

export function termPlanViews(cx) {
  const { esc, header, toast, fail, MONTHS } = cx;
  const day = iso => new Date(iso + "T12:00:00");
  const dShort = iso => { const d = day(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
  const dLong = iso => `${dShort(iso)} ${iso.slice(0, 4)} ${GUN[day(iso).getDay()]}`;
  const range = (a, b) => !b ? dShort(a) : a.slice(0, 7) === b.slice(0, 7) ? `${day(a).getDate()}-${dShort(b)}` : `${dShort(a)} - ${dShort(b)}`;
  const monthName = ym => `${MONTHS[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`;
  const seg = (name, opts, cur, label) => `<div class="seg" role="group" aria-label="${label}">${opts.map(([k, l]) => `<button type="button" data-seg="${name}" data-k="${k}" aria-pressed="${cur === k}">${l}</button>`).join("")}</div>`;
  const onSeg = (v, name, cb) => v.querySelectorAll(`[data-seg="${name}"]`).forEach(b => b.onclick = () => cb(b.dataset.k));
  const bar = (done, all, label) => `<div class="bar" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="${all}" aria-valuenow="${done}"><i style="width:${all ? (done / all) * 100 : 0}%"></i></div>`;
  const pencil = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/></svg>`;
  // Süzgeç sonrası ekran yeniden kurulur; klavye odağı aynı düğmeye döner.
  const refocus = (v, attr, val) => [...v.querySelectorAll(`[${attr}]`)].find(b => b.getAttribute(attr) === val && (attr !== "data-k" || b.dataset.seg))?.focus({ preventScroll: true });
  const nullable = s => String(s || "").trim() || null;

  // Ortak pencere. act(deger, FormData) true dönerse (ya da hata vermezse) kapanır ve ekran yenilenir.
  function dialog(v, html, act, again) {
    let dlg = v.querySelector("#tp-dlg");
    if (!dlg) { dlg = document.createElement("dialog"); dlg.id = "tp-dlg"; v.appendChild(dlg); }
    dlg.innerHTML = `<form method="dialog">${html}</form>`;
    const f = dlg.querySelector("form");
    f.onsubmit = async e => {
      const a = e.submitter?.value;
      if (!a || a === "kapat") return;
      e.preventDefault();
      const btns = [...f.querySelectorAll("button")]; btns.forEach(b => b.disabled = true);
      try { if (await act(a, new FormData(f), e.submitter) === false) { btns.forEach(b => b.disabled = false); return; } dlg.close(); await again(v); }
      catch (er) { btns.forEach(b => b.disabled = false); fail(er); }
    };
    if (!dlg.open) dlg.showModal();
    return dlg;
  }

  /* ------------------------------ Yapılacaklar ------------------------------ */
  async function tasks(v) {
    const list = await cx.store.listPlanItems("gorev");
    const groups = [...new Set(list.map(i => i.grp || "Diğer"))];
    const shown = i => UI.gorev === "hepsi" || (UI.gorev === "biten") === i.done;
    const row = i => `<li class="tp-task${i.done ? " done" : ""}" data-row="${i.id}"${shown(i) ? "" : " hidden"}>
      <label><input type="checkbox" data-tick="${i.id}"${i.done ? " checked" : ""}><span><b>${esc(i.title)}</b>${i.d1 || i.note ? `<small>${[i.d1 ? "Son tarih: " + dLong(i.d1) : "", esc(i.note || "")].filter(Boolean).join(" · ")}</small>` : ""}</span></label>
      ${/^#[\w/-]+$/.test(i.data?.link || "") ? `<a class="tp-link" href="${esc(i.data.link)}" aria-label="${esc(i.title)}: panelde aç">Panelde aç</a>` : ""}
      <button type="button" class="tp-ic" data-edit="${i.id}" aria-label="${esc(i.title)}: düzenle">${pencil}</button></li>`;
    v.innerHTML = header("Yapılacaklar", "2027-2028 dönemine hazırlık listesi. İşaretledikçe kaydedilir.", `<button class="btn" id="tp-add">Madde ekle</button>`) + `
      <div class="card tp-sum"><div><b id="tp-n"></b><span class="muted" id="tp-left"></span></div><div id="tp-bar"></div>
        ${seg("gorev", [["hepsi", "Hepsi"], ["kalan", "Kalan"], ["biten", "Biten"]], UI.gorev, "Maddeleri süz")}</div>
      <div class="tp-cols">${groups.map(g => { const l = list.filter(i => (i.grp || "Diğer") === g); return `<section class="card tp-grp" data-grp="${esc(g)}"><div class="tp-gh"><h2>${esc(g)}</h2><span class="tag"></span></div><div class="tp-gb"></div><ul class="tp-list">${l.map(row).join("")}</ul><p class="muted tp-none" hidden></p></section>`; }).join("")}</div>`;
    const busy = new Set();
    const count = () => {
      const t = progress(list);
      v.querySelector("#tp-n").textContent = `${t.done} / ${t.all} tamamlandı`;
      v.querySelector("#tp-left").textContent = t.all - t.done ? `${t.all - t.done} madde kaldı` : "Hepsi bitti";
      v.querySelector("#tp-bar").innerHTML = bar(t.done, t.all, "Tüm liste");
      v.querySelectorAll("[data-grp]").forEach(s => {
        const l = list.filter(i => (i.grp || "Diğer") === s.dataset.grp), p = progress(l), tag = s.querySelector(".tp-gh .tag");
        tag.textContent = `${p.done}/${p.all}`; tag.classList.toggle("ok", p.done === p.all);
        s.querySelector(".tp-gb").innerHTML = bar(p.done, p.all, s.dataset.grp);
        l.forEach(i => { const r = s.querySelector(`[data-row="${i.id}"]`); r.hidden = !shown(i); r.classList.toggle("done", i.done); });
        const none = s.querySelector(".tp-none"), empty = !l.some(shown); none.hidden = !empty;
        none.textContent = UI.gorev === "biten" ? "Henüz biten yok." : "Bu bölümde kalan yok.";
      });
    };
    count();
    onSeg(v, "gorev", k => { UI.gorev = k; v.querySelectorAll('[data-seg="gorev"]').forEach(b => b.setAttribute("aria-pressed", b.dataset.k === k)); count(); });
    v.querySelectorAll("[data-tick]").forEach(c => c.onchange = async () => {
      const i = list.find(x => x.id === c.dataset.tick); if (busy.has(i.id)) { c.checked = i.done; return; } busy.add(i.id); i.done = c.checked; count();
      try { await cx.store.savePlanItem({ id: i.id, done: i.done }); } catch (e) { i.done = !i.done; c.checked = i.done; count(); fail(e); }
      busy.delete(i.id);
    });
    const open = i => dialog(v, `<h2>${i ? "Maddeyi düzenle" : "Yeni madde"}</h2>
      <label class="f">Yapılacak iş<input type="text" name="title" maxlength="300" required value="${esc(i?.title || "")}"></label>
      <label class="f">Bölüm<input type="text" name="grp" list="tp-grps" required value="${esc(i?.grp || groups[0] || "")}"></label><datalist id="tp-grps">${groups.map(g => `<option value="${esc(g)}">`).join("")}</datalist>
      <label class="f">Son tarih <small>İsteğe bağlı</small><input type="date" name="d1" value="${i?.d1 || ""}"></label>
      <label class="f">Not <small>Sorumlu, ayrıntı</small><textarea name="note" rows="3">${esc(i?.note || "")}</textarea></label>
      <div class="row"><button class="btn" value="kaydet">Kaydet</button><button class="btn ghost" value="kapat" formnovalidate>Vazgeç</button>${i ? `<div class="spacer"></div><button class="btn danger" value="sil" formnovalidate>Sil</button>` : ""}</div>`,
    async (a, fd) => {
      if (a === "sil") { if (!confirm(`"${i.title}" listeden silinsin mi?`)) return false; await cx.store.deletePlanItem(i.id); return toast("Madde silindi."); }
      const r = { title: fd.get("title").trim(), grp: fd.get("grp").trim(), d1: fd.get("d1") || null, note: nullable(fd.get("note")) };
      if (!r.title || !r.grp) return false;
      await cx.store.savePlanItem(i ? { id: i.id, ...r } : { kind: "gorev", ...r }); toast("Kaydedildi.");
    }, tasks);
    v.querySelector("#tp-add").onclick = () => open(null);
    v.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => open(list.find(x => x.id === b.dataset.edit)));
  }

  /* ------------------------------ Yıllık plan ------------------------------ */
  const stateTag = p => ({ secim: '<span class="tag warn">Tarih seçilecek</span>', soru: '<span class="tag warn">Kesinleşmedi</span>', ay: '<span class="tag warn">Günü belli değil</span>', yok: '<span class="tag warn">Tarihi yok</span>' })[dateState(p)] || "";
  const altBtns = p => (p.plan_meta?.alt || []).map((a, n) => `<button type="button" class="btn ghost sm" data-alt="${p.id}" data-n="${n}">${range(a.d, a.e)} ${GUN[day(a.d).getDay()]}</button>`).join("");
  const bindAlts = (root, projects, again, v) => root.querySelectorAll("[data-alt]").forEach(b => b.onclick = async () => {
    const p = projects.find(x => x.id === b.dataset.alt); b.disabled = true;
    try { const r = chooseDate(p, p.plan_meta.alt[+b.dataset.n]); await cx.store.saveProject(r); toast(`${esc(p.title)}: ${range(r.date, r.plan_meta.end)} seçildi.`); v.querySelector("#tp-dlg")?.close(); await again(v); } catch (e) { b.disabled = false; fail(e); }
  });
  const projForm = p => `<label class="f">Ad<input type="text" name="title" required maxlength="200" value="${esc(p.title || "")}"></label>
    <div class="grid g2"><label class="f">Tür<select name="kind">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}"${p.kind === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>
    <label class="f">Ay <small>Günü belli değilse</small><select name="ay"><option value="">Seçilmedi</option>${PLAN_MONTHS.map(m => `<option value="${m}"${!p.date && p.plan_meta?.ay === m ? " selected" : ""}>${monthName(m)}</option>`).join("")}</select></label>
    <label class="f">Başlangıç<input type="date" name="date" min="2027-07-01" max="2028-06-30" value="${p.date || ""}"></label>
    <label class="f">Bitiş <small>Tek günse boş</small><input type="date" name="end" min="2027-07-01" max="2028-06-30" value="${projEnd(p) || ""}"></label></div>
    <label class="f">Açıklama<textarea name="description" rows="4">${esc(p.description || "")}</textarea></label>`;
  function projRow(p, fd) {
    const date = fd.get("date") || null, end = fd.get("end") || null, ay = fd.get("ay") || null;
    if (end && (!date || end < date)) throw new Error("Bitiş tarihi başlangıçtan önce olamaz.");
    const { end: _e, ay: _a, ...rest } = metaForDate(p, date) || {};
    const meta = { ...rest, ...(end ? { end } : {}), ...(!date && ay ? { ay } : {}) };
    return { title: fd.get("title").trim(), kind: fd.get("kind"), date, description: nullable(fd.get("description")), plan_meta: meta };
  }

  async function year(v) {
    const [days, all] = await Promise.all([cx.store.listPlanItems("gun"), cx.store.listProjects()]);
    const projects = all.filter(p => p.status !== "iptal").sort((a, b) => String(a.date || "9").localeCompare(String(b.date || "9")));
    const inM = m => ({ pr: projects.filter(p => projMonth(p) === m), gn: days.filter(g => g.d1?.startsWith(m)).sort((a, b) => a.d1.localeCompare(b.d1)) });
    const wait = projects.filter(p => ["secim", "soru"].includes(dateState(p)));
    const loose = projects.filter(p => !PLAN_MONTHS.includes(projMonth(p)));
    const max = Math.max(1, ...PLAN_MONTHS.map(m => inM(m).pr.length));
    const showP = UI.yil === "hepsi" || UI.yil === "proje", showG = UI.yil !== "proje";
    const pRow = p => `<button type="button" class="yp-p t-${esc(p.kind)}" data-p="${p.id}"><span class="yp-d">${p.date ? `<b>${day(p.date).getDate()}${projEnd(p)?.slice(0, 7) === p.date.slice(0, 7) ? "-" + day(projEnd(p)).getDate() : ""}</b><i>${GUN[day(p.date).getDay()]}</i>` : "<b>?</b>"}</span><span class="yp-t"><b>${esc(p.title)}</b>${p.description ? `<small>${esc(p.description)}</small>` : ""}${stateTag(p)}</span></button>`;
    const gRow = g => `<button type="button" class="yp-g" data-g="${g.id}"><span class="yp-d">${day(g.d1).getDate()}</span><span class="yp-t">${esc(g.title)}${g.d2 ? `<small>${range(g.d1, g.d2)}</small>` : ""}${g.note ? `<span class="yp-idea ${ideaKind(g.note)}">${esc(g.note)}</span>` : ""}</span></button>`;
    v.innerHTML = header("Yıllık plan", "Projeler, etkinlikler ve özel günler ay ay. Ayrıntı için bir kayda dokun.", `<div class="row"><button class="btn" id="yp-add">Proje ekle</button><button class="btn ghost" id="yp-addg">Özel gün ekle</button></div>`) + `
      <nav class="yp-strip" aria-label="Aya git">${PLAN_MONTHS.map(m => { const { pr, gn } = inM(m); return `<a href="#" data-go="${m}" aria-label="${monthName(m)}: ${pr.length} proje, ${gn.length} özel gün"><span class="yp-col"><i style="height:${(pr.length / max) * 100}%"></i></span><b>${MONTHS[+m.slice(5) - 1].slice(0, 3)}</b><small>${pr.length || "-"}</small></a>`; }).join("")}</nav>
      <p class="muted yp-cap">Sütunlar o aydaki proje ve etkinlik sayısını gösterir.</p>
      ${wait.length ? `<section class="card yp-wait"><h2>Karar bekleyenler</h2>${wait.map(p => `<div class="yp-w"><div><b>${esc(p.title)}</b><small class="muted">${dateState(p) === "secim" ? "Birden çok tarih var, birini seç" : dLong(p.date) + ", kesinleşmedi"}</small></div><div class="row">${dateState(p) === "secim" ? altBtns(p) : `<button type="button" class="btn ghost sm" data-ok="${p.id}">Kesinleştir</button><button type="button" class="btn ghost sm" data-p="${p.id}">Değiştir</button>`}</div></div>`).join("")}</section>` : ""}
      <div class="row yp-f">${seg("yil", [["hepsi", "Hepsi"], ["proje", "Projeler"], ["gun", "Özel günler"], ["f-story", "Story günleri"], ["f-proje", "Proje günleri"]], UI.yil, "Yıllık planı süz")}</div>
      <div class="yp-grid">${PLAN_MONTHS.map(m => { const { pr, gn } = inM(m), gs = gn.filter(g => !UI.yil.startsWith("f-") || ideaKind(g.note) === UI.yil.slice(2)), none = !(showP && pr.length) && !(showG && gs.length); return `<section class="card yp-m" id="yp-${m}" tabindex="-1"><h2>${MONTHS[+m.slice(5) - 1]} <span class="muted">${m.slice(0, 4)}</span></h2>${showP ? pr.map(pRow).join("") : ""}${showP && !pr.length && UI.yil !== "gun" ? '<p class="muted yp-no">Planlanan proje yok</p>' : ""}${showG && gs.length ? `<div class="yp-gs">${gs.map(gRow).join("")}</div>` : none && !showP ? '<p class="muted yp-no">Kayıt yok</p>' : ""}</section>`; }).join("")}</div>
      ${showP && loose.length ? `<section class="card yp-m yp-loose"><h2>Tarihi belli olmayanlar</h2>${loose.map(pRow).join("")}</section>` : ""}`;
    onSeg(v, "yil", k => { UI.yil = k; year(v).then(() => refocus(v, "data-k", k)); });
    v.querySelectorAll("[data-go]").forEach(a => a.onclick = e => { e.preventDefault(); const t = v.querySelector(`#yp-${a.dataset.go}`); t.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); t.focus({ preventScroll: true }); });
    bindAlts(v, projects, year, v);
    v.querySelectorAll("[data-ok]").forEach(b => b.onclick = async () => { const p = projects.find(x => x.id === b.dataset.ok); b.disabled = true; try { await cx.store.saveProject(chooseDate(p, { d: p.date, e: projEnd(p) })); toast("Tarih kesinleşti."); await year(v); } catch (e) { b.disabled = false; fail(e); } });
    const openP = p => {
      const d = dialog(v, `<h2>${p.id ? "Projeyi düzenle" : "Yeni proje ya da etkinlik"}</h2>${p.id && dateState(p) === "secim" ? `<div><p class="muted" style="margin:0 0 8px">Tarih seçenekleri</p><div class="row">${altBtns(p)}</div></div>` : ""}${projForm(p)}
        <div class="row"><button class="btn" value="kaydet">Kaydet</button><button class="btn ghost" value="kapat" formnovalidate>Vazgeç</button>${p.id ? `<div class="spacer"></div><button class="btn danger" value="sil" formnovalidate>Sil</button>` : ""}</div>`,
      async (a, fd) => {
        if (a === "sil") { if (!confirm(`"${p.title}" plandan silinsin mi?`)) return false; await cx.store.deleteProject(p.id); return toast("Silindi."); }
        const r = projRow(p, fd); if (!r.title) return false;
        await cx.store.saveProject(p.id ? { id: p.id, ...r } : { status: "planlandi", public: false, ...r }); toast("Kaydedildi.");
      }, year);
      bindAlts(d, projects, year, v);
    };
    const openG = g => { let made = null; dialog(v, `<h2>${g.id ? "Özel gün" : "Yeni özel gün"}</h2>${g.d1 ? `<p class="muted" style="margin:0">${dLong(g.d1)}</p>` : ""}
      <label class="f">Ad<input type="text" name="title" required maxlength="300" value="${esc(g.title || "")}"></label>
      <div class="grid g2"><label class="f">Başlangıç<input type="date" name="d1" required min="2027-07-01" max="2028-06-30" value="${g.d1 || ""}"></label><label class="f">Bitiş <small>Tek günse boş</small><input type="date" name="d2" min="2027-07-01" max="2028-06-30" value="${g.d2 || ""}"></label></div>
      <label class="f">Fikir <small>Story, reels, proje…</small><textarea name="note" rows="3">${esc(g.note || "")}</textarea></label>
      <div class="row"><button class="btn" value="kaydet">Kaydet</button>${g.id && !projects.some(p => p.date === g.d1) ? `<button class="btn ghost" value="proje">Projeye dönüştür</button>` : ""}<button class="btn ghost" value="kapat" formnovalidate>Vazgeç</button>${g.id ? `<div class="spacer"></div><button class="btn danger" value="sil" formnovalidate>Sil</button>` : ""}</div>`,
    async (a, fd) => {
      if (a === "sil") { if (!confirm(`"${g.title}" silinsin mi?`)) return false; await cx.store.deletePlanItem(g.id); return toast("Silindi."); }
      const r = { title: fd.get("title").trim(), d1: fd.get("d1"), d2: fd.get("d2") || null, note: nullable(fd.get("note")) };
      if (!r.title || !r.d1) return false;
      if (r.d2 && r.d2 < r.d1) throw new Error("Bitiş tarihi başlangıçtan önce olamaz.");
      if (a === "proje") made = made || await cx.store.saveProject({ title: `${r.title} Projesi`, kind: "hizmet", date: r.d1, description: r.note, status: "planlandi", public: false, plan_meta: null });
      await cx.store.savePlanItem(g.id ? { id: g.id, ...r } : { kind: "gun", ...r });
      toast(a === "proje" ? "Projelere eklendi." : "Kaydedildi.");
    }, year); };
    v.querySelector("#yp-add").onclick = () => openP({ kind: "hizmet" });
    v.querySelector("#yp-addg").onclick = () => openG({});
    v.querySelectorAll("[data-p]").forEach(b => b.onclick = () => openP(projects.find(p => p.id === b.dataset.p)));
    v.querySelectorAll("[data-g]").forEach(b => b.onclick = () => openG(days.find(g => g.id === b.dataset.g)));
  }

  /* ------------------------------ Proje fikirleri ------------------------------ */
  const FST = { "": ["Fikir", ""], secildi: ["Seçildi", "ok"], elendi: ["Elendi", "bad"], planda: ["Planda", "cran"] };
  async function ideas(v) {
    const list = await cx.store.listPlanItems("fikir");
    const groups = [...new Set(list.map(i => i.grp || "Diğer"))];
    if (UI.odak && !groups.includes(UI.odak)) UI.odak = "";
    const byS = i => UI.fikir === "hepsi" || (UI.fikir === "yeni" ? !i.status : i.status === UI.fikir);
    const vis = list.filter(i => byS(i) && (!UI.odak || (i.grp || "Diğer") === UI.odak));
    const card = i => `<article class="card fk${i.status === "elendi" ? " out" : ""}${i.data?.odak ? " fk-main" : ""}"><div class="fk-h"><h3>${esc(i.title)}</h3><span class="tag ${FST[i.status]?.[1] || ""}">${FST[i.status]?.[0] || "Fikir"}</span></div>
      ${i.note ? `<p>${esc(i.note)}</p>` : ""}
      ${i.data?.odak ? `<ol class="fk-od">${i.data.odak.map(([o, t]) => `<li><b>${esc(o)}</b><span>${esc(t)}</span></li>`).join("")}</ol>` : ""}
      ${i.data?.ek?.length ? `<div class="fk-ek"><b>Geliştirme fikri</b>${i.data.ek.map(e => `<p>${esc(e)}</p>`).join("")}</div>` : ""}
      ${i.data?.etiket?.length ? `<div class="row fk-tg">${i.data.etiket.map(e => `<span class="tag">${esc(e)}</span>`).join("")}</div>` : ""}
      <div class="row fk-a">${i.status === "planda" ? `<a class="btn ghost sm" href="#plan/yillik">Yıllık planda gör</a>` : `<button type="button" class="btn sm" data-plan="${i.id}">Plana al</button>${i.status === "secildi" ? `<button type="button" class="btn ghost sm" data-st="${i.id}" data-k="">Seçimi kaldır</button>` : i.status === "elendi" ? `<button type="button" class="btn ghost sm" data-st="${i.id}" data-k="">Geri al</button>` : `<button type="button" class="btn ghost sm" data-st="${i.id}" data-k="secildi">Seç</button><button type="button" class="btn ghost sm" data-st="${i.id}" data-k="elendi">Ele</button>`}`}<div class="spacer"></div><button type="button" class="tp-ic" data-edit="${i.id}" aria-label="${esc(i.title)}: düzenle">${pencil}</button></div></article>`;
    v.innerHTML = header("Proje fikirleri", "Odak alanlarına göre fikirler. Beğendiğini seç, hazır olunca tarih verip plana al.", `<button class="btn" id="fk-add">Fikir ekle</button>`) + `
      <div class="fk-foc" role="group" aria-label="Odak alanı"><button type="button" data-od="" aria-pressed="${!UI.odak}">Tümü <i>${list.length}</i></button>${groups.map(g => `<button type="button" data-od="${esc(g)}" aria-pressed="${UI.odak === g}">${esc(g)} <i>${list.filter(i => (i.grp || "Diğer") === g).length}</i></button>`).join("")}</div>
      <div class="row yp-f">${seg("fikir", [["hepsi", "Hepsi"], ["yeni", "Fikir"], ["secildi", "Seçilen"], ["planda", "Planda"], ["elendi", "Elenen"]], UI.fikir, "Duruma göre süz")}</div>
      ${groups.filter(g => vis.some(i => (i.grp || "Diğer") === g)).map(g => `<section class="fk-sec"><h2>${esc(g)}</h2><div class="fk-grid">${vis.filter(i => (i.grp || "Diğer") === g).map(card).join("")}</div></section>`).join("") || '<div class="card empty"><p>Bu süzgece uyan fikir yok.</p></div>'}`;
    onSeg(v, "fikir", k => { UI.fikir = k; ideas(v).then(() => refocus(v, "data-k", k)); });
    v.querySelectorAll("[data-od]").forEach(b => b.onclick = () => { UI.odak = b.dataset.od; ideas(v).then(() => refocus(v, "data-od", UI.odak)); });
    v.querySelectorAll("[data-st]").forEach(b => b.onclick = async () => { b.disabled = true; try { await cx.store.savePlanItem({ id: b.dataset.st, status: b.dataset.k }); await ideas(v); } catch (e) { b.disabled = false; fail(e); } });
    v.querySelectorAll("[data-plan]").forEach(b => b.onclick = () => {
      const i = list.find(x => x.id === b.dataset.plan);
      let made = null;
      const p = { title: i.title, kind: "hizmet", description: [i.note, ...(i.data?.ek || [])].filter(Boolean).join("\n\n") };
      dialog(v, `<h2>Plana al</h2><p class="muted" style="margin:0">Tarih belli değilse boş bırakabilir ya da yalnızca ayını seçebilirsin.</p>${projForm(p)}<div class="row"><button class="btn" value="kaydet">Plana al</button><button class="btn ghost" value="kapat" formnovalidate>Vazgeç</button></div>`,
        async (a, fd) => { const r = projRow(p, fd); if (!r.title) return false; made = made || await cx.store.saveProject({ status: "planlandi", public: false, ...r }); await cx.store.savePlanItem({ id: i.id, status: "planda" }); toast("Projelere eklendi."); }, ideas);
    });
    const open = i => dialog(v, `<h2>${i ? "Fikri düzenle" : "Yeni fikir"}</h2>
      <label class="f">Fikir<input type="text" name="title" required maxlength="300" value="${esc(i?.title || "")}"></label>
      <label class="f">Odak alanı<input type="text" name="grp" list="fk-l" required value="${esc(i?.grp || UI.odak || "")}"></label><datalist id="fk-l">${groups.map(g => `<option value="${esc(g)}">`).join("")}</datalist>
      <label class="f">Açıklama<textarea name="note" rows="5">${esc(i?.note || "")}</textarea></label>
      <label class="f">Geliştirme fikirleri <small>Her satıra bir tane</small><textarea name="ek" rows="3">${esc((i?.data?.ek || []).join("\n"))}</textarea></label>
      ${i?.status === "planda" ? `<label class="check"><input type="checkbox" name="geri"> Yeniden fikir olarak işaretle (projelerdeki kayıt silinmez)</label>` : ""}
      <div class="row"><button class="btn" value="kaydet">Kaydet</button><button class="btn ghost" value="kapat" formnovalidate>Vazgeç</button>${i ? `<div class="spacer"></div><button class="btn danger" value="sil" formnovalidate>Sil</button>` : ""}</div>`,
    async (a, fd) => {
      if (a === "sil") { if (!confirm(`"${i.title}" fikri silinsin mi?`)) return false; await cx.store.deletePlanItem(i.id); return toast("Fikir silindi."); }
      const r = { title: fd.get("title").trim(), grp: fd.get("grp").trim(), note: nullable(fd.get("note")), data: { ...(i?.data || {}), ek: fd.get("ek").split("\n").map(x => x.trim()).filter(Boolean) } };
      if (!r.title || !r.grp) return false;
      if (fd.get("geri")) r.status = "";
      await cx.store.savePlanItem(i ? { id: i.id, ...r } : { kind: "fikir", ...r }); toast("Kaydedildi.");
    }, ideas);
    v.querySelector("#fk-add").onclick = () => open(null);
    v.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => open(list.find(x => x.id === b.dataset.edit)));
  }

  /* ------------------------------ Döneme Merhaba Partisi ------------------------------ */
  async function party(v) {
    const [rows, projects] = await Promise.all([cx.store.listPlanItems("parti"), cx.store.listProjects()]);
    const full = row => ({ konseptler: [], oduller: [], secili: null, mekan: "", ...(row?.data || {}) });
    const d = full(rows[0]);
    // Kaydedilmemiş yazı, ekran yenilenince kaybolmasın
    const drafts = ["#pt-mi", "#pt-oi"].map(q => [q, v.querySelector(q)]).filter(([, e]) => e && e.value !== e.defaultValue).map(([q, e]) => [q, e.value]);
    const p = projects.find(x => x.plan_meta?.parti), st = p && dateState(p), sel = d.konseptler.find(k => k.ad === d.secili);
    // Değişiklik, kaydın en güncel haline uygulanır (asbaşkan ve site sahibi aynı anda açmış olabilir).
    const save = async change => {
      const row = (await cx.store.listPlanItems("parti"))[0], now = full(row), data = { ...now, ...change(now) };
      await cx.store.savePlanItem(row ? { id: row.id, data } : { kind: "parti", title: "Döneme Merhaba Partisi", data });
    };
    const step = (ok, t, val) => `<li class="${ok ? "ok" : ""}"><span class="tag ${ok ? "ok" : "warn"}">${ok ? "Belli" : "Karar ver"}</span><b>${t}</b><span class="muted">${val}</span></li>`;
    const rowK = (t, x) => x ? `<div><dt>${t}</dt><dd>${esc(x)}</dd></div>` : "";
    v.innerHTML = header("Döneme Merhaba Partisi", "Tarih, mekân, konsept ve ödüller tek yerde.") + `
      <ul class="card pt-steps">${step(st === "belli", "Tarih", p?.date && st === "belli" ? dLong(p.date) : p?.plan_meta?.alt ? p.plan_meta.alt.map(a => dShort(a.d)).join(" ya da ") : "Henüz yok")}${step(!!d.mekan, "Mekân", esc(d.mekan || "Henüz yok"))}${step(!!sel, "Konsept", sel ? esc(sel.ad) : `${d.konseptler.length} seçenek var`)}</ul>
      <div class="grid g2 pt-top">
        <section class="card"><h2>Tarih</h2>${st === "secim" ? `<div class="row">${altBtns(p)}</div>` : `<p style="margin:0 0 10px">${p?.date ? dLong(p.date) : "Tarih belirlenmedi"}</p>`}<p class="muted pt-hint"><a href="#plan/yillik">Yıllık planda düzenle</a></p></section>
        <section class="card"><h2>Mekân</h2><form id="pt-m" class="row"><label class="sr" for="pt-mi">Mekân</label><input type="text" id="pt-mi" maxlength="200" placeholder="Mekân adı, semt" value="${esc(d.mekan)}"><button class="btn">Kaydet</button></form></section>
      </div>
      <div class="pt-kh"><h2>Konsept seçenekleri</h2><button type="button" class="btn ghost sm" id="pt-add">Konsept ekle</button></div>
      <div class="pt-grid">${d.konseptler.map((k, n) => `<article class="card pt-k${k.ad === d.secili ? " on" : ""}"><div class="fk-h"><h3>${esc(k.ad)}</h3>${k.ad === d.secili ? '<span class="tag cran">Seçilen</span>' : ""}</div>
        ${k.tema ? `<p>${esc(k.tema)}</p>` : ""}
        ${k.palet ? `<ul class="pt-pal" aria-label="Renk paleti">${palette(k.palet).map(c => `<li><i${c.renk ? ` style="background:${c.renk}"` : ' class="no"'}></i>${esc(c.ad)}</li>`).join("")}</ul>` : ""}
        <dl>${rowK("Kıyafet", k.dress)}${rowK("Dekorasyon", k.deko)}${rowK("Etkinlik", k.etkinlik)}</dl>
        <div class="row fk-a"><button type="button" class="btn ${k.ad === d.secili ? "ghost " : ""}sm" data-kon="${n}">${k.ad === d.secili ? "Seçimi kaldır" : "Bunu seç"}</button><div class="spacer"></div><button type="button" class="tp-ic" data-ke="${n}" aria-label="${esc(k.ad)}: düzenle">${pencil}</button></div></article>`).join("")}</div>
      <section class="card pt-od"><h2>Ödüller</h2><ul>${d.oduller.map((o, n) => `<li><span>${esc(o)}</span><button type="button" class="btn ghost sm" data-od="${n}" aria-label="${esc(o)}: kaldır">Kaldır</button></li>`).join("") || '<li class="muted">Henüz ödül yok</li>'}</ul><form id="pt-o" class="row"><label class="sr" for="pt-oi">Yeni ödül</label><input type="text" id="pt-oi" maxlength="120" placeholder="Yeni ödül"><button class="btn ghost">Ekle</button></form></section>`;
    drafts.forEach(([q, t]) => { v.querySelector(q).value = t; });
    if (p) bindAlts(v, projects, party, v);
    let busy = false;
    const run = async (change, msg, before) => { if (busy) return; busy = true; try { await save(change); before?.(); toast(msg); await party(v); } catch (e) { fail(e); } busy = false; };
    v.querySelector("#pt-m").onsubmit = e => { e.preventDefault(); const i = v.querySelector("#pt-mi"), mekan = i.value.trim(); run(() => ({ mekan }), "Mekân kaydedildi.", () => { i.value = i.defaultValue; }); };
    v.querySelector("#pt-o").onsubmit = e => { e.preventDefault(); const i = v.querySelector("#pt-oi"), t = i.value.trim(); if (t) run(now => ({ oduller: [...now.oduller.filter(o => o !== t), t] }), "Ödül eklendi.", () => { i.value = ""; }); };
    v.querySelectorAll("[data-od]").forEach(b => b.onclick = () => { const o = d.oduller[+b.dataset.od]; run(now => ({ oduller: now.oduller.filter(x => x !== o) }), "Ödül kaldırıldı."); });
    v.querySelectorAll("[data-kon]").forEach(b => b.onclick = () => { const k = d.konseptler[+b.dataset.kon]; const off = d.secili === k.ad; run(() => ({ secili: off ? null : k.ad }), off ? "Seçim kaldırıldı." : "Konsept seçildi."); });
    const open = n => { const k = d.konseptler[n] || {}; dialog(v, `<h2>${k.ad ? "Konsepti düzenle" : "Yeni konsept"}</h2>${[["ad", "Ad"], ["tema", "Tema"], ["palet", "Renk paleti"], ["dress", "Kıyafet"], ["deko", "Dekorasyon"], ["etkinlik", "Etkinlik"]].map(([key, l]) => `<label class="f">${l}${key === "palet" ? " <small>Virgülle ayır</small>" : ""}<input type="text" name="${key}"${key === "ad" ? " required" : ""} value="${esc(k[key] || "")}"></label>`).join("")}
      <div class="row"><button class="btn" value="kaydet">Kaydet</button><button class="btn ghost" value="kapat" formnovalidate>Vazgeç</button>${k.ad ? `<div class="spacer"></div><button class="btn danger" value="sil" formnovalidate>Sil</button>` : ""}</div>`,
    async (a, fd) => {
      if (a === "sil") { if (!confirm(`"${k.ad}" konsepti silinsin mi?`)) return false; await save(now => ({ konseptler: now.konseptler.filter(x => x.ad !== k.ad), secili: now.secili === k.ad ? null : now.secili })); return toast("Konsept silindi."); }
      const r = Object.fromEntries([...fd].map(([x, y]) => [x, y.trim()]).filter(([, y]) => y)); if (!r.ad) return false;
      await save(now => {
        const list = now.konseptler, at = k.ad ? list.findIndex(x => x.ad === k.ad) : -1;
        if (list.some((x, j) => x.ad === r.ad && j !== at)) throw new Error("Bu adla bir konsept zaten var.");
        return { konseptler: at < 0 ? [...list, r] : list.map((x, j) => j === at ? r : x), secili: k.ad && now.secili === k.ad ? r.ad : now.secili };
      }); toast("Kaydedildi.");
    }, party); };
    v.querySelector("#pt-add").onclick = () => open(-1);
    v.querySelectorAll("[data-ke]").forEach(b => b.onclick = () => open(+b.dataset.ke));
  }

  return { yapilacaklar: tasks, yillik: year, fikirler: ideas, parti: party };
}
