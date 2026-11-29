-- ============================================================
-- v59: Canlı Rotary quiz
-- Sunucu (HİTK, Başkan, Sekreter, site sahibi) panelden oyun açar; herkes QR ile telefondan katılır.
-- Tablolara doğrudan erişim kapalıdır: her şey aşağıdaki fonksiyonlarla olur.
-- Doğru cevap, soru açıkken hiçbir oyuncuya gönderilmez; puanı veritabanı hesaplar.
-- Oyunlar 1 gün sonra kendiliğinden silinir.
-- ============================================================
create table if not exists public.quiz_questions (
  id int primary key,
  cat text not null default 'rotary' check (cat in ('aa', 'rotary', 'rotaract')),
  level smallint not null default 1 check (level between 1 and 3),
  q text not null,
  options jsonb not null,
  answer smallint not null check (answer between 0 and 3),
  q_en text,
  options_en jsonb,
  link text,
  active boolean not null default true
);
create table if not exists public.quiz_games (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host uuid not null default auth.uid(),
  status text not null default 'lobby' check (status in ('lobby', 'question', 'reveal', 'done')),
  questions int[] not null,
  q_index int not null default -1,
  q_started_at timestamptz,
  q_seconds int not null default 20,
  created_at timestamptz not null default now()
);
create table if not exists public.quiz_players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.quiz_games(id) on delete cascade,
  nick text not null,
  token uuid not null default gen_random_uuid(),
  score int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists quiz_players_game on public.quiz_players(game_id);
create table if not exists public.quiz_answers (
  game_id uuid not null references public.quiz_games(id) on delete cascade,
  player_id uuid not null references public.quiz_players(id) on delete cascade,
  q_index int not null,
  choice smallint not null,
  correct boolean not null,
  points int not null default 0,
  answered_at timestamptz not null default now(),
  primary key (player_id, q_index)
);
create index if not exists quiz_answers_game on public.quiz_answers(game_id, q_index);
alter table public.quiz_questions enable row level security;
alter table public.quiz_games enable row level security;
alter table public.quiz_players enable row level security;
alter table public.quiz_answers enable row level security;
revoke all on public.quiz_questions, public.quiz_games, public.quiz_players, public.quiz_answers from anon, authenticated;

-- Quiz açabilenler: HİTK (pr), Sekreter, Başkan ve site sahibi (has_role sahibi de kapsar)
create or replace function public.can_host_quiz() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role('pr') or public.has_role('sekreter') or public.has_role('baskan') or public.is_admin()
$$;

-- Soru gövdesi; p_answer yalnızca cevap açıklandığında ya da sunucuya true gelir
create or replace function public.quiz_q(p_id int, p_answer boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'cat', cat, 'q', q, 'options', options, 'q_en', q_en, 'options_en', options_en, 'level', level)
    || case when p_answer then jsonb_build_object('answer', answer, 'link', link) else '{}'::jsonb end
  from public.quiz_questions where id = p_id
$$;

-- p_cats: aa (Anıttepe Rotaract), rotary, rotaract; p_levels: 1 kolay, 2 orta, 3 zor
drop function if exists public.quiz_create(int, int);
create or replace function public.quiz_create(p_count int default 10, p_seconds int default 20, p_cats text[] default array['aa', 'rotary', 'rotaract'], p_levels int[] default array[1, 2, 3]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_code text; v_ids int[]; v_id uuid; i int := 0;
begin
  if not public.can_host_quiz() then raise exception 'Quiz başlatma yetkin yok.'; end if;
  p_count := least(greatest(coalesce(p_count, 10), 3), 30);
  p_seconds := least(greatest(coalesce(p_seconds, 20), 10), 60);
  if coalesce(array_length(p_cats, 1), 0) = 0 then raise exception 'En az bir kategori seç.'; end if;
  if coalesce(array_length(p_levels, 1), 0) = 0 then raise exception 'En az bir zorluk seç.'; end if;
  select array_agg(id) into v_ids from (select id from public.quiz_questions where active and cat = any(p_cats) and level = any(p_levels) order by random() limit p_count) s;
  if v_ids is null or array_length(v_ids, 1) < 3 then raise exception 'Seçtiğin kategori ve zorlukta yeterli soru yok.'; end if;
  loop
    v_code := lpad(floor(random() * 1000000)::int::text, 6, '0');
    exit when not exists (select 1 from public.quiz_games where code = v_code);
    i := i + 1; if i > 30 then raise exception 'Oyun kodu üretilemedi, tekrar dene.'; end if;
  end loop;
  insert into public.quiz_games (code, host, questions, q_seconds) values (v_code, auth.uid(), v_ids, p_seconds) returning id into v_id;
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;

create or replace function public.quiz_host_state(p_game uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g public.quiz_games; v_q int;
begin
  select * into g from public.quiz_games where id = p_game;
  if g.id is null then raise exception 'Oyun bulunamadı.'; end if;
  if not (g.host = auth.uid() or public.can_host_quiz()) then raise exception 'Bu oyunu yönetme yetkin yok.'; end if;
  v_q := case when g.q_index >= 0 and g.status <> 'done' then g.questions[g.q_index + 1] end;
  return jsonb_build_object(
    'id', g.id, 'code', g.code, 'status', g.status, 'q_index', g.q_index,
    'total', coalesce(array_length(g.questions, 1), 0), 'seconds', g.q_seconds,
    'remaining', case when g.status = 'question' then greatest(0, g.q_seconds - extract(epoch from now() - g.q_started_at)) end,
    'question', case when v_q is not null then public.quiz_q(v_q, true) end,
    'players', (select coalesce(jsonb_agg(jsonb_build_object('nick', nick, 'score', score) order by score desc, created_at), '[]'::jsonb) from public.quiz_players where game_id = g.id),
    'answered', (select count(*) from public.quiz_answers where game_id = g.id and q_index = g.q_index),
    'counts', (select jsonb_build_array(count(*) filter (where choice = 0), count(*) filter (where choice = 1), count(*) filter (where choice = 2), count(*) filter (where choice = 3))
               from public.quiz_answers where game_id = g.id and q_index = g.q_index));
end $$;

create or replace function public.quiz_host_check(p_game uuid) returns public.quiz_games
language plpgsql security definer set search_path = public as $$
declare g public.quiz_games;
begin
  select * into g from public.quiz_games where id = p_game for update;
  if g.id is null then raise exception 'Oyun bulunamadı.'; end if;
  if not (g.host = auth.uid() or public.can_host_quiz()) then raise exception 'Bu oyunu yönetme yetkin yok.'; end if;
  return g;
end $$;

-- Sonraki soru (son sorudan sonra oyun biter)
create or replace function public.quiz_next(p_game uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g public.quiz_games;
begin
  g := public.quiz_host_check(p_game);
  if g.status = 'done' then return public.quiz_host_state(p_game); end if;
  if g.q_index + 1 >= coalesce(array_length(g.questions, 1), 0) then
    update public.quiz_games set status = 'done' where id = p_game;
  else
    update public.quiz_games set status = 'question', q_index = q_index + 1, q_started_at = now() where id = p_game;
  end if;
  return public.quiz_host_state(p_game);
end $$;

create or replace function public.quiz_reveal(p_game uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g public.quiz_games;
begin
  g := public.quiz_host_check(p_game);
  update public.quiz_games set status = 'reveal' where id = p_game and status = 'question';
  return public.quiz_host_state(p_game);
end $$;

create or replace function public.quiz_end(p_game uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g public.quiz_games;
begin
  g := public.quiz_host_check(p_game);
  update public.quiz_games set status = 'done' where id = p_game;
  return public.quiz_host_state(p_game);
end $$;

-- Uygunsuz takma adı oyundan çıkarır
create or replace function public.quiz_kick(p_game uuid, p_nick text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g public.quiz_games;
begin
  g := public.quiz_host_check(p_game);
  delete from public.quiz_players where game_id = p_game and nick = p_nick;
  return public.quiz_host_state(p_game);
end $$;

-- Oyuncu: takma adla katılır, kendine özel bir anahtar (token) alır
create or replace function public.quiz_join(p_code text, p_nick text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g public.quiz_games; v_nick text := btrim(regexp_replace(coalesce(p_nick, ''), '\s+', ' ', 'g')); p public.quiz_players;
begin
  select * into g from public.quiz_games where code = btrim(coalesce(p_code, '')) and created_at > now() - interval '1 day';
  if g.id is null then raise exception 'Oyun bulunamadı. Kodu kontrol et.'; end if;
  if g.status = 'done' then raise exception 'Bu oyun bitti.'; end if;
  if char_length(v_nick) < 3 or char_length(v_nick) > 30 then raise exception 'Adını ve soyadını yaz (3–30 karakter).'; end if;
  if (select count(*) from public.quiz_players where game_id = g.id) >= 300 then raise exception 'Oyun dolu.'; end if;
  if exists (select 1 from public.quiz_players where game_id = g.id and lower(nick) = lower(v_nick)) then raise exception 'Bu isimle katılan biri var. Soyadının baş harfini ekleyebilirsin.'; end if;
  insert into public.quiz_players (game_id, nick) values (g.id, v_nick) returning * into p;
  return jsonb_build_object('player', p.id, 'token', p.token, 'nick', p.nick);
end $$;

-- Oyuncunun gördüğü durum: soru açıkken doğru cevap ve o sorudan kazanılan puan gizlidir
create or replace function public.quiz_state(p_code text, p_player uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g public.quiz_games; p public.quiz_players; v_q int; a public.quiz_answers; v_score int; v_rank int; v_open boolean;
begin
  select * into g from public.quiz_games where code = btrim(coalesce(p_code, ''));
  if g.id is null then return jsonb_build_object('status', 'gone'); end if;
  select * into p from public.quiz_players where id = p_player and token = p_token and game_id = g.id;
  if p.id is null then return jsonb_build_object('status', 'kicked'); end if;
  v_open := g.status = 'question';
  v_q := case when g.q_index >= 0 and g.status in ('question', 'reveal') then g.questions[g.q_index + 1] end;
  select * into a from public.quiz_answers where player_id = p.id and q_index = g.q_index;
  v_score := p.score - case when v_open then coalesce(a.points, 0) else 0 end;
  if not v_open then select count(*) + 1 into v_rank from public.quiz_players where game_id = g.id and score > p.score; end if;
  return jsonb_build_object(
    'status', g.status, 'q_index', g.q_index, 'total', coalesce(array_length(g.questions, 1), 0), 'seconds', g.q_seconds,
    'remaining', case when v_open then greatest(0, g.q_seconds - extract(epoch from now() - g.q_started_at)) end,
    'question', case when v_q is not null then public.quiz_q(v_q, g.status = 'reveal') end,
    'players', (select count(*) from public.quiz_players where game_id = g.id),
    'my', jsonb_build_object('nick', p.nick, 'score', v_score, 'rank', v_rank, 'choice', a.choice,
      'correct', case when not v_open then a.correct end, 'points', case when not v_open then a.points end),
    'top', case when g.status in ('reveal', 'done') then (select jsonb_agg(jsonb_build_object('nick', nick, 'score', score))
      from (select nick, score from public.quiz_players where game_id = g.id order by score desc, created_at limit 5) t) end);
end $$;

-- Cevap: doğruysa 500 + kalan süreye göre en fazla 500 puan
create or replace function public.quiz_answer(p_code text, p_player uuid, p_token uuid, p_q int, p_choice int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g public.quiz_games; p public.quiz_players; v_ans smallint; v_el numeric; v_ok boolean; v_pts int;
begin
  select * into g from public.quiz_games where code = btrim(coalesce(p_code, ''));
  if g.id is null then raise exception 'Oyun bulunamadı.'; end if;
  select * into p from public.quiz_players where id = p_player and token = p_token and game_id = g.id;
  if p.id is null then raise exception 'Oyuncu bulunamadı.'; end if;
  if g.status <> 'question' or g.q_index <> p_q then raise exception 'Süre doldu.'; end if;
  if p_choice is null or p_choice < 0 or p_choice > 3 then raise exception 'Geçersiz seçim.'; end if;
  v_el := extract(epoch from now() - g.q_started_at);
  if v_el > g.q_seconds + 1.5 then raise exception 'Süre doldu.'; end if;
  select answer into v_ans from public.quiz_questions where id = g.questions[g.q_index + 1];
  v_ok := p_choice = v_ans;
  v_pts := case when v_ok then 500 + round(500 * greatest(0, 1 - v_el / g.q_seconds))::int else 0 end;
  insert into public.quiz_answers (game_id, player_id, q_index, choice, correct, points)
    values (g.id, p.id, p_q, p_choice, v_ok, v_pts) on conflict (player_id, q_index) do nothing;
  if found then update public.quiz_players set score = score + v_pts where id = p.id; end if;
  return jsonb_build_object('ok', true);
end $$;

revoke execute on function public.can_host_quiz(), public.quiz_q(int, boolean), public.quiz_create(int, int, text[], int[]), public.quiz_host_state(uuid),
  public.quiz_host_check(uuid), public.quiz_next(uuid), public.quiz_reveal(uuid), public.quiz_end(uuid), public.quiz_kick(uuid, text),
  public.quiz_join(text, text), public.quiz_state(text, uuid, uuid), public.quiz_answer(text, uuid, uuid, int, int) from public, anon, authenticated;
grant execute on function public.quiz_join(text, text), public.quiz_state(text, uuid, uuid), public.quiz_answer(text, uuid, uuid, int, int) to anon, authenticated;
grant execute on function public.can_host_quiz(), public.quiz_create(int, int, text[], int[]), public.quiz_host_state(uuid), public.quiz_next(uuid),
  public.quiz_reveal(uuid), public.quiz_end(uuid), public.quiz_kick(uuid, text) to authenticated;

-- Panel: kategori ve zorluğa göre soru sayıları
create or replace function public.quiz_pool() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_host_quiz() then raise exception 'Yetkin yok.'; end if;
  return (select coalesce(jsonb_object_agg(cat || ':' || level, n), '{}'::jsonb) from (select cat, level, count(*) n from public.quiz_questions where active group by cat, level) t);
end $$;
revoke execute on function public.quiz_pool() from public, anon;
grant execute on function public.quiz_pool() to authenticated;

-- 1 günden eski oyunları her gece temizle
select cron.unschedule('quiz-cleanup') where exists (select 1 from cron.job where jobname = 'quiz-cleanup');
select cron.schedule('quiz-cleanup', '23 3 * * *', $$delete from public.quiz_games where created_at < now() - interval '1 day'$$);
