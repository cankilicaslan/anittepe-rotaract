// Soru havuzunu SQL'e çevirir ve backend/quiz.sql ile birleştirip backend/schema.sql sonundaki v59 bölümünü yeniler.
// Şıklar her soru için sabit bir karıştırmayla dizilir (doğru cevap hep aynı sırada olmasın).
// Çalıştır: node docs/quiz/gen-sql.mjs  → çıktı: backend/quiz-full.sql (Supabase SQL editöründe çalıştırılır)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { QUESTIONS } from "./questions.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const lit = s => "'" + String(s).replace(/'/g, "''") + "'";
const json = a => lit(JSON.stringify(a)) + "::jsonb";
const rows = QUESTIONS.map(({ cat, level, q, ok, wrong, link }, i) => {
  const pos = (i * 7 + 3) % 4; // doğru şıkkın yeri
  const opts = [...wrong]; opts.splice(pos, 0, ok);
  return `(${i + 1}, ${lit(cat)}, ${level}, ${lit(q.trim())}, ${json(opts)}, ${pos}, ${link ? lit("/blog/" + link + ".html") : "null"})`;
});
const seed = `
-- Soru havuzu (docs/quiz/questions.mjs'ten üretildi)
insert into public.quiz_questions (id, cat, level, q, options, answer, link) values
${rows.join(",\n")}
on conflict (id) do update set cat = excluded.cat, level = excluded.level, q = excluded.q, options = excluded.options, answer = excluded.answer,
  q_en = null, options_en = null, link = excluded.link, active = true;
delete from public.quiz_questions where id > ${QUESTIONS.length};
`;
const full = fs.readFileSync(path.join(ROOT, "backend/quiz.sql"), "utf8").replace(/\r\n/g, "\n") + seed;
fs.writeFileSync(path.join(ROOT, "backend/quiz-full.sql"), full);
// schema.sql: v59 bölümü (işaretler arasında) yenilenir
const sf = path.join(ROOT, "backend/schema.sql");
let s = fs.readFileSync(sf, "utf8").replace(/\r\n/g, "\n").replace(/\n-- >>> QUIZ v59[\s\S]*?-- <<< QUIZ v59\n/, "\n");
fs.writeFileSync(sf, s.trimEnd() + "\n\n-- >>> QUIZ v59 (docs/quiz/gen-sql.mjs üretir)\n" + full + "-- <<< QUIZ v59\n");
const dist = [0, 0, 0, 0]; QUESTIONS.forEach((_, i) => dist[(i * 7 + 3) % 4]++);
console.log(`${QUESTIONS.length} soru; doğru şık dağılımı A-B-C-D: ${dist.join("-")}`);
