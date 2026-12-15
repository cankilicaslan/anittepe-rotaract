import test from "node:test";
import assert from "node:assert/strict";
import { dateState, projMonth, projEnd, chooseDate, progress, palette, metaForDate, ideaKind } from "../uye/js/term-plan.js";

const alt = [{ d: "2027-12-18", e: "2027-12-19" }, { d: "2027-12-25", e: "2027-12-26" }];
test("tarih durumu", () => {
  assert.equal(dateState({ date: "2027-12-18", plan_meta: { alt } }), "secim");
  assert.equal(dateState({ date: "2027-12-20", plan_meta: { alt } }), "belli");
  assert.equal(dateState({ date: "2028-01-22", plan_meta: { soru: true } }), "soru");
  assert.equal(dateState({ plan_meta: { ay: "2027-10" } }), "ay");
  assert.equal(dateState({}), "yok");
});
test("seçilen tarih kesinleşir, diğer bilgiler kalır", () => {
  const r = chooseDate({ id: "1", date: "2027-12-18", plan_meta: { alt, end: "2027-12-19", parti: true } }, alt[1]);
  assert.deepEqual(r, { id: "1", date: "2027-12-25", plan_meta: { parti: true, end: "2027-12-26" } });
  assert.equal(dateState(r), "belli");
});
test("ay ve bitiş", () => {
  assert.equal(projMonth({ plan_meta: { ay: "2027-11" } }), "2027-11");
  assert.equal(projEnd({ date: "2028-04-17", plan_meta: { end: "2028-04-28" } }), "2028-04-28");
  assert.equal(projEnd({ date: "2028-05-01", plan_meta: { end: "2028-04-28" } }), null);
});
test("ilerleme ve palet", () => {
  assert.deepEqual(progress([{ done: true }, { done: false }]), { done: 1, all: 2 });
  assert.equal(palette("Siyah, altın")[1].renk, "#c9a227");
  assert.equal(palette("Bilinmez")[0].renk, null);
});
test("tarih değişince eski seçenekler düşer", () => {
  const p = { date: "2027-12-18", plan_meta: { alt, end: "2027-12-19", soru: true, parti: true } };
  assert.deepEqual(metaForDate(p, "2027-12-05"), { parti: true });
  assert.deepEqual(metaForDate(p, "2027-12-18"), p.plan_meta);
  assert.equal(metaForDate({ date: null }, "2027-12-05"), null);
});
test("özel gün fikrinin türü", () => {
  assert.equal(ideaKind("Kulüptekilerle Story Challenge"), "story");
  assert.equal(ideaKind("Proje-Reels / Polio Bağışı"), "proje");
  assert.equal(ideaKind(null), "");
});
