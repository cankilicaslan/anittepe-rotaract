-- =====================================================================
-- Ankara Anıttepe Rotaract Kulübü — Üye paneli veritabanı şeması
-- Supabase > SQL Editor'a yapıştırıp "Run" deyin. Tekrar çalıştırmak
-- güvenlidir (tablolar/kayıtlar silinmez, politikalar yeniden kurulur).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. TABLOLAR
-- ---------------------------------------------------------------------

create table if not exists public.profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  full_name      text not null,
  phone          text,
  email          text,
  photo_url      text,
  title          text default 'Üye',
  roles          text[] not null default '{}',
  past_president boolean not null default false,
  status         text not null default 'pending',
  birth_date     date,
  profession     text,
  joined_at      date default current_date,
  created_at     timestamptz not null default now(),
  constraint profiles_status_chk check (status in ('pending','active','passive')),
  constraint profiles_roles_chk  check (roles <@ array['baskan','sayman','sekreter','pr','hizmet']::text[])
);

create table if not exists public.terms (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null unique,
  start_date          date not null,
  meeting_count       int not null default 24,
  club_meeting_offset int not null default 599,
  opening_balance     numeric(12,2) not null default 0,
  is_current          boolean not null default true,
  constraint terms_meeting_count_chk check (meeting_count between 1 and 100)
);
-- Aynı anda yalnızca bir "güncel" dönem olabilir
create unique index if not exists terms_one_current_idx on public.terms (is_current) where is_current;

create table if not exists public.meetings (
  id       uuid primary key default gen_random_uuid(),
  term_id  uuid not null references public.terms(id) on delete cascade,
  term_no  int not null,
  club_no  int not null,
  date     date not null,
  note     text,
  constraint meetings_term_no_uniq unique (term_id, term_no),
  constraint meetings_term_no_chk check (term_no > 0)
);
create index if not exists meetings_term_idx on public.meetings (term_id, term_no);

create table if not exists public.attendance (
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  member_id  uuid not null references public.profiles(id) on delete cascade,
  status     text not null,
  note       text,
  updated_at timestamptz not null default now(),
  primary key (meeting_id, member_id),
  constraint attendance_status_chk check (status in ('geldi','gelmedi','mazeretli'))
);
create index if not exists attendance_member_idx on public.attendance (member_id);

create table if not exists public.dues (
  id         uuid primary key default gen_random_uuid(),
  term_id    uuid references public.terms(id) on delete set null,
  label      text not null,
  period     text,
  amount     numeric(10,2) not null,
  due_date   date,
  created_at timestamptz not null default now(),
  constraint dues_period_chk check (period is null or period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  constraint dues_amount_chk check (amount >= 0)
);
create index if not exists dues_term_idx on public.dues (term_id);

create table if not exists public.charges (
  id        uuid primary key default gen_random_uuid(),
  due_id    uuid not null references public.dues(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  amount    numeric(10,2) not null,
  paid_at   date,
  constraint charges_due_member_uniq unique (due_id, member_id),
  constraint charges_amount_chk check (amount >= 0)
);
create index if not exists charges_member_idx on public.charges (member_id);

create table if not exists public.transactions (
  id          uuid primary key default gen_random_uuid(),
  term_id     uuid references public.terms(id) on delete set null,
  date        date not null default current_date,
  kind        text not null,
  category    text,
  description text,
  amount      numeric(12,2) not null,
  created_at  timestamptz not null default now(),
  constraint transactions_kind_chk   check (kind in ('gelir','gider')),
  constraint transactions_amount_chk check (amount > 0)
);
create index if not exists transactions_term_date_idx on public.transactions (term_id, date);

create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  kind        text not null default 'hizmet',
  date        date,
  time        text,
  location    text,
  description text,
  plan        text,
  owner       text,
  status      text not null default 'planlandi',
  public      boolean not null default false,
  created_at  timestamptz not null default now(),
  constraint projects_kind_chk   check (kind in ('hizmet','etkinlik','ocakbasi','diger')),
  constraint projects_status_chk check (status in ('planlandi','devam','tamamlandi','iptal'))
);
create index if not exists projects_date_idx on public.projects (date);
create index if not exists projects_public_idx on public.projects (public) where public;

create table if not exists public.posts (
  id          uuid primary key default gen_random_uuid(),
  type        text not null,
  term_no     int,
  club_no     int,
  ocakbasi_no int,
  summary     text,
  caption     text,
  image_url   text,
  ig_media_id text,
  status      text not null default 'taslak',
  created_by  uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint posts_type_chk   check (type in ('toplanti','ocakbasi','proje','etkinlik')),
  constraint posts_status_chk check (status in ('taslak','paylasildi','hata'))
);
create index if not exists posts_created_idx on public.posts (created_at desc);

-- ---------------------------------------------------------------------
-- 2. YARDIMCI FONKSİYONLAR (security definer → RLS döngüsüne girmez)
-- ---------------------------------------------------------------------

create or replace function public.is_active()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active');
$$;

create or replace function public.has_role(r text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.status = 'active' and r = any(p.roles));
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role('baskan');
$$;

create or replace function public.can_view_all()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'active' and p.past_president);
$$;

grant execute on function public.is_active(), public.has_role(text), public.is_admin(), public.can_view_all()
  to anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. TETİKLEYİCİLER
-- ---------------------------------------------------------------------

-- 3a. Başkan olmayan kullanıcı kendi profilinde unvan/rol/durum/geçmiş başkan/e-posta değiştiremez.
--     (Bu alanlar sessizce eski değerine döndürülür.)
--     SQL Editor / service_role çağrılarında (JWT yok) kısıtlama uygulanmaz; ilk başkan böyle atanır.
-- Not: security definer DEĞİL; current_user çağıran rolü (anon/authenticated/service_role/postgres) göstermeli.
create or replace function public.protect_profile_fields()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.is_admin() then
    return new;
  end if;
  if auth.uid() is null and current_user not in ('anon', 'authenticated') then
    return new;  -- SQL Editor (postgres) veya service_role
  end if;
  new.title          := old.title;
  new.roles          := old.roles;
  new.status         := old.status;
  new.past_president := old.past_president;
  new.email          := old.email;
  new.id             := old.id;
  new.created_at     := old.created_at;
  new.joined_at      := old.joined_at;
  return new;
end;
$$;

drop trigger if exists profiles_protect_fields on public.profiles;
create trigger profiles_protect_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- 3b. Yeni kayıt olan kullanıcı için "onay bekliyor" profili oluştur.
--     Ön yüz signUp çağrısında options.data = { full_name, phone } göndermelidir.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, phone, email, status, roles, past_president)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    nullif(trim(new.raw_user_meta_data->>'phone'), ''),
    new.email,
    'pending', '{}', false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3c. Yoklama satırı güncellenince updated_at
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists attendance_touch on public.attendance;
create trigger attendance_touch
  before insert or update on public.attendance
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------

alter table public.profiles     enable row level security;
alter table public.terms        enable row level security;
alter table public.meetings     enable row level security;
alter table public.attendance   enable row level security;
alter table public.dues         enable row level security;
alter table public.charges      enable row level security;
alter table public.transactions enable row level security;
alter table public.projects     enable row level security;
alter table public.posts        enable row level security;

-- Tablo yetkileri (asıl sınır RLS politikalarıdır)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on all tables in schema public from anon;
grant select on public.projects to anon;   -- yalnızca public = true satırlar (politika aşağıda)

-- ---- profiles ----
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (public.is_active() or id = auth.uid());

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = auth.uid() and status = 'pending' and roles = '{}' and past_president = false);

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists profiles_update_admin on public.profiles;
create policy profiles_update_admin on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles for delete to authenticated
  using (public.is_admin());

-- ---- terms ----
drop policy if exists terms_select on public.terms;
create policy terms_select on public.terms for select to authenticated
  using (public.is_active());

drop policy if exists terms_insert on public.terms;
create policy terms_insert on public.terms for insert to authenticated
  with check (public.has_role('sekreter') or public.is_admin());

drop policy if exists terms_update on public.terms;
create policy terms_update on public.terms for update to authenticated
  using (public.has_role('sekreter') or public.has_role('sayman') or public.is_admin())
  with check (public.has_role('sekreter') or public.has_role('sayman') or public.is_admin());

drop policy if exists terms_delete on public.terms;
create policy terms_delete on public.terms for delete to authenticated
  using (public.is_admin());

-- ---- meetings ----
drop policy if exists meetings_select on public.meetings;
create policy meetings_select on public.meetings for select to authenticated
  using (public.is_active());

drop policy if exists meetings_write on public.meetings;
create policy meetings_write on public.meetings for all to authenticated
  using (public.has_role('sekreter') or public.is_admin())
  with check (public.has_role('sekreter') or public.is_admin());

-- ---- attendance ----
drop policy if exists attendance_select on public.attendance;
create policy attendance_select on public.attendance for select to authenticated
  using (public.has_role('sekreter') or public.can_view_all()
         or (member_id = auth.uid() and public.is_active()));

drop policy if exists attendance_write on public.attendance;
create policy attendance_write on public.attendance for all to authenticated
  using (public.has_role('sekreter') or public.is_admin())
  with check (public.has_role('sekreter') or public.is_admin());

-- ---- dues ----
drop policy if exists dues_select on public.dues;
create policy dues_select on public.dues for select to authenticated
  using (public.has_role('sayman') or public.can_view_all()
         or (public.is_active() and exists (
               select 1 from public.charges c where c.due_id = dues.id and c.member_id = auth.uid())));

drop policy if exists dues_write on public.dues;
create policy dues_write on public.dues for all to authenticated
  using (public.has_role('sayman') or public.is_admin())
  with check (public.has_role('sayman') or public.is_admin());

-- ---- charges ----
drop policy if exists charges_select on public.charges;
create policy charges_select on public.charges for select to authenticated
  using (public.has_role('sayman') or public.can_view_all()
         or (member_id = auth.uid() and public.is_active()));

drop policy if exists charges_write on public.charges;
create policy charges_write on public.charges for all to authenticated
  using (public.has_role('sayman') or public.is_admin())
  with check (public.has_role('sayman') or public.is_admin());

-- ---- transactions ----
drop policy if exists transactions_select on public.transactions;
create policy transactions_select on public.transactions for select to authenticated
  using (public.has_role('sayman') or public.can_view_all());

drop policy if exists transactions_write on public.transactions;
create policy transactions_write on public.transactions for all to authenticated
  using (public.has_role('sayman') or public.is_admin())
  with check (public.has_role('sayman') or public.is_admin());

-- ---- projects ----
drop policy if exists projects_select_public on public.projects;
create policy projects_select_public on public.projects for select to anon, authenticated
  using (public = true);

drop policy if exists projects_select on public.projects;
create policy projects_select on public.projects for select to authenticated
  using (public.has_role('hizmet') or public.can_view_all());

drop policy if exists projects_write on public.projects;
create policy projects_write on public.projects for all to authenticated
  using (public.has_role('hizmet') or public.is_admin())
  with check (public.has_role('hizmet') or public.is_admin());

-- ---- posts ----
drop policy if exists posts_select on public.posts;
create policy posts_select on public.posts for select to authenticated
  using (public.has_role('pr') or public.can_view_all());

drop policy if exists posts_write on public.posts;
create policy posts_write on public.posts for all to authenticated
  using (public.has_role('pr') or public.is_admin())
  with check (public.has_role('pr') or public.is_admin());

-- ---------------------------------------------------------------------
-- 5. STORAGE (fotoğraflar ve Instagram görselleri)
-- ---------------------------------------------------------------------
-- avatars: herkes okuyabilir; üye yalnızca "<kendi uid>/dosya.jpg" yoluna yazar; başkan her yere.
-- posts:   herkes okuyabilir (Instagram'ın görseli çekebilmesi için şart); pr/başkan yazar.

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true), ('posts', 'posts', true)
on conflict (id) do update set public = excluded.public;

drop policy if exists "avatars_read" on storage.objects;
create policy "avatars_read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'avatars');

drop policy if exists "avatars_insert" on storage.objects;
create policy "avatars_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars'
              and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

drop policy if exists "avatars_update" on storage.objects;
create policy "avatars_update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars'
         and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()))
  with check (bucket_id = 'avatars'
              and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

drop policy if exists "avatars_delete" on storage.objects;
create policy "avatars_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars'
         and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

drop policy if exists "posts_read" on storage.objects;
create policy "posts_read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'posts');

drop policy if exists "posts_insert" on storage.objects;
create policy "posts_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'posts' and (public.has_role('pr') or public.is_admin()));

drop policy if exists "posts_update" on storage.objects;
create policy "posts_update" on storage.objects for update to authenticated
  using (bucket_id = 'posts' and (public.has_role('pr') or public.is_admin()))
  with check (bucket_id = 'posts' and (public.has_role('pr') or public.is_admin()));

drop policy if exists "posts_delete" on storage.objects;
create policy "posts_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'posts' and (public.has_role('pr') or public.is_admin()));

-- ---------------------------------------------------------------------
-- 6. BAŞLANGIÇ VERİSİ: 2026-27 dönemi ve 24 toplantı
--    Toplantılar 2026-07-02'den itibaren 14 günde bir (Perşembe 19.30).
--    Kulüp toplantı no = 599 + dönem toplantı no (11. toplantı = 610. = 19 Kasım 2026).
-- ---------------------------------------------------------------------

insert into public.terms (name, start_date, meeting_count, club_meeting_offset, opening_balance, is_current)
select '2026-27', date '2026-07-02', 24, 599, 0, true
where not exists (select 1 from public.terms where name = '2026-27');

insert into public.meetings (term_id, term_no, club_no, date)
select t.id, n, t.club_meeting_offset + n, t.start_date + (n - 1) * 14
from public.terms t
cross join generate_series(1, 24) as n
where t.name = '2026-27'
on conflict (term_id, term_no) do nothing;

-- ---------------------------------------------------------------------
-- 7. İLK BAŞKAN
--    Önce sitedeki "Kayıt ol" formundan kendi hesabınızı açın, sonra
--    aşağıdaki satırın başındaki "-- " işaretini silip e-postanızı yazarak
--    yalnızca bu satırı çalıştırın:
-- ---------------------------------------------------------------------
-- update profiles set status='active', roles='{baskan}', title='Başkan' where email='ornek@eposta.com';

-- =====================================================================
-- -- v2  (Kasım 2026): Instagram ve kan grubu, kulüp etkinlikleri ve
--         katılım cevapları, duyurular, projelerin tüm üyelere açılması.
-- Bu bölüm de tekrar çalıştırılabilir. v1'i daha önce kurduysanız dosyanın
-- tamamını yeniden çalıştırmanız güvenlidir (veya yalnızca bu bölümü).
-- =====================================================================

-- ---------------------------------------------------------------------
-- v2.1 profiles.instagram
--      Üye kendisi düzenleyebilir. Koruma tetikleyicisi (protect_profile_fields)
--      yalnızca unvan/rol/durum/geçmiş başkan/e-posta/katılım tarihini kilitler,
--      bu yüzden tetikleyicide değişiklik gerekmez.
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists instagram text;

-- ---------------------------------------------------------------------
-- v2.2 profile_private: sağlık verisi (kan grubu). Diğer üyeler GÖREMEZ.
--      Okuma: üyenin kendisi, başkan, geçmiş başkanlar.
--      Yazma: üyenin kendisi, başkan.
-- ---------------------------------------------------------------------
create table if not exists public.profile_private (
  member_id  uuid primary key references public.profiles(id) on delete cascade,
  blood_type text,
  updated_at timestamptz not null default now(),
  constraint profile_private_blood_len_chk check (blood_type is null or char_length(blood_type) <= 12)
);

drop trigger if exists profile_private_touch on public.profile_private;
create trigger profile_private_touch
  before insert or update on public.profile_private
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- v2.3 club_events: kulüplerin (bizim ve diğer kulüplerin) etkinlik takvimi
-- ---------------------------------------------------------------------
create table if not exists public.club_events (
  id          uuid primary key default gen_random_uuid(),
  club        text not null,
  title       text not null,
  date        date not null,
  time        text,
  location    text,
  description text,
  link        text,
  created_by  uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists club_events_date_idx on public.club_events (date);

-- ---------------------------------------------------------------------
-- v2.4 club_event_rsvps: üyenin etkinliğe katılım cevabı
-- ---------------------------------------------------------------------
create table if not exists public.club_event_rsvps (
  event_id   uuid not null references public.club_events(id) on delete cascade,
  member_id  uuid not null references public.profiles(id) on delete cascade,
  status     text not null,
  note       text,
  updated_at timestamptz not null default now(),
  primary key (event_id, member_id),
  constraint club_event_rsvps_status_chk check (status in ('katiliyorum','katilamiyorum'))
);
create index if not exists club_event_rsvps_member_idx on public.club_event_rsvps (member_id);

drop trigger if exists club_event_rsvps_touch on public.club_event_rsvps;
create trigger club_event_rsvps_touch
  before insert or update on public.club_event_rsvps
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- v2.5 announcements: gönderilen duyuruların kaydı
--      sent_via: 'cihaz'  = ön yüz cihazın e-posta/SMS uygulamasını açtı (kaydı ön yüz ekler)
--                'sunucu' = "announce" Edge Function'ı gönderdi (kaydı fonksiyon ekler)
-- ---------------------------------------------------------------------
create table if not exists public.announcements (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null default 'diger',
  subject       text,
  body          text,
  channels      text[] not null default '{}',
  recipient_ids uuid[] not null default '{}',
  sent_via      text not null default 'cihaz',
  result        jsonb,
  created_by    uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  constraint announcements_kind_chk     check (kind in ('toplanti','etkinlik','proje','diger')),
  constraint announcements_sent_via_chk check (sent_via in ('cihaz','sunucu')),
  constraint announcements_channels_chk check (channels <@ array['email','sms']::text[])
);
create index if not exists announcements_created_idx on public.announcements (created_at desc);

-- ---------------------------------------------------------------------
-- v2.6 Yetkiler ve RLS
--      Supabase yeni tablolara anon'a da varsayılan yetki verir; geri alıyoruz.
-- ---------------------------------------------------------------------
alter table public.profile_private  enable row level security;
alter table public.club_events      enable row level security;
alter table public.club_event_rsvps enable row level security;
alter table public.announcements    enable row level security;

revoke all on public.profile_private, public.club_events, public.club_event_rsvps, public.announcements from anon;
grant select, insert, update, delete
  on public.profile_private, public.club_events, public.club_event_rsvps, public.announcements
  to authenticated;

-- ---- profile_private ----
drop policy if exists profile_private_select on public.profile_private;
create policy profile_private_select on public.profile_private for select to authenticated
  using (member_id = auth.uid() or public.can_view_all());

drop policy if exists profile_private_insert on public.profile_private;
create policy profile_private_insert on public.profile_private for insert to authenticated
  with check (member_id = auth.uid() or public.is_admin());

drop policy if exists profile_private_update on public.profile_private;
create policy profile_private_update on public.profile_private for update to authenticated
  using (member_id = auth.uid() or public.is_admin())
  with check (member_id = auth.uid() or public.is_admin());

drop policy if exists profile_private_delete on public.profile_private;
create policy profile_private_delete on public.profile_private for delete to authenticated
  using (member_id = auth.uid() or public.is_admin());

-- ---- club_events ----
drop policy if exists club_events_select on public.club_events;
create policy club_events_select on public.club_events for select to authenticated
  using (public.is_active());

drop policy if exists club_events_insert on public.club_events;
create policy club_events_insert on public.club_events for insert to authenticated
  with check (public.is_active() and (created_by = auth.uid() or public.is_admin()));

drop policy if exists club_events_update on public.club_events;
create policy club_events_update on public.club_events for update to authenticated
  using ((public.is_active() and created_by = auth.uid()) or public.is_admin())
  with check ((public.is_active() and created_by = auth.uid()) or public.is_admin());

drop policy if exists club_events_delete on public.club_events;
create policy club_events_delete on public.club_events for delete to authenticated
  using ((public.is_active() and created_by = auth.uid()) or public.is_admin());

-- ---- club_event_rsvps ----
drop policy if exists club_event_rsvps_select on public.club_event_rsvps;
create policy club_event_rsvps_select on public.club_event_rsvps for select to authenticated
  using (public.is_active());

drop policy if exists club_event_rsvps_insert on public.club_event_rsvps;
create policy club_event_rsvps_insert on public.club_event_rsvps for insert to authenticated
  with check (member_id = auth.uid() and public.is_active());

drop policy if exists club_event_rsvps_update on public.club_event_rsvps;
create policy club_event_rsvps_update on public.club_event_rsvps for update to authenticated
  using (member_id = auth.uid() and public.is_active())
  with check (member_id = auth.uid() and public.is_active());

drop policy if exists club_event_rsvps_delete on public.club_event_rsvps;
create policy club_event_rsvps_delete on public.club_event_rsvps for delete to authenticated
  using (member_id = auth.uid() and public.is_active());

-- ---- announcements ----
drop policy if exists announcements_select on public.announcements;
create policy announcements_select on public.announcements for select to authenticated
  using (public.is_admin() or public.has_role('sekreter') or public.has_role('pr') or public.can_view_all());

drop policy if exists announcements_insert on public.announcements;
create policy announcements_insert on public.announcements for insert to authenticated
  with check ((public.is_admin() or public.has_role('sekreter') or public.has_role('pr'))
              and created_by = auth.uid());

-- ---- projects: ortak aylık takvim için tüm aktif üyeler TÜM projeleri görür ----
--      (anon için "public = true" politikası projects_select_public aynen kalır)
drop policy if exists projects_select_members on public.projects;
create policy projects_select_members on public.projects for select to authenticated
  using (public.is_active());

-- =====================================================================
-- v3: misafir yoklaması, üyenin yoklamada başladığı toplantı, yetki etiketlerini gizleme
-- (Supabase SQL Editor'da bir kez çalıştırın; tekrar çalıştırmak zararsızdır.)
-- =====================================================================
alter table public.profiles add column if not exists hide_roles boolean not null default false;
alter table public.profiles add column if not exists start_meeting_id uuid references public.meetings(id) on delete set null;

create or replace function public.protect_profile_fields()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.is_admin() then
    return new;
  end if;
  if auth.uid() is null and current_user not in ('anon', 'authenticated') then
    return new;  -- SQL Editor (postgres) veya service_role
  end if;
  new.title            := old.title;
  new.roles            := old.roles;
  new.status           := old.status;
  new.past_president   := old.past_president;
  new.email            := old.email;
  new.id               := old.id;
  new.created_at       := old.created_at;
  new.joined_at        := old.joined_at;
  new.hide_roles       := old.hide_roles;
  new.start_meeting_id := old.start_meeting_id;
  return new;
end;
$$;

create table if not exists public.guests (
  id         uuid primary key default gen_random_uuid(),
  full_name  text not null,
  phone      text,
  email      text,
  note       text,
  created_at timestamptz not null default now()
);

create table if not exists public.guest_attendance (
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  guest_id   uuid not null references public.guests(id) on delete cascade,
  status     text not null,
  note       text,
  updated_at timestamptz not null default now(),
  primary key (meeting_id, guest_id),
  constraint guest_attendance_status_chk check (status in ('geldi','gelmedi','mazeretli'))
);
create index if not exists guest_attendance_guest_idx on public.guest_attendance (guest_id);

alter table public.guests           enable row level security;
alter table public.guest_attendance enable row level security;

drop policy if exists guests_select on public.guests;
create policy guests_select on public.guests for select to authenticated
  using (public.has_role('sekreter') or public.can_view_all());
drop policy if exists guests_write on public.guests;
create policy guests_write on public.guests for all to authenticated
  using (public.has_role('sekreter') or public.is_admin())
  with check (public.has_role('sekreter') or public.is_admin());

drop policy if exists guest_attendance_select on public.guest_attendance;
create policy guest_attendance_select on public.guest_attendance for select to authenticated
  using (public.has_role('sekreter') or public.can_view_all());
drop policy if exists guest_attendance_write on public.guest_attendance;
create policy guest_attendance_write on public.guest_attendance for all to authenticated
  using (public.has_role('sekreter') or public.is_admin())
  with check (public.has_role('sekreter') or public.is_admin());

-- =====================================================================
-- v4: Üye listesinde "siteye şifresini oluşturdu mu" belirteci
-- auth.users tarayıcıdan okunamaz; bu fonksiyon yalnızca evet/hayır ve son giriş tarihini verir.
-- Başkan, geçmiş dönem başkanları ve sekreter görür; diğerlerine boş döner.
-- =====================================================================
create or replace function public.member_accounts()
returns table (id uuid, has_password boolean, last_sign_in_at timestamptz)
language sql stable security definer set search_path = public, auth as $$
  select u.id, coalesce(u.encrypted_password, '') <> '', u.last_sign_in_at
  from auth.users u
  where public.can_view_all() or public.has_role('sekreter');
$$;
revoke all on function public.member_accounts() from public, anon;
grant execute on function public.member_accounts() to authenticated;

-- =====================================================================
-- v5: Doğum günü hatırlatması (her sabah 09.00'da başkan ve sekretere e-posta)
-- Önce birthday-reminder Edge Function'ını yükleyin ve "Verify JWT" ayarını kapatın.
-- =====================================================================
create table if not exists public.reminder_log (
  kind       text not null,
  day        date not null,
  created_at timestamptz not null default now(),
  primary key (kind, day)
);
alter table public.reminder_log enable row level security;  -- politika yok: yalnızca sunucu (service role) erişir

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.unschedule(jobid) from cron.job where jobname = 'birthday-reminder';
select cron.schedule(
  'birthday-reminder',
  '0 6 * * *',  -- 06.00 UTC = 09.00 Türkiye
  $$ select net.http_post(
       url     := 'https://fyjcgfbooajuljebxnil.supabase.co/functions/v1/birthday-reminder',
       headers := '{"Content-Type": "application/json"}'::jsonb,
       body    := '{}'::jsonb
     ); $$
);

-- =====================================================================
-- v6: Fotoğraf arşivi
-- Başkan, sekreter ve Halkla İlişkiler (pr) yükleme linki (albüm) açar; aktif üyeler giriş yapıp
-- fotoğraf yükler ve arşivi görür. Fotoğraflar "photos" adlı özel (herkese açık olmayan) depoda durur.
-- =====================================================================
create or replace function public.can_manage_albums()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or public.has_role('sekreter') or public.has_role('pr');
$$;
grant execute on function public.can_manage_albums() to authenticated;

create table if not exists public.albums (
  id         uuid primary key default gen_random_uuid(),
  type       text not null,
  name       text not null,
  date       date not null,
  cover_path text,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint albums_type_chk check (type in ('toplanti','ocakbasi','proje','etkinlik','diger'))
);
create index if not exists albums_type_date_idx on public.albums (type, date desc);

create table if not exists public.album_photos (
  id          uuid primary key default gen_random_uuid(),
  album_id    uuid not null references public.albums(id) on delete cascade,
  path        text not null,
  thumb_path  text not null,
  width       int,
  height      int,
  uploaded_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists album_photos_album_idx on public.album_photos (album_id, created_at);

-- İlk yüklenen fotoğraf albümün kapağı olur
create or replace function public.album_set_cover()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.albums set cover_path = new.thumb_path where id = new.album_id and cover_path is null;
  return new;
end;
$$;
drop trigger if exists album_photos_cover on public.album_photos;
create trigger album_photos_cover after insert on public.album_photos
  for each row execute function public.album_set_cover();

-- Kapak fotoğrafı silinirse sıradakini kapak yap
create or replace function public.album_fix_cover()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.albums a set cover_path = (
    select p.thumb_path from public.album_photos p where p.album_id = a.id order by p.created_at limit 1)
  where a.id = old.album_id and a.cover_path = old.thumb_path;
  return old;
end;
$$;
drop trigger if exists album_photos_uncover on public.album_photos;
create trigger album_photos_uncover after delete on public.album_photos
  for each row execute function public.album_fix_cover();

alter table public.albums       enable row level security;
alter table public.album_photos enable row level security;

drop policy if exists albums_select on public.albums;
create policy albums_select on public.albums for select to authenticated using (public.is_active());
drop policy if exists albums_write on public.albums;
create policy albums_write on public.albums for all to authenticated
  using (public.can_manage_albums()) with check (public.can_manage_albums());

drop policy if exists album_photos_select on public.album_photos;
create policy album_photos_select on public.album_photos for select to authenticated using (public.is_active());
drop policy if exists album_photos_insert on public.album_photos;
create policy album_photos_insert on public.album_photos for insert to authenticated
  with check (public.is_active() and uploaded_by = auth.uid());
drop policy if exists album_photos_delete on public.album_photos;
create policy album_photos_delete on public.album_photos for delete to authenticated
  using (uploaded_by = auth.uid() or public.can_manage_albums());

-- Depo: özel, en fazla 10 MB, yalnızca JPEG (tarayıcı yüklemeden önce JPEG'e çevirir)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 10485760, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "photos_read" on storage.objects;
create policy "photos_read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.is_active());
drop policy if exists "photos_insert" on storage.objects;
create policy "photos_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and public.is_active());
drop policy if exists "photos_delete" on storage.objects;
create policy "photos_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (owner = auth.uid() or public.can_manage_albums()));

-- =====================================================================
-- v7: Gizli site sahibi (en yetkili hesap)
-- app_owners tablosundaki hesap her şeyi düzenleyebilir; başkan dahil hiç kimse onun yetkilerini,
-- durumunu ya da unvanını değiştiremez veya hesabını silemez. Tablo tarayıcıdan okunamaz ve
-- arayüzde hiçbir yerde gösterilmez. Sahip hesap SQL Editor'dan ayrıca eklenir (e-posta bu dosyada tutulmaz).
-- =====================================================================
create table if not exists public.app_owners (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.app_owners enable row level security;  -- politika yok: kimse okuyamaz/yazamaz

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_owners where user_id = auth.uid());
$$;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

-- Sahip, başkanın tüm yetkilerine sahiptir (rolü kaldırılsa bile)
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role('baskan') or public.is_owner();
$$;

create or replace function public.protect_profile_fields()
returns trigger language plpgsql set search_path = public as $$
begin
  -- Sahip hesabın yetki ve kimlik alanlarını kendisinden başkası değiştiremez
  if auth.uid() is not null and not public.is_owner()
     and exists (select 1 from public.app_owners where user_id = old.id) then
    new.title            := old.title;
    new.roles            := old.roles;
    new.status           := old.status;
    new.past_president   := old.past_president;
    new.hide_roles       := old.hide_roles;
    new.email            := old.email;
    new.id               := old.id;
    new.created_at       := old.created_at;
    return new;
  end if;
  if public.is_admin() then
    return new;
  end if;
  if auth.uid() is null and current_user not in ('anon', 'authenticated') then
    return new;  -- SQL Editor (postgres) veya service_role
  end if;
  new.title            := old.title;
  new.roles            := old.roles;
  new.status           := old.status;
  new.past_president   := old.past_president;
  new.email            := old.email;
  new.id               := old.id;
  new.created_at       := old.created_at;
  new.joined_at        := old.joined_at;
  new.hide_roles       := old.hide_roles;
  new.start_meeting_id := old.start_meeting_id;
  return new;
end;
$$;

-- Sahip hesabın profili silinemez
drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles for delete to authenticated
  using (public.is_admin() and not exists (select 1 from public.app_owners o where o.user_id = profiles.id));

-- =====================================================================
-- v8: Site başvuruları (misafir üye, iletişim, panel kaydı)
-- basvuru Edge Function'ı her başvuruyu buraya kaydeder ve kulüp Gmail'ine iletir.
-- Yalnızca başkan, sekreter ve geçmiş dönem başkanları okuyabilir; tarayıcıdan yazılamaz.
-- =====================================================================
create table if not exists public.applications (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null default 'iletisim',
  subject    text not null,
  body       text not null,
  reply_to   text,
  page       text,
  ip         text,
  emailed    boolean not null default false,
  created_at timestamptz not null default now(),
  constraint applications_kind_chk check (kind in ('misafir','iletisim','panel'))
);
create index if not exists applications_created_idx on public.applications (created_at desc);
create index if not exists applications_ip_idx on public.applications (ip, created_at);
alter table public.applications enable row level security;
drop policy if exists applications_select on public.applications;
create policy applications_select on public.applications for select to authenticated
  using (public.has_role('sekreter') or public.can_view_all());

-- =====================================================================
-- v9: Asbaşkan rolü — tüm yönetim panellerini görür, hiçbirini düzenleyemez
-- =====================================================================
alter table public.profiles drop constraint if exists profiles_roles_chk;
alter table public.profiles add constraint profiles_roles_chk
  check (roles <@ array['baskan','asbaskan','sayman','sekreter','pr','hizmet']::text[]);

-- Okuma yetkisi: başkan/sahip, geçmiş dönem başkanları ve asbaşkan (yazma yetkileri değişmez)
create or replace function public.can_view_all()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'active' and (p.past_president or 'asbaskan' = any(p.roles)));
$$;

-- =====================================================================
-- v10: Duyurular yalnızca başkan ve sekreterde (HİTK/pr çıkarıldı)
-- =====================================================================
drop policy if exists announcements_select on public.announcements;
create policy announcements_select on public.announcements for select to authenticated
  using (public.is_admin() or public.has_role('sekreter') or public.can_view_all());
drop policy if exists announcements_insert on public.announcements;
create policy announcements_insert on public.announcements for insert to authenticated
  with check ((public.is_admin() or public.has_role('sekreter')) and created_by = auth.uid());

-- =====================================================================
-- v11: Bağışlar (Rotary Vakfı vb.) ve proje formları
-- Kasaya "Bağış" kategorisinde gider girilince bağış listesine kendiliğinden aktarılır.
-- Bağışlar: sayman ve başkan yönetir. Proje formları: hizmet (HPK), sekreter ve başkan yönetir.
-- =====================================================================
alter table public.transactions add column if not exists donation_fund text;
alter table public.transactions add column if not exists donation_for  text;

create table if not exists public.donations (
  id               uuid primary key default gen_random_uuid(),
  tx_id            uuid unique references public.transactions(id) on delete cascade,
  date             date not null default current_date,
  fund             text,
  on_behalf        text,
  amount           numeric(12,2) not null check (amount > 0),
  note             text,
  district_form_at date,
  created_at       timestamptz not null default now()
);
create index if not exists donations_date_idx on public.donations (date desc);

create or replace function public.tx_to_donation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'gider' and new.category = 'Bağış' then
    insert into public.donations (tx_id, date, fund, on_behalf, amount, note)
    values (new.id, new.date, new.donation_fund, new.donation_for, new.amount, new.description)
    on conflict (tx_id) do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists transactions_to_donation on public.transactions;
create trigger transactions_to_donation after insert on public.transactions
  for each row execute function public.tx_to_donation();

alter table public.donations enable row level security;
drop policy if exists donations_select on public.donations;
create policy donations_select on public.donations for select to authenticated
  using (public.has_role('sayman') or public.can_view_all());
drop policy if exists donations_write on public.donations;
create policy donations_write on public.donations for all to authenticated
  using (public.has_role('sayman') or public.is_admin())
  with check (public.has_role('sayman') or public.is_admin());

-- Proje formları: komite ve bölgeye proje formunun girildiği tarih
alter table public.projects add column if not exists committee text;
alter table public.projects add column if not exists form_submitted_at date;

-- Sekreter de projeleri görür ve proje formu bilgisini işaretleyebilir
drop policy if exists projects_select on public.projects;
create policy projects_select on public.projects for select to authenticated
  using (public.has_role('hizmet') or public.has_role('sekreter') or public.can_view_all());
drop policy if exists projects_update_sekreter on public.projects;
create policy projects_update_sekreter on public.projects for update to authenticated
  using (public.has_role('sekreter')) with check (public.has_role('sekreter'));

-- =====================================================================
-- v12: Sekreter "Proje formları" sayfasından proje ekleyebilir
-- =====================================================================
drop policy if exists projects_insert_sekreter on public.projects;
create policy projects_insert_sekreter on public.projects for insert to authenticated
  with check (public.has_role('sekreter'));

-- =====================================================================
-- v13: Kasa takibi Excel düzenine göre
-- Kasa hareketine ödeyen / ödemeyi yapan kişi, etkinlik-proje adı ve misafirin toplantısı eklenir.
-- Bağış yapılan fon artık kalemin parçası ("Bağış – PolioPlus"); bu kalemler Bağışlar listesine düşer.
-- =====================================================================
alter table public.transactions add column if not exists person     text;
alter table public.transactions add column if not exists group_name text;
alter table public.transactions add column if not exists meeting_no int;

create or replace function public.tx_to_donation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'gider' and (new.category = 'Bağış' or new.category like 'Bağış – %') then
    insert into public.donations (tx_id, date, fund, on_behalf, amount, note)
    values (new.id, new.date,
            coalesce(new.donation_fund, nullif(substring(new.category from 'Bağış – (.*)$'), '')),
            new.donation_for, new.amount, new.description)
    on conflict (tx_id) do nothing;
  end if;
  return new;
end;
$$;

-- Eski "Bağış" kategorili giderleri yeni kalem adına taşı
update public.transactions set category = 'Bağış – ' || donation_fund
 where kind = 'gider' and category = 'Bağış' and donation_fund is not null;
-- Eski kategori adlarını Excel'deki kalemlere eşle
update public.transactions set category = 'Etkinlik gideri'         where kind = 'gider' and category = 'Etkinlik';
update public.transactions set category = 'Proje gideri'            where kind = 'gider' and category = 'Proje';
update public.transactions set category = 'Bölge katkı payı (BKP)'  where kind = 'gider' and category = 'Bölge katkı payı';
update public.transactions set category = 'Bağış geliri'            where kind = 'gelir' and category = 'Bağış';

-- =====================================================================
-- v14: "Üye tahsilatı" kalemi "Üye aidat tahsilatı" oldu
-- =====================================================================
update public.transactions set category = 'Üye aidat tahsilatı' where category = 'Üye tahsilatı';

-- =====================================================================
-- v15: Kasada etkinlik ve projeler (önce adıyla açılır, gelir/giderleri içinden girilir)
-- =====================================================================
create table if not exists public.kasa_groups (
  id         uuid primary key default gen_random_uuid(),
  term_id    uuid references public.terms(id) on delete cascade,
  kind       text not null check (kind in ('etkinlik','proje')),
  name       text not null,
  created_at timestamptz not null default now(),
  unique (term_id, kind, name)
);
alter table public.kasa_groups enable row level security;
drop policy if exists kasa_groups_select on public.kasa_groups;
create policy kasa_groups_select on public.kasa_groups for select to authenticated
  using (public.has_role('sayman') or public.can_view_all());
drop policy if exists kasa_groups_write on public.kasa_groups;
create policy kasa_groups_write on public.kasa_groups for all to authenticated
  using (public.has_role('sayman') or public.is_admin())
  with check (public.has_role('sayman') or public.is_admin());

-- Excel'deki "Proje x" sayfasında yer alan önceki dönem borç ödemeleri kendi kaydı altında toplansın
update public.transactions set group_name = 'Önceki dönemden kalan borçlar'
 where category = 'Proje gideri' and group_name is null and description like '%önceki dönemden kalan borç%';

-- Kasadaki mevcut etkinlik/proje adlarını listeye ekle
insert into public.kasa_groups (term_id, kind, name)
select distinct term_id, case when category like 'Proje%' then 'proje' else 'etkinlik' end, group_name
  from public.transactions
 where group_name is not null and (category like 'Proje%' or category like 'Etkinlik%')
on conflict do nothing;

select kind, name from public.kasa_groups order by kind, name;

-- =====================================================================
-- v16: Önceki dönem borç ödemeleri proje değil; normal kasa gideri ("Diğer gider")
-- =====================================================================
update public.transactions set group_name = null, category = 'Diğer gider'
 where group_name = 'Önceki dönemden kalan borçlar';
delete from public.kasa_groups where name = 'Önceki dönemden kalan borçlar';

select kind, name from public.kasa_groups order by kind, name;

-- =====================================================================
-- v17: Rozet satışı alanları, borç ödemeleri ve "Parti" adı
-- (Aidat taksitleri ve Excel'deki ödemeler kişisel veri içerdiği için ayrı, depoya girmeyen bir SQL ile işlendi.)
-- =====================================================================
alter table public.transactions add column if not exists badge      text;
alter table public.transactions add column if not exists qty        int;
alter table public.transactions add column if not exists unit_price numeric(12,2);

update public.transactions set group_name = null, category = 'Diğer gider'
 where group_name = 'Önceki dönemden kalan borçlar';
delete from public.kasa_groups where name = 'Önceki dönemden kalan borçlar';

update public.transactions set group_name = 'Döneme Merhaba Partisi' where group_name = 'Parti' and category like 'Etkinlik%';
update public.kasa_groups  set name = 'Döneme Merhaba Partisi' where name = 'Parti' and kind = 'etkinlik';

-- =====================================================================
-- v18: Panel hesabı (e-postası) olmayan üyeler de listeye eklenebilsin
-- (Eklenen üyeler kişisel veri içerdiği için ayrı bir SQL ile işlendi.)
-- =====================================================================
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.profiles'::regclass and contype = 'f' and confrelid = 'auth.users'::regclass;
  if c is not null then execute format('alter table public.profiles drop constraint %I', c); end if;
end $$;
alter table public.profiles alter column id set default gen_random_uuid();

-- =====================================================================
-- v20: HİTK site düzenleme paneli — istekler, yapay zekâ yanıtları ve yayın kayıtları
-- =====================================================================
create table if not exists public.site_edits (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  session_id    uuid not null,
  user_id       uuid,
  user_name     text,
  prompt        text not null,
  reply         text,
  edits         jsonb not null default '[]'::jsonb,
  status        text not null default 'onerildi',
  error         text,
  revert_of     uuid references public.site_edits(id) on delete set null,
  commit_urls   text[],
  published_at  timestamptz,
  model         text,
  input_tokens  int,
  output_tokens int,
  constraint site_edits_status_chk check (status in ('onerildi','yayinlandi','reddedildi','hata','yanit'))
);
create index if not exists site_edits_created_idx on public.site_edits (created_at desc);
create index if not exists site_edits_session_idx on public.site_edits (session_id, created_at);
alter table public.site_edits enable row level security;
-- Okuma: HİTK görevlisi (ve kulüp sahibi hesap). Yazma yalnızca site-edit fonksiyonu (service role) üzerinden.
drop policy if exists site_edits_select on public.site_edits;
create policy site_edits_select on public.site_edits for select to authenticated
  using (public.has_role('pr') or public.is_owner());

-- =====================================================================
-- v21: Toplantı numaraları bir ileri (19 Kasım 2026 = kulübün 611., dönemin 12. toplantısı)
-- =====================================================================
do $$
declare t uuid;
begin
  select id into t from public.terms where is_current;
  -- benzersizlik kısıtı çakışmasın diye iki adımda
  update public.meetings set term_no = term_no + 1000 where term_id = t;
  update public.meetings set term_no = term_no - 999, club_no = club_no + 1 where term_id = t;
  update public.terms set club_meeting_offset = club_meeting_offset + 1 where id = t;
  -- Kasadaki misafir ücretleri kulüp toplantı numarasıyla tutuluyor
  update public.transactions set meeting_no = meeting_no + 1 where term_id = t and meeting_no is not null;
end $$;

select term_no, club_no, date from public.meetings
 where term_id = (select id from public.terms where is_current) and date between '2026-11-01' and '2026-12-01' order by date;

-- =====================================================================
-- v22: Toplantı tarihleri (WhatsApp duyurularına göre) ve tür etiketi
-- =====================================================================
alter table public.meetings add column if not exists label text;   -- ör. "Rotary ortak", "Yaz ortak", "BRT ziyareti"
-- 2026-27 için uygulanan veri düzeltmeleri (yalnızca bu dönem):
--   600 eklendi (5 Temmuz), 601 23 Tem, 602 6 Ağu, 603 20 Ağu, 604 3 Eyl, 605 17 Eyl, 606 15 Eyl,
--   607 1 Eki, 608 15 Eki, 609 27 Eki, 610 7 Kas, 611 19 Kas; meeting_count = toplantı satırı sayısı.

-- =====================================================================
-- v23: Kulüp geneli ayarlar (ör. aidat hatırlatmasındaki ödeme bilgisi: key = 'wa_pay')
-- =====================================================================
create table if not exists public.app_settings (
  key        text primary key,
  value      text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.app_settings enable row level security;
drop policy if exists app_settings_select on public.app_settings;
create policy app_settings_select on public.app_settings for select to authenticated using (public.is_active());
drop policy if exists app_settings_write on public.app_settings;
create policy app_settings_write on public.app_settings for all to authenticated
  using (public.has_role('sayman') or public.is_admin())
  with check (public.has_role('sayman') or public.is_admin());
-- Değer panelden (Aidat hatırlatma → Ödeme bilgisi → Değiştir) girilir; kişisel bilgi olduğu için burada tutulmaz.

-- =====================================================================
-- v24: Anasayfa yönetim/komite fotoğrafları panelden güncel gelir (yalnızca istenen isimler, aktif üyeler)
-- =====================================================================
create or replace function public.public_member_photos(names text[])
returns table(full_name text, photo_url text)
language sql stable security definer set search_path = public as $$
  select p.full_name, p.photo_url from public.profiles p
   where p.status = 'active' and p.full_name = any(names)
     and coalesce(p.photo_url, '') like 'http%';
$$;
revoke all on function public.public_member_photos(text[]) from public;
grant execute on function public.public_member_photos(text[]) to anon, authenticated;

-- =====================================================================
-- v25: Instagram ocakbaşı ev sahibi listesi için misafir adları (telefon/e-posta olmadan)
-- =====================================================================
create or replace function public.guest_names()
returns table(full_name text)
language sql stable security definer set search_path = public as $$
  select g.full_name from public.guests g
   where public.has_role('pr') or public.has_role('sekreter') or public.can_view_all()
   order by g.full_name;
$$;
revoke all on function public.guest_names() from public;
grant execute on function public.guest_names() to authenticated;

-- =====================================================================
-- v26: Komite başkanlığı rolleri (panel yetkileri ve üye listesinde görev olarak görünür)
-- =====================================================================
alter table public.profiles drop constraint if exists profiles_roles_chk;
alter table public.profiles add constraint profiles_roles_chk
  check (roles <@ array['baskan','asbaskan','sayman','sekreter','pr','hizmet','uyelik','uluslararasi','kulup','meslek','afet','hobi','interact']::text[]);

-- =====================================================================
-- v27: Başkan Mektubu (panelde hazırlanır, PDF indirilir, yalnızca Başkan yayınlar)
-- =====================================================================
create or replace function public.letter_editor()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or public.has_role('sekreter') or public.has_role('kulup');
$$;
revoke all on function public.letter_editor() from public, anon;
grant execute on function public.letter_editor() to authenticated;

create table if not exists public.letters (
  id              uuid primary key default gen_random_uuid(),
  term_id         uuid not null references public.terms(id) on delete cascade,
  issue_no        int  not null check (issue_no > 0),
  period          text not null default '',
  status          text not null default 'taslak',
  pages           jsonb not null default '[]'::jsonb,
  folders         jsonb not null default '{}'::jsonb,
  published_pages jsonb,
  published_at    timestamptz,
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  constraint letters_status_chk check (status in ('taslak','yayinda')),
  constraint letters_issue_uniq unique (term_id, issue_no)
);
alter table public.letters enable row level security;

-- Yayın alanlarını (status, published_pages, published_at) yalnızca yayın fonksiyonları değiştirir.
create or replace function public.letters_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if coalesce(current_setting('app.letter_publish', true), '') <> '1' then
    if tg_op = 'INSERT' then
      new.status := 'taslak'; new.published_pages := null; new.published_at := null;
    else
      new.status := old.status; new.published_pages := old.published_pages; new.published_at := old.published_at;
    end if;
  end if;
  new.updated_at := clock_timestamp();  -- her kayıtta farklı damga (çakışma kontrolü buna dayanır)
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;
drop trigger if exists letters_guard on public.letters;
create trigger letters_guard before insert or update on public.letters
  for each row execute function public.letters_guard();

drop policy if exists letters_select_anon on public.letters;
create policy letters_select_anon on public.letters for select to anon using (status = 'yayinda');
drop policy if exists letters_select on public.letters;
-- Giriş yapmış üyeler taslağı (pages, folders) görmesin: sitede yayın anon olarak okunur.
create policy letters_select on public.letters for select to authenticated
  using (public.letter_editor() or public.can_view_all());
drop policy if exists letters_insert on public.letters;
create policy letters_insert on public.letters for insert to authenticated with check (public.letter_editor());
drop policy if exists letters_update on public.letters;
create policy letters_update on public.letters for update to authenticated
  using (public.letter_editor()) with check (public.letter_editor());
drop policy if exists letters_delete on public.letters;
create policy letters_delete on public.letters for delete to authenticated using (public.is_admin());

-- Ziyaretçi (anon) yalnızca yayın sütunlarını görür; taslak içerik (pages, folders) kapalı.
revoke all on public.letters from anon;
grant select (id, term_id, issue_no, period, status, published_pages, published_at) on public.letters to anon;
grant select, insert, update, delete on public.letters to authenticated;

create or replace function public.publish_letter(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnızca Başkan yayınlayabilir'; end if;
  perform set_config('app.letter_publish', '1', true);
  update public.letters set status = 'yayinda', published_pages = pages, published_at = now() where id = p_id;
  if not found then raise exception 'Mektup bulunamadı'; end if;
end $$;
create or replace function public.unpublish_letter(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnızca Başkan yayından kaldırabilir'; end if;
  perform set_config('app.letter_publish', '1', true);
  update public.letters set status = 'taslak', published_pages = null, published_at = null where id = p_id;
  if not found then raise exception 'Mektup bulunamadı'; end if;
end $$;
revoke all on function public.publish_letter(uuid) from public, anon;
revoke all on function public.unpublish_letter(uuid) from public, anon;
grant execute on function public.publish_letter(uuid) to authenticated;
grant execute on function public.unpublish_letter(uuid) to authenticated;

-- Mektup görselleri: herkes okur, yalnızca düzenleyiciler yazar/siler.
insert into storage.buckets (id, name, public) values ('letters', 'letters', true) on conflict (id) do nothing;
drop policy if exists "letters_read" on storage.objects;
create policy "letters_read" on storage.objects for select to anon, authenticated using (bucket_id = 'letters');
drop policy if exists "letters_insert" on storage.objects;
create policy "letters_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'letters' and public.letter_editor());
drop policy if exists "letters_update" on storage.objects;
create policy "letters_update" on storage.objects for update to authenticated
  using (bucket_id = 'letters' and public.letter_editor());
drop policy if exists "letters_delete" on storage.objects;
create policy "letters_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'letters' and public.letter_editor());

-- Misafir adları (Anıttepeliler Köşesi için) Kulüp Hizmetleri'ne de açık.
create or replace function public.guest_names()
returns table(full_name text)
language sql stable security definer set search_path = public as $$
  select g.full_name from public.guests g
   where public.has_role('pr') or public.has_role('sekreter') or public.has_role('kulup') or public.can_view_all()
   order by g.full_name;
$$;

-- Künye: Rotary ve bölge yöneticileri (herkese açık görevler). Kulüp yönetim kurulu panelden okunur.
insert into public.app_settings (key, value) values ('letter_kunye', '[
 {"title":"Uluslararası Rotary Kurucusu","name":"Paul HARRIS"},
 {"title":"Uluslararası Rotary Başkanı","name":"Rtn. Olayinka Hakeem BABALOLA"},
 {"title":"UR Bölge 2430 Guvernörü","name":"Rtn. Orhan ULUDAĞ & Zeynep"},
 {"title":"UR Bölge 2430 Bölge Rotaract Temsilcisi","name":"Rtn. Rtc. Alper ABACIGİL & Irmak"},
 {"title":"1.Grup Kulüplerinden Sorumlu BRT Yardımcısı","name":"Rtc. Mert TOKTAŞ"}
]') on conflict (key) do nothing;
drop policy if exists app_settings_write on public.app_settings;
create policy app_settings_write on public.app_settings for all to authenticated
  using (public.has_role('sayman') or public.is_admin() or (key = 'letter_kunye' and public.letter_editor()))
  with check (public.has_role('sayman') or public.is_admin() or (key = 'letter_kunye' and public.letter_editor()));

-- =====================================================================
-- v28: Başkan Mektubu yeniden yayın: ilk yayın tarihi korunur (sitede sıra ve dönem kaymasın)
-- ==============================================================
-- =====================================================================
create or replace function public.publish_letter(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnızca Başkan yayınlayabilir'; end if;
  perform set_config('app.letter_publish', '1', true);
  update public.letters set status = 'yayinda', published_pages = pages, published_at = coalesce(published_at, now()) where id = p_id;
  if not found then raise exception 'Mektup bulunamadı'; end if;
end $$;
revoke all on function public.publish_letter(uuid) from public, anon;
grant execute on function public.publish_letter(uuid) to authenticated;
=======
-- v29: Üye-Misafir listesi (misafir adları tüm aktif üyelere) ve komite paneli notları
-- =====================================================================
create or replace function public.guest_names()
returns table(full_name text)
language sql stable security definer set search_path = public as $$
  select g.full_name from public.guests g
   where public.is_active()
   order by g.full_name;
$$;
-- Komite notları: app_settings anahtarı komite_notes_<rol>; yalnızca o komitenin başkanı ya da Başkan yazar.
drop policy if exists app_settings_write on public.app_settings;
create policy app_settings_write on public.app_settings for all to authenticated
  using (public.has_role('sayman') or public.is_admin()
         or (key = 'letter_kunye' and public.letter_editor())
         or (key like 'komite\_notes\_%' and public.has_role(substr(key, 14))))
  with check (public.has_role('sayman') or public.is_admin()
         or (key = 'letter_kunye' and public.letter_editor())
         or (key like 'komite\_notes\_%' and public.has_role(substr(key, 14))));

-- =====================================================================
-- v30: Duyurular misafirlere de gider: duyuru yapan HİTK misafir iletişim bilgilerini okuyabilir
-- =====================================================================
drop policy if exists guests_select on public.guests;
create policy guests_select on public.guests for select to authenticated
  using (public.has_role('sekreter') or public.has_role('pr') or public.can_view_all());

-- =====================================================================
-- v31: Tüm komite başkanları misafir iletişim bilgilerini görür (üye bilgileri zaten tüm üyelere açık)
-- =====================================================================
create or replace function public.is_committee_chair()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.status = 'active'
                   and p.roles && array['hizmet','uyelik','uluslararasi','pr','kulup','meslek','afet','hobi','interact']::text[]);
$$;
revoke all on function public.is_committee_chair() from public, anon;
grant execute on function public.is_committee_chair() to authenticated;
drop policy if exists guests_select on public.guests;
create policy guests_select on public.guests for select to authenticated
  using (public.has_role('sekreter') or public.is_committee_chair() or public.can_view_all());

-- =====================================================================
-- v32: Anasayfa komite başkanları panelden: aktif üyelerin komite rolleri (yalnızca ad, rol, fotoğraf)
-- =====================================================================
create or replace function public.public_committee_chairs()
returns table(role text, full_name text, photo_url text)
language sql stable security definer set search_path = public as $$
  select r.role, p.full_name, p.photo_url
    from public.profiles p
    cross join lateral unnest(p.roles) as r(role)
   where p.status = 'active' and coalesce(p.hide_roles, false) = false
     and r.role = any(array['hizmet','uyelik','uluslararasi','pr','kulup','meslek','afet','hobi','interact'])
   order by p.full_name;
$$;
revoke all on function public.public_committee_chairs() from public;
grant execute on function public.public_committee_chairs() to anon, authenticated;

-- =====================================================================
-- v33: Misafiri üye yap (Başkan/sahip). Profil davetle oluşturulduktan sonra çağrılır:
--      üyelik tarihinden sonraki taksitler borç olur, misafir devamı üyeye aktarılır, misafir kaydı silinir.
-- =====================================================================
create or replace function public.convert_guest(p_guest uuid, p_member uuid, p_joined date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_att int := 0; v_ch int := 0; v_first uuid;
begin
  if not public.is_admin() then raise exception 'Üye almak için Başkan yetkisi gerekiyor'; end if;
  if not exists (select 1 from public.guests where id = p_guest) then raise exception 'Misafir bulunamadı'; end if;
  if not exists (select 1 from public.profiles where id = p_member) then raise exception 'Üye profili bulunamadı'; end if;
  -- Devam: misafirken katıldığı toplantılar üyenin yoklamasına aktarılır
  insert into public.attendance (meeting_id, member_id, status, note)
    select ga.meeting_id, p_member, ga.status, ga.note from public.guest_attendance ga where ga.guest_id = p_guest
  on conflict (meeting_id, member_id) do nothing;
  get diagnostics v_att = row_count;
  -- Devam oranı misafir olarak geldiği ilk toplantıdan (yoksa üyelik tarihinden sonraki ilk toplantıdan) başlar
  select m.id into v_first from public.guest_attendance ga join public.meetings m on m.id = ga.meeting_id
   where ga.guest_id = p_guest order by m.date nulls last, m.term_no limit 1;
  if v_first is null then
    select m.id into v_first from public.meetings m where m.date >= p_joined order by m.date, m.term_no limit 1;
  end if;
  update public.profiles set joined_at = p_joined, start_meeting_id = coalesce(v_first, start_meeting_id) where id = p_member;
  -- Aidat: son ödeme tarihi üyelik tarihinden sonra (ya da aynı gün) olan taksitler borç olarak eklenir
  insert into public.charges (due_id, member_id, amount)
    select d.id, p_member, d.amount from public.dues d where d.due_date >= p_joined
  on conflict (due_id, member_id) do nothing;
  get diagnostics v_ch = row_count;
  delete from public.guests where id = p_guest;
  return jsonb_build_object('attendance', v_att, 'charges', v_ch);
end $$;
revoke all on function public.convert_guest(uuid, uuid, date) from public, anon;
grant execute on function public.convert_guest(uuid, uuid, date) to authenticated;

-- =====================================================================
-- v34: Başkan Mektubu'nu Sekreter yerine HİTK hazırlar; Sekreter bağışları görüntüler
-- =====================================================================
create or replace function public.letter_editor()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or public.has_role('pr') or public.has_role('kulup');
$$;
drop policy if exists donations_select on public.donations;
create policy donations_select on public.donations for select to authenticated
  using (public.has_role('sayman') or public.has_role('sekreter') or public.can_view_all());

-- =====================================================================
-- v35: Yönetim kurulu üyesi görevi (ykuye): özel paneli yok, üye görünümü; listede YK etiketi
-- =====================================================================
alter table public.profiles drop constraint if exists profiles_roles_chk;
alter table public.profiles add constraint profiles_roles_chk
  check (roles <@ array['baskan','asbaskan','sayman','sekreter','ykuye','pr','hizmet','uyelik','uluslararasi','kulup','meslek','afet','hobi','interact']::text[]);

-- =====================================================================
-- v36: Gelecek dönemi planla (2027-28 taslak dönemi)
--      Pasif dönem satırı; dönem tablolarına "aktif dönem ya da planlayıcı" kapısı.
--      Planlayıcı = asbaşkan ya da site sahibi (başkan ve GDB değil).
-- =====================================================================
create or replace function public.is_planner()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role('asbaskan') or public.is_owner();
$$;
create or replace function public.term_is_current(p_term uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_term is null or exists (select 1 from public.terms t where t.id = p_term and t.is_current);
$$;
revoke all on function public.is_planner(), public.term_is_current(uuid) from public;
grant execute on function public.is_planner() to authenticated;
grant execute on function public.term_is_current(uuid) to anon, authenticated;

-- Plan dönemi (yoksa oluşturur). Yalnızca planlayıcı.
create or replace function public.ensure_plan_term()
returns public.terms language plpgsql security definer set search_path = public as $$
declare c public.terms; p public.terms;
begin
  if not public.is_planner() then raise exception 'Planlama yalnızca asbaşkana açık'; end if;
  select * into p from public.terms where name = '2027-28';
  if found then return p; end if;
  select * into c from public.terms where is_current;
  insert into public.terms (name, start_date, meeting_count, club_meeting_offset, opening_balance, is_current)
  values ('2027-28', date '2027-07-01', 24, coalesce(c.club_meeting_offset + c.meeting_count, 599), 0, false)
  returning * into p;
  return p;
end $$;
revoke all on function public.ensure_plan_term() from public, anon;
grant execute on function public.ensure_plan_term() to authenticated;

-- Projelere dönem
alter table public.projects add column if not exists term_id uuid references public.terms(id) on delete set null;
create index if not exists projects_term_idx on public.projects (term_id);

-- Dönemi boş eski kayıtlar aktif döneme bağlanır
update public.dues         set term_id = (select id from public.terms where is_current) where term_id is null;
update public.transactions set term_id = (select id from public.terms where is_current) where term_id is null;
update public.kasa_groups  set term_id = (select id from public.terms where is_current) where term_id is null;
update public.projects     set term_id = (select id from public.terms where is_current) where term_id is null;

-- Kapı: aktif olmayan dönemin satırlarını yalnızca planlayıcı okur/yazar
drop policy if exists dues_term_gate on public.dues;
create policy dues_term_gate on public.dues as restrictive for all to authenticated
  using (public.term_is_current(term_id) or public.is_planner()) with check (public.term_is_current(term_id) or public.is_planner());
drop policy if exists transactions_term_gate on public.transactions;
create policy transactions_term_gate on public.transactions as restrictive for all to authenticated
  using (public.term_is_current(term_id) or public.is_planner()) with check (public.term_is_current(term_id) or public.is_planner());
drop policy if exists kasa_groups_term_gate on public.kasa_groups;
create policy kasa_groups_term_gate on public.kasa_groups as restrictive for all to authenticated
  using (public.term_is_current(term_id) or public.is_planner()) with check (public.term_is_current(term_id) or public.is_planner());
drop policy if exists projects_term_gate on public.projects;
create policy projects_term_gate on public.projects as restrictive for all to authenticated
  using (public.term_is_current(term_id) or public.is_planner()) with check (public.term_is_current(term_id) or public.is_planner());
drop policy if exists projects_anon_gate on public.projects;
create policy projects_anon_gate on public.projects as restrictive for select to anon
  using (public.term_is_current(term_id));
-- charges kapısı dues politikalarını tetiklemesin (dues_select charges okur → sonsuz döngü): security definer yardımcı
create or replace function public.due_term_ok(p_due uuid)
returns boolean language sql stable security definer set search_path = public as $
  select exists (select 1 from public.dues d where d.id = p_due and (public.term_is_current(d.term_id) or public.is_planner()));
$;
revoke all on function public.due_term_ok(uuid) from public, anon;
grant execute on function public.due_term_ok(uuid) to authenticated;
drop policy if exists charges_term_gate on public.charges;
create policy charges_term_gate on public.charges as restrictive for all to authenticated
  using (public.due_term_ok(due_id)) with check (public.due_term_ok(due_id));
drop policy if exists terms_plan_gate on public.terms;
create policy terms_plan_gate on public.terms as restrictive for select to authenticated
  using (is_current or public.is_planner());

-- Planlayıcı taslak dönemde yazar (rol kısıtlarından bağımsız)
drop policy if exists dues_planner_write on public.dues;
create policy dues_planner_write on public.dues for all to authenticated
  using (not public.term_is_current(term_id) and public.is_planner()) with check (not public.term_is_current(term_id) and public.is_planner());
drop policy if exists transactions_planner_write on public.transactions;
create policy transactions_planner_write on public.transactions for all to authenticated
  using (not public.term_is_current(term_id) and public.is_planner()) with check (not public.term_is_current(term_id) and public.is_planner());
drop policy if exists kasa_groups_planner_write on public.kasa_groups;
create policy kasa_groups_planner_write on public.kasa_groups for all to authenticated
  using (not public.term_is_current(term_id) and public.is_planner()) with check (not public.term_is_current(term_id) and public.is_planner());
drop policy if exists projects_planner_write on public.projects;
create policy projects_planner_write on public.projects for all to authenticated
  using (not public.term_is_current(term_id) and public.is_planner()) with check (not public.term_is_current(term_id) and public.is_planner());

-- YK planı (taslak; kimseye görev vermez)
create table if not exists public.term_board_plans (
  term_id    uuid primary key references public.terms(id) on delete cascade,
  slots      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.term_board_plans enable row level security;
drop policy if exists term_board_plans_planner on public.term_board_plans;
create policy term_board_plans_planner on public.term_board_plans for all to authenticated
  using (public.is_planner()) with check (public.is_planner());

-- Taslak dönemin "Bağış" gideri bugünkü Bağışlar listesine düşmez
create or replace function public.tx_to_donation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.term_is_current(new.term_id) then return new; end if;
  if new.kind = 'gider' and (new.category = 'Bağış' or new.category like 'Bağış – %') then
    insert into public.donations (tx_id, date, fund, on_behalf, amount, note)
    values (new.id, new.date,
            coalesce(new.donation_fund, nullif(substring(new.category from 'Bağış – (.*)$'), '')),
            new.donation_for, new.amount, new.description)
    on conflict (tx_id) do nothing;
  end if;
  return new;
end;
$$;

-- Misafiri üye yaparken yalnızca aktif dönemin taksitleri borç olur
create or replace function public.convert_guest(p_guest uuid, p_member uuid, p_joined date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_att int := 0; v_ch int := 0; v_first uuid;
begin
  if not public.is_admin() then raise exception 'Üye almak için Başkan yetkisi gerekiyor'; end if;
  if not exists (select 1 from public.guests where id = p_guest) then raise exception 'Misafir bulunamadı'; end if;
  if not exists (select 1 from public.profiles where id = p_member) then raise exception 'Üye profili bulunamadı'; end if;
  insert into public.attendance (meeting_id, member_id, status, note)
    select ga.meeting_id, p_member, ga.status, ga.note from public.guest_attendance ga where ga.guest_id = p_guest
  on conflict (meeting_id, member_id) do nothing;
  get diagnostics v_att = row_count;
  select m.id into v_first from public.guest_attendance ga join public.meetings m on m.id = ga.meeting_id
   where ga.guest_id = p_guest order by m.date nulls last, m.term_no limit 1;
  if v_first is null then
    select m.id into v_first from public.meetings m where m.date >= p_joined order by m.date, m.term_no limit 1;
  end if;
  update public.profiles set joined_at = p_joined, start_meeting_id = coalesce(v_first, start_meeting_id) where id = p_member;
  insert into public.charges (due_id, member_id, amount)
    select d.id, p_member, d.amount from public.dues d where d.due_date >= p_joined and public.term_is_current(d.term_id)
  on conflict (due_id, member_id) do nothing;
  get diagnostics v_ch = row_count;
  delete from public.guests where id = p_guest;
  return jsonb_build_object('attendance', v_att, 'charges', v_ch);
end $$;

-- Aktifleştirme (1 Temmuz 2027, elle; tek transaction):
--   begin;
--   update public.terms set is_current = false where is_current;
--   update public.terms set is_current = true where name = '2027-28';
--   commit;
--   Sonra: aktif üyeler için 2027-28 taksitlerine charge üret, toplantıları oluştur,
--   YK planına bakıp görevleri panelden ata.

-- =====================================================================
-- v37: (1) Görevi olan herkes fotoğraf arşivi klasörlerini yönetir (ad değiştirir, siler)
--      (2) Asbaşkan rolünü ve geçmiş dönem başkanlığını yalnızca site sahibi atar
--      (3) Misafir bilgileri: doğum tarihi, meslek/okul, Instagram; kan grubu ayrı (gizli) tabloda
-- =====================================================================
create or replace function public.can_manage_albums()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'active' and coalesce(array_length(p.roles, 1), 0) > 0);
$$;

create or replace function public.guard_owner_only_roles()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Sunucu (servis anahtarı / SQL editörü) için auth.uid() boştur; kısıtlama yalnızca panel kullanıcılarına
  if auth.uid() is null or public.is_owner() then return new; end if;
  if ('asbaskan' = any(coalesce(new.roles, '{}'))) is distinct from ('asbaskan' = any(coalesce(old.roles, '{}')))
     or new.past_president is distinct from old.past_president then
    raise exception 'Asbaşkan ve geçmiş dönem başkanı görevlerini yalnızca site sahibi değiştirebilir';
  end if;
  return new;
end $$;
drop trigger if exists profiles_owner_only_roles on public.profiles;
create trigger profiles_owner_only_roles before update on public.profiles
  for each row execute function public.guard_owner_only_roles();

alter table public.guests add column if not exists birth_date date;
alter table public.guests add column if not exists profession text;
alter table public.guests add column if not exists instagram  text;

create table if not exists public.guest_private (
  guest_id   uuid primary key references public.guests(id) on delete cascade,
  blood_type text
);
alter table public.guest_private enable row level security;
drop policy if exists guest_private_rw on public.guest_private;
create policy guest_private_rw on public.guest_private for all to authenticated
  using (public.has_role('sekreter') or public.is_admin())
  with check (public.has_role('sekreter') or public.is_admin());

-- =====================================================================
-- v38: Planlayıcı taslak dönemin ayarlarını (açılış bakiyesi vb.) düzenler
-- =====================================================================
drop policy if exists terms_planner_update on public.terms;
create policy terms_planner_update on public.terms for update to authenticated
  using (not is_current and public.is_planner()) with check (not is_current and public.is_planner());

-- =====================================================================
-- v39: Geçmiş dönem başkanları 2027-28 YK-GYK planını görüntüler (yalnız okuma)
-- =====================================================================
create or replace function public.board_plan_view()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_planner() or exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active' and p.past_president)) then
    raise exception 'Bu planı görüntüleme yetkin yok';
  end if;
  return coalesce((select b.slots from public.term_board_plans b join public.terms t on t.id = b.term_id where t.name = '2027-28'), '{}'::jsonb);
end $$;
revoke all on function public.board_plan_view() from public, anon;
grant execute on function public.board_plan_view() to authenticated;

-- =====================================================================
-- v40: Asbaşkanın planlama notları (term_board_plans.notes; yalnızca planlayıcı)
-- =====================================================================
alter table public.term_board_plans add column if not exists notes text;

-- =====================================================================
-- v41: Hazır PDF olarak yayımlanan sayılar: sayfalar "gorsel" düzeniyle tam sayfa görsel,
--      orijinal PDF indirme bağlantısı letters.pdf_url
-- =====================================================================
alter table public.letters add column if not exists pdf_url text;
-- Anonim okuyucu (/mektup/) pdf_url sütununu da okur (letters sütun bazlı izinli)
grant select (pdf_url) on public.letters to anon;

-- =====================================================================
-- v42: Sayman, kasada misafir toplantı ücreti girerken misafir adlarını görür (yalnızca adlar)
-- =====================================================================
create or replace function public.guest_names()
returns table(full_name text)
language sql stable security definer set search_path = public as $$
  select g.full_name from public.guests g
   where public.has_role('pr') or public.has_role('sekreter') or public.has_role('sayman') or public.can_view_all()
   order by g.full_name;
$$;

-- =====================================================================
-- v43: Site düzenleme Saymana da açık (kayıtları görür; yayın site-edit fonksiyonundan)
-- =====================================================================
drop policy if exists site_edits_select on public.site_edits;
create policy site_edits_select on public.site_edits for select to authenticated
  using (public.has_role('pr') or public.has_role('sayman') or public.is_owner());

-- =====================================================================
-- v44: Site sahibi tüm görevlerin yetkilerine sahiptir (gizli: arayüzde görev olarak görünmez,
--      anasayfa ve listeler profiles.roles dizisini kullanır; yalnızca yetki kontrolleri değişir)
-- =====================================================================
create or replace function public.has_role(r text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.status = 'active' and r = any(p.roles))
      or exists (select 1 from public.app_owners o where o.user_id = auth.uid());
$$;

-- =====================================================================
-- v45: Site sahibinin profili, gizli bilgileri, görevleri ve yetkisi panelden başkası tarafından
--      değiştirilemez ve silinemez (yalnızca kendisi düzenler; SQL editörü/servis anahtarı hariç).
--      SECURITY DEFINER fonksiyonlar da (ör. convert_guest) çağıranın kimliğiyle bu kurala takılır.
-- =====================================================================
-- (iki tablo için ayrı fonksiyon: tek fonksiyonda new.member_id profiles tetikleyicisinde hata veriyordu)
create or replace function public.guard_owner_profile()
returns trigger language plpgsql security definer set search_path = public as $$
declare target uuid := old.id;
begin
  if auth.uid() is not null and auth.uid() <> target
     and exists (select 1 from public.app_owners o where o.user_id = target) then
    raise exception 'Bu üyenin bilgileri panelden değiştirilemez.';
  end if;
  return coalesce(new, old);
end $$;
create or replace function public.guard_owner_private()
returns trigger language plpgsql security definer set search_path = public as $$
declare target uuid;
begin
  if tg_op = 'DELETE' then target := old.member_id; else target := new.member_id; end if;
  if auth.uid() is not null and auth.uid() <> target
     and exists (select 1 from public.app_owners o where o.user_id = target) then
    raise exception 'Bu üyenin bilgileri panelden değiştirilemez.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists profiles_owner_guard on public.profiles;
create trigger profiles_owner_guard before update or delete on public.profiles
  for each row execute function public.guard_owner_profile();
drop trigger if exists profile_private_owner_guard on public.profile_private;
create trigger profile_private_owner_guard before insert or update or delete on public.profile_private
  for each row execute function public.guard_owner_private();
-- Sahiplik kaydına panelden kimse dokunamaz (politika yok = erişim yok; açıkça kapatılır)
alter table public.app_owners enable row level security;
revoke insert, update, delete on public.app_owners from anon, authenticated;

-- =====================================================================
-- v46: Başkan görevini de yalnızca site sahibi atar/kaldırır (asbaşkan ve GDB gibi)
-- =====================================================================
create or replace function public.guard_owner_only_roles()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_owner() then return new; end if;
  if ('asbaskan' = any(coalesce(new.roles, '{}'))) is distinct from ('asbaskan' = any(coalesce(old.roles, '{}')))
     or ('baskan' = any(coalesce(new.roles, '{}'))) is distinct from ('baskan' = any(coalesce(old.roles, '{}')))
     or new.past_president is distinct from old.past_president then
    raise exception 'Başkan, asbaşkan ve geçmiş dönem başkanı görevlerini yalnızca site sahibi değiştirebilir';
  end if;
  return new;
end $$;

-- =====================================================================
-- v47: Misafirin ilk geldiği toplantı Yoklama'dan seçilebilir; devam oranı ve listeler buradan başlar
-- =====================================================================
alter table public.guests add column if not exists start_meeting_id uuid references public.meetings(id) on delete set null;

-- =====================================================================
-- v48: Misafir fotoğrafı; misafir üye alınınca fotoğrafı, doğum tarihi, meslek, Instagram ve kan grubu
--      üye profiline taşınır (önceden misafir kaydıyla birlikte siliniyordu)
-- =====================================================================
alter table public.guests add column if not exists photo_url text;

create or replace function public.convert_guest(p_guest uuid, p_member uuid, p_joined date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_att int := 0; v_ch int := 0; v_first uuid; g public.guests%rowtype; v_blood text;
begin
  if not public.is_admin() then raise exception 'Üye almak için Başkan yetkisi gerekiyor'; end if;
  select * into g from public.guests where id = p_guest;
  if not found then raise exception 'Misafir bulunamadı'; end if;
  if not exists (select 1 from public.profiles where id = p_member) then raise exception 'Üye profili bulunamadı'; end if;
  insert into public.attendance (meeting_id, member_id, status, note)
    select ga.meeting_id, p_member, ga.status, ga.note from public.guest_attendance ga where ga.guest_id = p_guest
  on conflict (meeting_id, member_id) do nothing;
  get diagnostics v_att = row_count;
  select m.id into v_first from public.guest_attendance ga join public.meetings m on m.id = ga.meeting_id
   where ga.guest_id = p_guest order by m.date nulls last, m.term_no limit 1;
  if v_first is null then
    select m.id into v_first from public.meetings m where m.date >= p_joined order by m.date, m.term_no limit 1;
  end if;
  update public.profiles set joined_at = p_joined, start_meeting_id = coalesce(v_first, start_meeting_id),
    photo_url  = coalesce(nullif(photo_url, ''), g.photo_url),
    birth_date = coalesce(birth_date, g.birth_date),
    profession = coalesce(nullif(profession, ''), g.profession),
    instagram  = coalesce(nullif(instagram, ''), g.instagram)
  where id = p_member;
  select blood_type into v_blood from public.guest_private where guest_id = p_guest;
  if coalesce(v_blood, '') <> '' then
    insert into public.profile_private (member_id, blood_type) values (p_member, v_blood)
    on conflict (member_id) do update set blood_type = coalesce(nullif(profile_private.blood_type, ''), excluded.blood_type);
  end if;
  insert into public.charges (due_id, member_id, amount)
    select d.id, p_member, d.amount from public.dues d where d.due_date >= p_joined and public.term_is_current(d.term_id)
  on conflict (due_id, member_id) do nothing;
  get diagnostics v_ch = row_count;
  delete from public.guests where id = p_guest;
  return jsonb_build_object('attendance', v_att, 'charges', v_ch);
end $$;

-- =====================================================================
-- v49: Site sahibi her yetki kontrolünden geçer. has_role (v44) canlıda yeniden uygulanır;
--      komite başkanı kontrolü de sahibi kapsar. Bundan sonra eklenen her "yalnızca X görür" kuralı
--      has_role / is_admin üzerinden yazılmalı ki sahip de görsün.
-- =====================================================================
create or replace function public.has_role(r text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.status = 'active' and r = any(p.roles))
      or exists (select 1 from public.app_owners o where o.user_id = auth.uid());
$$;

create or replace function public.is_committee_chair()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.status = 'active'
                   and p.roles && array['hizmet','uyelik','uluslararasi','pr','kulup','meslek','afet','hobi','interact']::text[])
      or exists (select 1 from public.app_owners o where o.user_id = auth.uid());
$$;

-- =====================================================================
-- v50: Misafir hesapları. Misafir e-postayla davet edilir (invite-member, kind: "guest"); hesabı
--      guests.user_id ile bağlanır, profiles'a satır açılmaz. Üyelerin görebildiği her şeyi
--      görüntüler (yazamaz); kendi misafir bilgilerini düzenler. Üye alınınca aynı hesap üye olur.
-- =====================================================================
alter table public.guests add column if not exists user_id uuid unique references auth.users(id) on delete set null;

create or replace function public.is_guest()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.guests where user_id = auth.uid());
$$;
create or replace function public.is_viewer()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_active() or public.is_guest();
$$;
grant execute on function public.is_guest(), public.is_viewer() to authenticated;

-- Davet edilen misafir için profil açılmaz; hesap misafir kaydına bağlanır
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.raw_user_meta_data->>'kind' = 'guest' and (new.raw_user_meta_data->>'guest_id') is not null then
    update public.guests set user_id = new.id where id = (new.raw_user_meta_data->>'guest_id')::uuid and user_id is null;
    return new;
  end if;
  insert into public.profiles (id, full_name, phone, email, status, roles, past_president)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    nullif(trim(new.raw_user_meta_data->>'phone'), ''),
    new.email,
    'pending', '{}', false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Üyelerin görüntüleyebildikleri misafirlere de açık (yalnızca okuma)
alter policy album_photos_select     on public.album_photos     using (public.is_viewer());
alter policy albums_select           on public.albums           using (public.is_viewer());
alter policy app_settings_select     on public.app_settings     using (public.is_viewer());
alter policy club_event_rsvps_select on public.club_event_rsvps using (public.is_viewer());
alter policy club_events_select      on public.club_events      using (public.is_viewer());
alter policy meetings_select         on public.meetings         using (public.is_viewer());
alter policy projects_select_members on public.projects         using (public.is_viewer());
alter policy terms_select            on public.terms            using (public.is_viewer());
alter policy profiles_select         on public.profiles         using (public.is_viewer() or id = auth.uid());
alter policy photos_read             on storage.objects         using (bucket_id = 'photos' and public.is_viewer());

-- Misafir kendi kaydını, yoklamasını ve kan grubunu görür
drop policy if exists guests_select_own on public.guests;
create policy guests_select_own on public.guests for select to authenticated using (user_id = auth.uid());
drop policy if exists guest_attendance_select_own on public.guest_attendance;
create policy guest_attendance_select_own on public.guest_attendance for select to authenticated
  using (guest_id in (select id from public.guests where user_id = auth.uid()));
drop policy if exists guest_private_select_own on public.guest_private;
create policy guest_private_select_own on public.guest_private for select to authenticated
  using (guest_id in (select id from public.guests where user_id = auth.uid()));

-- Misafir kendi bilgilerini yalnızca bu fonksiyonla değiştirir (not, başlangıç toplantısı vb. değişmez)
create or replace function public.update_my_guest(p jsonb)
returns public.guests language plpgsql security definer set search_path = public as $$
declare g public.guests;
begin
  select * into g from public.guests where user_id = auth.uid();
  if not found then raise exception 'Misafir kaydın bulunamadı'; end if;
  if p ? 'full_name' and coalesce(trim(p->>'full_name'), '') = '' then raise exception 'Adını yaz.'; end if;
  update public.guests set
    full_name  = case when p ? 'full_name'  then left(trim(p->>'full_name'), 120) else full_name end,
    phone      = case when p ? 'phone'      then nullif(left(trim(p->>'phone'), 30), '') else phone end,
    birth_date = case when p ? 'birth_date' then nullif(p->>'birth_date', '')::date else birth_date end,
    profession = case when p ? 'profession' then nullif(left(trim(p->>'profession'), 120), '') else profession end,
    instagram  = case when p ? 'instagram'  then nullif(left(regexp_replace(trim(p->>'instagram'), '^@+', ''), 30), '') else instagram end,
    photo_url  = case when p ? 'photo_url'  then nullif(p->>'photo_url', '') else photo_url end
  where id = g.id returning * into g;
  if p ? 'blood_type' then
    insert into public.guest_private (guest_id, blood_type) values (g.id, nullif(left(trim(p->>'blood_type'), 12), ''))
    on conflict (guest_id) do update set blood_type = excluded.blood_type;
  end if;
  return g;
end $$;
revoke all on function public.update_my_guest(jsonb) from public, anon;
grant execute on function public.update_my_guest(jsonb) to authenticated;

-- Hesabı olan misafir üye alınırken aynı hesaba aktif üye profili açılır (yeni davet gerekmez)
create or replace function public.guest_member_profile(p_guest uuid, p_joined date)
returns uuid language plpgsql security definer set search_path = public as $$
declare g public.guests; v_email text;
begin
  if not public.is_admin() then raise exception 'Üye almak için Başkan yetkisi gerekiyor'; end if;
  select * into g from public.guests where id = p_guest;
  if not found or g.user_id is null then raise exception 'Misafirin panel hesabı yok'; end if;
  select email into v_email from auth.users where id = g.user_id;
  insert into public.profiles (id, full_name, phone, email, status, roles, past_president, title, joined_at)
  values (g.user_id, g.full_name, g.phone, coalesce(v_email, g.email), 'active', '{}', false, 'Üye', p_joined)
  on conflict (id) do update set status = 'active';
  return g.user_id;
end $$;
revoke all on function public.guest_member_profile(uuid, date) from public, anon;
grant execute on function public.guest_member_profile(uuid, date) to authenticated;

-- =====================================================================
-- v51: Toplantıdan 6 gün önce tüm üyelere ve e-postası kayıtlı misafirlere otomatik toplantı duyurusu
--      (meeting-reminder fonksiyonu; her sabah 09.00 Türkiye). Her toplantı için bir kez (reminder_log).
-- =====================================================================
select cron.unschedule(jobid) from cron.job where jobname = 'meeting-reminder';
select cron.schedule(
  'meeting-reminder',
  '0 6 * * *',  -- 06.00 UTC = 09.00 Türkiye
  $$ select net.http_post(
       url     := 'https://fyjcgfbooajuljebxnil.supabase.co/functions/v1/meeting-reminder',
       headers := '{"Content-Type": "application/json"}'::jsonb,
       body    := '{}'::jsonb
     ); $$
);

-- =====================================================================
-- v52: "Şifresini oluşturdu" yalnızca en az bir kez giriş yapmış hesaplarda sayılır. Panel maili ile
--      hesabı yeni açılanlara Supabase rastgele bir şifre koyuyor; bu kişiler hiç girmemiş görünmeli.
-- =====================================================================
create or replace function public.member_accounts()
returns table (id uuid, has_password boolean, last_sign_in_at timestamptz)
language sql stable security definer set search_path = public, auth as $$
  select u.id, coalesce(u.encrypted_password, '') <> '' and u.last_sign_in_at is not null, u.last_sign_in_at
  from auth.users u
  where public.can_view_all() or public.has_role('sekreter');
$$;

-- =====================================================================
-- v53: Panel mailiyle hesabı açılan kişiye rastgele şifre konmaz; şifreyi kişi kendisi oluşturur.
--      Supabase admin createUser şifre verilmese de rastgele şifre koyduğu için hiç giriş yapmamış
--      hesaplarda şifre boşaltılır (yalnızca sunucu/servis anahtarı çağırabilir).
-- =====================================================================
create or replace function public.clear_unused_password(p_uid uuid)
returns void language sql security definer set search_path = public, auth as $$
  update auth.users set encrypted_password = '' where id = p_uid and last_sign_in_at is null;
$$;
revoke all on function public.clear_unused_password(uuid) from public, anon, authenticated;
grant execute on function public.clear_unused_password(uuid) to service_role;
-- Mevcut rastgele şifreler (hiç giriş yapılmamış hesaplar)
update auth.users set encrypted_password = '' where last_sign_in_at is null and coalesce(encrypted_password, '') <> '';

-- =====================================================================
-- v54: Arşivdeki "Üye ve misafir fotoğrafları": misafirlerin adı ve fotoğrafı tüm üyelere ve misafirlere
--      açık (yalnızca ad + fotoğraf; diğer misafir bilgileri gizli kalır). İndirme panelde YK/GYK'ya açık.
-- =====================================================================
create or replace function public.guest_photos()
returns table (id uuid, full_name text, photo_url text)
language sql stable security definer set search_path = public as $$
  select g.id, g.full_name, g.photo_url from public.guests g
  where public.is_viewer() and coalesce(g.photo_url, '') <> ''
  order by g.full_name;
$$;
revoke all on function public.guest_photos() from public, anon;
grant execute on function public.guest_photos() to authenticated;

-- =====================================================================
-- v55: Misafir üye alınınca taksitler yerine yeni üye aidatı borç yazılır (3 kalem):
--      1000 + 500 + (24 - misafirken katıldığı toplantı) x 350
-- =====================================================================
alter table public.dues    add column if not exists kind text;
alter table public.charges add column if not exists note text;
create unique index if not exists dues_term_kind_uniq on public.dues (term_id, kind) where kind is not null;

create or replace function public.convert_guest(p_guest uuid, p_member uuid, p_joined date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_att int := 0; v_ch int := 0; v_first uuid; g public.guests%rowtype; v_blood text; v_term uuid; v_x int := 0; v_left int := 0;
begin
  if not public.is_admin() then raise exception 'Üye almak için Başkan yetkisi gerekiyor'; end if;
  select * into g from public.guests where id = p_guest;
  if not found then raise exception 'Misafir bulunamadı'; end if;
  if not exists (select 1 from public.profiles where id = p_member) then raise exception 'Üye profili bulunamadı'; end if;
  insert into public.attendance (meeting_id, member_id, status, note)
    select ga.meeting_id, p_member, ga.status, ga.note from public.guest_attendance ga where ga.guest_id = p_guest
  on conflict (meeting_id, member_id) do nothing;
  get diagnostics v_att = row_count;
  select m.id into v_first from public.guest_attendance ga join public.meetings m on m.id = ga.meeting_id
   where ga.guest_id = p_guest order by m.date nulls last, m.term_no limit 1;
  if v_first is null then
    select m.id into v_first from public.meetings m where m.date >= p_joined order by m.date, m.term_no limit 1;
  end if;
  update public.profiles set joined_at = p_joined, start_meeting_id = coalesce(v_first, start_meeting_id),
    photo_url  = coalesce(nullif(photo_url, ''), g.photo_url),
    birth_date = coalesce(birth_date, g.birth_date),
    profession = coalesce(nullif(profession, ''), g.profession),
    instagram  = coalesce(nullif(instagram, ''), g.instagram)
  where id = p_member;
  select blood_type into v_blood from public.guest_private where guest_id = p_guest;
  if coalesce(v_blood, '') <> '' then
    insert into public.profile_private (member_id, blood_type) values (p_member, v_blood)
    on conflict (member_id) do update set blood_type = coalesce(nullif(profile_private.blood_type, ''), excluded.blood_type);
  end if;
  -- Yeni üye aidatı: 1000 bölge katkı payı + 500 Uluslararası Rotary + (24 - misafirken katıldığı toplantı) x 350
  select t.id into v_term from public.terms t where t.is_current limit 1;
  if v_term is null then raise exception 'Güncel dönem bulunamadı'; end if;
  select count(*) into v_x from public.guest_attendance ga join public.meetings m on m.id = ga.meeting_id
   where ga.guest_id = p_guest and ga.status = 'geldi' and m.term_id = v_term;
  v_left := greatest(24 - v_x, 0);
  insert into public.dues (term_id, label, amount, kind) values
    (v_term, 'Yeni üye: Bölge katkı payı', 1000, 'yeni_bolge'),
    (v_term, 'Yeni üye: Uluslararası Rotary aidatı', 500, 'yeni_rotary'),
    (v_term, 'Yeni üye: Kalan toplantı ücreti', 350, 'yeni_toplanti')
  on conflict (term_id, kind) where kind is not null do nothing;
  insert into public.charges (due_id, member_id, amount, note)
    select d.id, p_member,
      case d.kind when 'yeni_toplanti' then v_left * 350 else d.amount end,
      case d.kind when 'yeni_toplanti' then format('24 − %s = %s toplantı × 350 TL', v_x, v_left) end
    from public.dues d where d.term_id = v_term and d.kind in ('yeni_bolge','yeni_rotary','yeni_toplanti')
      and not (d.kind = 'yeni_toplanti' and v_left = 0)
  on conflict (due_id, member_id) do nothing;
  get diagnostics v_ch = row_count;
  delete from public.guests where id = p_guest;
  return jsonb_build_object('attendance', v_att, 'charges', v_ch, 'total', 1500 + v_left * 350);
end $$;

-- =====================================================================
-- v56: Yeni üye aidatında düşülen sayı, misafirken katıldığı toplantı değil üye alındığı toplantının
--      numarasıdır: 1000 + 500 + (24 - üye alındığı toplantı no) x 350
-- =====================================================================
create or replace function public.convert_guest(p_guest uuid, p_member uuid, p_joined date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_att int := 0; v_ch int := 0; v_first uuid; g public.guests%rowtype; v_blood text; v_term uuid; v_x int := 0; v_left int := 0;
begin
  if not public.is_admin() then raise exception 'Üye almak için Başkan yetkisi gerekiyor'; end if;
  select * into g from public.guests where id = p_guest;
  if not found then raise exception 'Misafir bulunamadı'; end if;
  if not exists (select 1 from public.profiles where id = p_member) then raise exception 'Üye profili bulunamadı'; end if;
  insert into public.attendance (meeting_id, member_id, status, note)
    select ga.meeting_id, p_member, ga.status, ga.note from public.guest_attendance ga where ga.guest_id = p_guest
  on conflict (meeting_id, member_id) do nothing;
  get diagnostics v_att = row_count;
  select m.id into v_first from public.guest_attendance ga join public.meetings m on m.id = ga.meeting_id
   where ga.guest_id = p_guest order by m.date nulls last, m.term_no limit 1;
  if v_first is null then
    select m.id into v_first from public.meetings m where m.date >= p_joined order by m.date, m.term_no limit 1;
  end if;
  update public.profiles set joined_at = p_joined, start_meeting_id = coalesce(v_first, start_meeting_id),
    photo_url  = coalesce(nullif(photo_url, ''), g.photo_url),
    birth_date = coalesce(birth_date, g.birth_date),
    profession = coalesce(nullif(profession, ''), g.profession),
    instagram  = coalesce(nullif(instagram, ''), g.instagram)
  where id = p_member;
  select blood_type into v_blood from public.guest_private where guest_id = p_guest;
  if coalesce(v_blood, '') <> '' then
    insert into public.profile_private (member_id, blood_type) values (p_member, v_blood)
    on conflict (member_id) do update set blood_type = coalesce(nullif(profile_private.blood_type, ''), excluded.blood_type);
  end if;
  -- Yeni üye aidatı: 1000 bölge katkı payı + 500 Uluslararası Rotary + (24 - üye alındığı toplantının numarası) x 350
  select t.id into v_term from public.terms t where t.is_current limit 1;
  if v_term is null then raise exception 'Güncel dönem bulunamadı'; end if;
  -- Üye alındığı toplantının numarası: üyelik tarihine kadarki (o gün dahil) son toplantı
  select coalesce(max(m.term_no), 0) into v_x from public.meetings m where m.term_id = v_term and m.date <= p_joined;
  v_left := greatest(24 - v_x, 0);
  insert into public.dues (term_id, label, amount, kind) values
    (v_term, 'Yeni üye: Bölge katkı payı', 1000, 'yeni_bolge'),
    (v_term, 'Yeni üye: Uluslararası Rotary aidatı', 500, 'yeni_rotary'),
    (v_term, 'Yeni üye: Kalan toplantı ücreti', 350, 'yeni_toplanti')
  on conflict (term_id, kind) where kind is not null do nothing;
  insert into public.charges (due_id, member_id, amount, note)
    select d.id, p_member,
      case d.kind when 'yeni_toplanti' then v_left * 350 else d.amount end,
      case d.kind when 'yeni_toplanti' then format('24 − %s = %s toplantı × 350 TL (%s. toplantıda üye)', v_x, v_left, v_x) end
    from public.dues d where d.term_id = v_term and d.kind in ('yeni_bolge','yeni_rotary','yeni_toplanti')
      and not (d.kind = 'yeni_toplanti' and v_left = 0)
  on conflict (due_id, member_id) do nothing;
  get diagnostics v_ch = row_count;
  delete from public.guests where id = p_guest;
  return jsonb_build_object('attendance', v_att, 'charges', v_ch, 'total', 1500 + v_left * 350);
end $$;

-- =====================================================================
-- v57: Yeni üye aidatı: yılbaşından önce BKP 2000, sonra 1000 TL; toplam 1 ay arayla 2 taksit,
--      dönemin son 4 ayında (1 Mart'tan itibaren) tek ödeme. Kişiye özel son ödeme tarihi charges.due_date'te.
-- =====================================================================
alter table public.charges add column if not exists due_date date;
alter table public.charges add column if not exists detail jsonb;

create or replace function public.new_member_charges(p_member uuid, p_joined date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_term uuid; v_y int; v_x int; v_left int; v_bkp int; v_total int; v_parts int; v_first date; v_detail jsonb;
begin
  select id, extract(year from start_date)::int into v_term, v_y from public.terms where is_current limit 1;
  if v_term is null then raise exception 'Güncel dönem bulunamadı'; end if;
  select coalesce(max(term_no), 0) into v_x from public.meetings where term_id = v_term and date <= p_joined;
  v_left  := greatest(24 - v_x, 0);
  v_bkp   := case when p_joined < make_date(v_y + 1, 1, 1) then 2000 else 1000 end;
  v_total := v_bkp + 500 + v_left * 350;
  -- Dönem 30 Haziran'da biter; son 4 ay (1 Mart ve sonrası) tek taksit
  v_parts := case when p_joined >= make_date(v_y + 1, 3, 1) then 1 else 2 end;
  -- Kulübün ödeme aralığı 14 gün: 1. taksit üyelikten 14 gün sonra, 2. taksit ondan 1 ay sonra
  v_first := p_joined + 14;
  v_detail := jsonb_build_array(
    jsonb_build_object('label', 'Bölge katkı payı', 'amount', v_bkp),
    jsonb_build_object('label', 'Uluslararası Rotary aidatı', 'amount', 500),
    jsonb_build_object('label', format('Kalan toplantı ücreti: 24 − %s = %s toplantı × 350 TL', v_x, v_left), 'amount', v_left * 350));
  insert into public.dues (term_id, label, amount, kind)
    select v_term, l, 0, k from (values ('Yeni üye aidatı · 1. taksit', 'yeni_1'), ('Yeni üye aidatı · 2. taksit', 'yeni_2'), ('Yeni üye aidatı · tek ödeme', 'yeni_tek')) as t(l, k)
    where (v_parts = 1) = (k = 'yeni_tek')
  on conflict (term_id, kind) where kind is not null do nothing;
  insert into public.charges (due_id, member_id, amount, due_date, detail)
    select d.id, p_member,
      case d.kind when 'yeni_1' then ceil(v_total / 2.0) when 'yeni_2' then floor(v_total / 2.0) else v_total end,
      case d.kind when 'yeni_2' then (v_first + interval '1 month')::date else v_first end,
      jsonb_build_object('items', v_detail, 'total', v_total, 'parts', v_parts)
    from public.dues d where d.term_id = v_term and d.kind = any (case when v_parts = 1 then array['yeni_tek'] else array['yeni_1','yeni_2'] end)
  on conflict (due_id, member_id) do nothing;
  return jsonb_build_object('total', v_total, 'parts', v_parts);
end $$;
revoke all on function public.new_member_charges(uuid, date) from public, anon, authenticated;

create or replace function public.convert_guest(p_guest uuid, p_member uuid, p_joined date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_att int := 0; v_first uuid; g public.guests%rowtype; v_blood text; v_fee jsonb;
begin
  if not public.is_admin() then raise exception 'Üye almak için Başkan yetkisi gerekiyor'; end if;
  select * into g from public.guests where id = p_guest;
  if not found then raise exception 'Misafir bulunamadı'; end if;
  if not exists (select 1 from public.profiles where id = p_member) then raise exception 'Üye profili bulunamadı'; end if;
  insert into public.attendance (meeting_id, member_id, status, note)
    select ga.meeting_id, p_member, ga.status, ga.note from public.guest_attendance ga where ga.guest_id = p_guest
  on conflict (meeting_id, member_id) do nothing;
  get diagnostics v_att = row_count;
  select m.id into v_first from public.guest_attendance ga join public.meetings m on m.id = ga.meeting_id
   where ga.guest_id = p_guest order by m.date nulls last, m.term_no limit 1;
  if v_first is null then
    select m.id into v_first from public.meetings m where m.date >= p_joined order by m.date, m.term_no limit 1;
  end if;
  update public.profiles set joined_at = p_joined, start_meeting_id = coalesce(v_first, start_meeting_id),
    photo_url  = coalesce(nullif(photo_url, ''), g.photo_url),
    birth_date = coalesce(birth_date, g.birth_date),
    profession = coalesce(nullif(profession, ''), g.profession),
    instagram  = coalesce(nullif(instagram, ''), g.instagram)
  where id = p_member;
  select blood_type into v_blood from public.guest_private where guest_id = p_guest;
  if coalesce(v_blood, '') <> '' then
    insert into public.profile_private (member_id, blood_type) values (p_member, v_blood)
    on conflict (member_id) do update set blood_type = coalesce(nullif(profile_private.blood_type, ''), excluded.blood_type);
  end if;
  v_fee := public.new_member_charges(p_member, p_joined);
  delete from public.guests where id = p_guest;
  return jsonb_build_object('attendance', v_att, 'charges', v_fee->'parts', 'total', v_fee->'total');
end $$;

-- =====================================================================
-- v58: Arşivde fotoğraf silme: yükleyen kişi (yalnızca kendi fotoğrafı), HİTK (pr), Başkan, Sekreter (ve site sahibi).
--      Klasör silmek içindeki fotoğrafları da sildiği için aynı yetkiye bağlıdır; ad/tarih düzenleme değişmez.
-- =====================================================================
create or replace function public.can_delete_photos()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or public.has_role('sekreter') or public.has_role('pr');
$$;
grant execute on function public.can_delete_photos() to authenticated;
alter policy album_photos_delete on public.album_photos using (uploaded_by = auth.uid() or public.can_delete_photos());
alter policy "photos_delete" on storage.objects using (bucket_id = 'photos' and (owner = auth.uid() or public.can_delete_photos()));
drop policy if exists albums_delete_gate on public.albums;
create policy albums_delete_gate on public.albums as restrictive for delete to authenticated using (public.can_delete_photos());

-- >>> QUIZ v59 (docs/quiz/gen-sql.mjs üretir)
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

-- Soru havuzu (docs/quiz/questions.mjs'ten üretildi)
insert into public.quiz_questions (id, cat, level, q, options, answer, link) values
(1, 'rotary', 1, 'Paul Harris ilk Rotary toplantısını düzenledi. Bu hangi yıl oldu?', '["1903","1898","1907","1905"]'::jsonb, 3, '/blog/rotary-nin-kuruculari.html'),
(2, 'rotary', 3, 'Chicago Rotary Kulübü ilk hizmet projesini yaptı. Bu hangi yıl oldu?', '["1909","1900","1907","1904"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(3, 'rotary', 2, 'San Francisco, Rotary kulübü olan ikinci şehir oldu. Bu hangi yıl oldu?', '["1910","1908","1918","1901"]'::jsonb, 1, '/blog/rotary-nin-kuruculari.html'),
(4, 'rotary', 2, 'İlk Rotary Konvansiyonu Chicago’da toplandı. Bu hangi yıl oldu?', '["1910","1920","1908","1915"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(5, 'rotary', 3, 'The Rotarian dergisinin ilk sayısı yayımlandı. Bu hangi yıl oldu?', '["1906","1921","1918","1911"]'::jsonb, 3, '/blog/rotary-nin-kuruculari.html'),
(6, 'rotary', 2, 'Winnipeg kulübüyle Rotary uluslararası oldu. Bu hangi yıl oldu?', '["1914","1915","1912","1917"]'::jsonb, 2, '/blog/rotary-nin-hikayesi.html'),
(7, 'rotary', 2, 'Arch Klumph, Rotary Vakfı’na dönüşecek fonu önerdi. Bu hangi yıl oldu?', '["1919","1917","1922","1910"]'::jsonb, 1, '/blog/rotary-vakfi.html'),
(8, 'rotary', 3, 'İlk Uluslararası Asamble yapıldı. Bu hangi yıl oldu?', '["1919","1917","1914","1922"]'::jsonb, 0, '/blog/rotary-nasil-calisir.html'),
(9, 'rotary', 3, 'ABD dışındaki ilk Rotary konvansiyonu Edinburgh’da yapıldı. Bu hangi yıl oldu?', '["1918","1910","1924","1921"]'::jsonb, 3, '/blog/rotary-nin-hikayesi.html'),
(10, 'rotary', 2, '“Rotary International” adı benimsendi. Bu hangi yıl oldu?', '["1911","1920","1922","1927"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(11, 'rotary', 3, 'Rotary Vakfı resmen bu adı aldı. Bu hangi yıl oldu?', '["1925","1928","1938","1933"]'::jsonb, 1, '/blog/rotary-vakfi.html'),
(12, 'rotary', 2, 'Rotary, Dört Yönlü Özdenetim’i benimsedi. Bu hangi yıl oldu?', '["1943","1932","1941","1953"]'::jsonb, 0, '/blog/dort-yonlu-ozdenetim.html'),
(13, 'rotary', 2, 'Rotary, Birleşmiş Milletler’in kuruluş konferansında danışmanlık yaptı. Bu hangi yıl oldu?', '["1950","1934","1942","1945"]'::jsonb, 3, '/blog/rotary-nin-hikayesi.html'),
(14, 'rotary', 2, 'Paul Harris hayatını kaybetti. Bu hangi yıl oldu?', '["1954","1942","1947","1945"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(15, 'rotary', 3, 'Rotary’nin iki mottosu resmen kabul edildi. Bu hangi yıl oldu?', '["1945","1950","1953","1943"]'::jsonb, 1, '/blog/rotary-mottolari-ve-degerleri.html'),
(16, 'rotary', 2, 'Türkiye’nin ilk Rotary kulübü olan Ankara Rotary Kulübü charter aldı. Bu hangi yıl oldu?', '["1955","1950","1958","1952"]'::jsonb, 0, '/blog/turkiyede-rotary.html'),
(17, 'rotary', 3, 'Paul Harris Fellow unvanı oluşturuldu. Bu hangi yıl oldu?', '["1952","1967","1954","1957"]'::jsonb, 3, '/blog/rotary-vakfi.html'),
(18, 'rotaract', 1, 'İlk Interact kulübü kuruldu. Bu hangi yıl oldu?', '["1959","1955","1962","1960"]'::jsonb, 2, '/blog/interact-nedir.html'),
(19, 'rotary', 3, 'Rotary Vakfı kulüp projeleri için eşleştirme hibelerine başladı. Bu hangi yıl oldu?', '["1968","1965","1954","1962"]'::jsonb, 1, '/blog/rotary-vakfi.html'),
(20, 'rotaract', 1, 'İlk Rotaract kulübü kuruldu. Bu hangi yıl oldu?', '["1968","1965","1961","1957"]'::jsonb, 0, '/blog/rotaract-nedir.html'),
(21, 'rotary', 3, 'Rotary Gençlik Liderlik Ödülleri (RYLA) benimsendi. Bu hangi yıl oldu?', '["1976","1973","1981","1971"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(22, 'rotary', 3, 'Rotary Gençlik Değişimi resmî program oldu. Bu hangi yıl oldu?', '["1978","1985","1975","1972"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(23, 'rotary', 2, 'Rotary, Filipinler’de çocuk felci aşı projesiyle bu mücadeleye başladı. Bu hangi yıl oldu?', '["1972","1979","1989","1986"]'::jsonb, 1, '/blog/cocuk-felcine-son.html'),
(24, 'rotary', 2, 'PolioPlus programı başladı. Bu hangi yıl oldu?', '["1985","1983","1980","1974"]'::jsonb, 0, '/blog/cocuk-felcine-son.html'),
(25, 'rotary', 2, 'Rotary, Küresel Çocuk Felcini Eradike Etme Girişimi’nin kurucu ortağı oldu. Bu hangi yıl oldu?', '["1985","1977","1990","1988"]'::jsonb, 3, '/blog/cocuk-felcine-son.html'),
(26, 'rotary', 2, 'Kadınlar dünyanın her yerinde Rotary kulüplerine üye olabildi. Bu hangi yıl oldu?', '["1994","1986","1989","1984"]'::jsonb, 2, '/blog/rotary-mottolari-ve-degerleri.html'),
(27, 'rotaract', 3, 'Dünya Rotaract Haftası belirlendi. Bu hangi yıl oldu?', '["1995","1992","1981","1987"]'::jsonb, 1, '/blog/dunya-rotaract-haftasi.html'),
(28, 'rotary', 3, 'Rotary Barış Merkezlerinin ilk bursiyerleri eğitime başladı. Bu hangi yıl oldu?', '["2002","1997","1991","2009"]'::jsonb, 0, '/blog/rotary-vakfi.html'),
(29, 'rotary', 3, 'Arch Klumph Society kuruldu. Bu hangi yıl oldu?', '["2002","2011","2006","2004"]'::jsonb, 3, '/blog/rotary-vakfi.html'),
(30, 'rotary', 3, 'Rotary ile USAID arasındaki su ve hijyen ortaklığı başladı. Bu hangi yıl oldu?', '["2012","2006","2009","2011"]'::jsonb, 2, '/blog/rotary-vakfi.html'),
(31, 'rotary', 3, 'Rotary Vakfı bölge ve global hibelerden oluşan yeni modele geçti. Bu hangi yıl oldu?', '["2002","2013","2023","2006"]'::jsonb, 1, '/blog/rotary-vakfi.html'),
(32, 'rotaract', 2, 'Rotaract, Rotary International’ın bir üyelik türü oldu. Bu hangi yıl oldu?', '["2019","2017","2008","2014"]'::jsonb, 0, '/blog/rotary-ve-rotaract-farki.html'),
(33, 'rotaract', 2, 'Rotaract’ta zorunlu üst yaş sınırı kalktı. Bu hangi yıl oldu?', '["2009","2022","2025","2020"]'::jsonb, 3, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(34, 'rotary', 2, 'Çevrenin korunması Rotary’nin odak alanlarına eklendi. Bu hangi yıl oldu?', '["2018","2016","2021","2014"]'::jsonb, 2, '/blog/rotary-nin-calisma-alanlari.html'),
(35, 'rotaract', 3, 'Rotaract kulüpleri Rotary International’a kişi başı aidat ödemeye başladı. Bu hangi yıl oldu?', '["2020","2022","2024","2019"]'::jsonb, 1, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(36, 'aa', 1, 'Ankara Anıttepe Rotaract Kulübü kuruldu. Bu hangi yıl oldu?', '["1996","1998","2003","1985"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(37, 'aa', 2, 'Anıttepe Rotaract ilk Döneme Merhaba Partisi’ni düzenledi. Bu hangi yıl oldu?', '["1996","2014","2002","2007"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(38, 'aa', 2, 'Anıttepe Rotaract 30. kuruluş yıl dönümünü kutladı. Bu hangi yıl oldu?', '["2023","2019","2026","2024"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(39, 'rotary', 2, '1905 yılında ne oldu?', '["Winnipeg kulübüyle Rotary uluslararası oldu","Paul Harris ilk Rotary toplantısını düzenledi","Paul Harris hayatını kaybetti","Rotary Vakfı bölge ve global hibelerden oluşan yeni modele geçti"]'::jsonb, 1, '/blog/rotary-nin-kuruculari.html'),
(40, 'rotary', 3, '1907 yılında ne oldu?', '["Chicago Rotary Kulübü ilk hizmet projesini yaptı","Arch Klumph Society kuruldu","Paul Harris Fellow unvanı oluşturuldu","Dünya Rotaract Haftası belirlendi"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(41, 'rotary', 2, '1908 yılında ne oldu?', '["Rotary, Birleşmiş Milletler’in kuruluş konferansında danışmanlık yaptı","Paul Harris hayatını kaybetti","Winnipeg kulübüyle Rotary uluslararası oldu","San Francisco, Rotary kulübü olan ikinci şehir oldu"]'::jsonb, 3, '/blog/rotary-nin-kuruculari.html'),
(42, 'rotary', 2, '1910 yılında ne oldu?', '["İlk Interact kulübü kuruldu","Rotaract’ta zorunlu üst yaş sınırı kalktı","İlk Rotary Konvansiyonu Chicago’da toplandı","Arch Klumph Society kuruldu"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(43, 'rotary', 3, '1911 yılında ne oldu?', '["Rotary Vakfı resmen bu adı aldı","The Rotarian dergisinin ilk sayısı yayımlandı","Rotary, Küresel Çocuk Felcini Eradike Etme Girişimi’nin kurucu ortağı oldu","ABD dışındaki ilk Rotary konvansiyonu Edinburgh’da yapıldı"]'::jsonb, 1, '/blog/rotary-nin-kuruculari.html'),
(44, 'rotary', 2, '1912 yılında ne oldu?', '["Winnipeg kulübüyle Rotary uluslararası oldu","İlk Rotary Konvansiyonu Chicago’da toplandı","Türkiye’nin ilk Rotary kulübü olan Ankara Rotary Kulübü charter aldı","Rotary Gençlik Liderlik Ödülleri (RYLA) benimsendi"]'::jsonb, 0, '/blog/rotary-nin-hikayesi.html'),
(45, 'rotary', 2, '1917 yılında ne oldu?', '["ABD dışındaki ilk Rotary konvansiyonu Edinburgh’da yapıldı","Chicago Rotary Kulübü ilk hizmet projesini yaptı","Paul Harris hayatını kaybetti","Arch Klumph, Rotary Vakfı’na dönüşecek fonu önerdi"]'::jsonb, 3, '/blog/rotary-vakfi.html'),
(46, 'rotary', 3, '1919 yılında ne oldu?', '["Kadınlar dünyanın her yerinde Rotary kulüplerine üye olabildi","Rotary Vakfı bölge ve global hibelerden oluşan yeni modele geçti","İlk Uluslararası Asamble yapıldı","Rotary Barış Merkezlerinin ilk bursiyerleri eğitime başladı"]'::jsonb, 2, '/blog/rotary-nasil-calisir.html'),
(47, 'rotary', 3, '1921 yılında ne oldu?', '["Rotary Vakfı bölge ve global hibelerden oluşan yeni modele geçti","ABD dışındaki ilk Rotary konvansiyonu Edinburgh’da yapıldı","Rotaract, Rotary International’ın bir üyelik türü oldu","Paul Harris hayatını kaybetti"]'::jsonb, 1, '/blog/rotary-nin-hikayesi.html'),
(48, 'rotary', 2, '1922 yılında ne oldu?', '["“Rotary International” adı benimsendi","Kadınlar dünyanın her yerinde Rotary kulüplerine üye olabildi","San Francisco, Rotary kulübü olan ikinci şehir oldu","Rotary, Birleşmiş Milletler’in kuruluş konferansında danışmanlık yaptı"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(49, 'rotary', 3, '1928 yılında ne oldu?', '["Rotary, Küresel Çocuk Felcini Eradike Etme Girişimi’nin kurucu ortağı oldu","Anıttepe Rotaract ilk Döneme Merhaba Partisi’ni düzenledi","Rotary, Birleşmiş Milletler’in kuruluş konferansında danışmanlık yaptı","Rotary Vakfı resmen bu adı aldı"]'::jsonb, 3, '/blog/rotary-vakfi.html'),
(50, 'rotary', 2, '1943 yılında ne oldu?', '["Rotary Gençlik Liderlik Ödülleri (RYLA) benimsendi","Winnipeg kulübüyle Rotary uluslararası oldu","Rotary, Dört Yönlü Özdenetim’i benimsedi","Rotary, Küresel Çocuk Felcini Eradike Etme Girişimi’nin kurucu ortağı oldu"]'::jsonb, 2, '/blog/dort-yonlu-ozdenetim.html'),
(51, 'rotary', 2, '1945 yılında ne oldu?', '["İlk Interact kulübü kuruldu","Rotary, Birleşmiş Milletler’in kuruluş konferansında danışmanlık yaptı","Ankara Anıttepe Rotaract Kulübü kuruldu","Paul Harris ilk Rotary toplantısını düzenledi"]'::jsonb, 1, '/blog/rotary-nin-hikayesi.html'),
(52, 'rotary', 2, '1947 yılında ne oldu?', '["Paul Harris hayatını kaybetti","Arch Klumph, Rotary Vakfı’na dönüşecek fonu önerdi","Türkiye’nin ilk Rotary kulübü olan Ankara Rotary Kulübü charter aldı","Rotary Gençlik Değişimi resmî program oldu"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(53, 'rotary', 3, '1950 yılında ne oldu?', '["Türkiye’nin ilk Rotary kulübü olan Ankara Rotary Kulübü charter aldı","İlk Uluslararası Asamble yapıldı","Dünya Rotaract Haftası belirlendi","Rotary’nin iki mottosu resmen kabul edildi"]'::jsonb, 3, '/blog/rotary-mottolari-ve-degerleri.html'),
(54, 'rotary', 2, '1955 yılında ne oldu?', '["PolioPlus programı başladı","Rotary Barış Merkezlerinin ilk bursiyerleri eğitime başladı","Türkiye’nin ilk Rotary kulübü olan Ankara Rotary Kulübü charter aldı","Paul Harris Fellow unvanı oluşturuldu"]'::jsonb, 2, '/blog/turkiyede-rotary.html'),
(55, 'rotary', 3, '1957 yılında ne oldu?', '["Rotaract kulüpleri Rotary International’a kişi başı aidat ödemeye başladı","Paul Harris Fellow unvanı oluşturuldu","Rotary, Dört Yönlü Özdenetim’i benimsedi","Ankara Anıttepe Rotaract Kulübü kuruldu"]'::jsonb, 1, '/blog/rotary-vakfi.html'),
(56, 'rotaract', 2, '1962 yılında ne oldu?', '["İlk Interact kulübü kuruldu","Chicago Rotary Kulübü ilk hizmet projesini yaptı","Rotaract’ta zorunlu üst yaş sınırı kalktı","Paul Harris Fellow unvanı oluşturuldu"]'::jsonb, 0, '/blog/interact-nedir.html'),
(57, 'rotary', 3, '1965 yılında ne oldu?', '["“Rotary International” adı benimsendi","Rotary Vakfı bölge ve global hibelerden oluşan yeni modele geçti","Rotary Vakfı resmen bu adı aldı","Rotary Vakfı kulüp projeleri için eşleştirme hibelerine başladı"]'::jsonb, 3, '/blog/rotary-vakfi.html'),
(58, 'rotaract', 2, '1968 yılında ne oldu?', '["Paul Harris Fellow unvanı oluşturuldu","Rotary, Birleşmiş Milletler’in kuruluş konferansında danışmanlık yaptı","İlk Rotaract kulübü kuruldu","Winnipeg kulübüyle Rotary uluslararası oldu"]'::jsonb, 2, '/blog/rotaract-nedir.html'),
(59, 'rotary', 3, '1971 yılında ne oldu?', '["Ankara Anıttepe Rotaract Kulübü kuruldu","Rotary Gençlik Liderlik Ödülleri (RYLA) benimsendi","Rotary Vakfı resmen bu adı aldı","Dünya Rotaract Haftası belirlendi"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(60, 'rotary', 3, '1975 yılında ne oldu?', '["Rotary Gençlik Değişimi resmî program oldu","İlk Uluslararası Asamble yapıldı","ABD dışındaki ilk Rotary konvansiyonu Edinburgh’da yapıldı","Rotary, Birleşmiş Milletler’in kuruluş konferansında danışmanlık yaptı"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(61, 'rotary', 2, '1979 yılında ne oldu?', '["Dünya Rotaract Haftası belirlendi","Çevrenin korunması Rotary’nin odak alanlarına eklendi","Kadınlar dünyanın her yerinde Rotary kulüplerine üye olabildi","Rotary, Filipinler’de çocuk felci aşı projesiyle bu mücadeleye başladı"]'::jsonb, 3, '/blog/cocuk-felcine-son.html'),
(62, 'rotary', 2, '1985 yılında ne oldu?', '["Rotary Gençlik Liderlik Ödülleri (RYLA) benimsendi","Rotary’nin iki mottosu resmen kabul edildi","PolioPlus programı başladı","Rotary Vakfı kulüp projeleri için eşleştirme hibelerine başladı"]'::jsonb, 2, '/blog/cocuk-felcine-son.html'),
(63, 'rotary', 2, '1988 yılında ne oldu?', '["Chicago Rotary Kulübü ilk hizmet projesini yaptı","Rotary, Küresel Çocuk Felcini Eradike Etme Girişimi’nin kurucu ortağı oldu","ABD dışındaki ilk Rotary konvansiyonu Edinburgh’da yapıldı","Anıttepe Rotaract ilk Döneme Merhaba Partisi’ni düzenledi"]'::jsonb, 1, '/blog/cocuk-felcine-son.html'),
(64, 'rotary', 2, '1989 yılında ne oldu?', '["Kadınlar dünyanın her yerinde Rotary kulüplerine üye olabildi","Rotary, Dört Yönlü Özdenetim’i benimsedi","Rotary Vakfı resmen bu adı aldı","Rotaract, Rotary International’ın bir üyelik türü oldu"]'::jsonb, 0, '/blog/rotary-mottolari-ve-degerleri.html'),
(65, 'rotaract', 3, '1992 yılında ne oldu?', '["Rotary, Birleşmiş Milletler’in kuruluş konferansında danışmanlık yaptı","Rotary Vakfı bölge ve global hibelerden oluşan yeni modele geçti","Rotaract kulüpleri Rotary International’a kişi başı aidat ödemeye başladı","Dünya Rotaract Haftası belirlendi"]'::jsonb, 3, '/blog/dunya-rotaract-haftasi.html'),
(66, 'rotary', 3, '2002 yılında ne oldu?', '["İlk Rotary Konvansiyonu Chicago’da toplandı","Ankara Anıttepe Rotaract Kulübü kuruldu","Rotary Barış Merkezlerinin ilk bursiyerleri eğitime başladı","Rotary, Filipinler’de çocuk felci aşı projesiyle bu mücadeleye başladı"]'::jsonb, 2, '/blog/rotary-vakfi.html'),
(67, 'rotary', 3, '2004 yılında ne oldu?', '["Rotary, Birleşmiş Milletler’in kuruluş konferansında danışmanlık yaptı","Arch Klumph Society kuruldu","Rotary Gençlik Liderlik Ödülleri (RYLA) benimsendi","Rotary, Küresel Çocuk Felcini Eradike Etme Girişimi’nin kurucu ortağı oldu"]'::jsonb, 1, '/blog/rotary-vakfi.html'),
(68, 'rotary', 3, '2009 yılında ne oldu?', '["Rotary ile USAID arasındaki su ve hijyen ortaklığı başladı","Kadınlar dünyanın her yerinde Rotary kulüplerine üye olabildi","Rotary Vakfı bölge ve global hibelerden oluşan yeni modele geçti","Winnipeg kulübüyle Rotary uluslararası oldu"]'::jsonb, 0, '/blog/rotary-vakfi.html'),
(69, 'rotary', 3, '2013 yılında ne oldu?', '["İlk Rotaract kulübü kuruldu","İlk Uluslararası Asamble yapıldı","Rotaract’ta zorunlu üst yaş sınırı kalktı","Rotary Vakfı bölge ve global hibelerden oluşan yeni modele geçti"]'::jsonb, 3, '/blog/rotary-vakfi.html'),
(70, 'rotaract', 2, '2019 yılında ne oldu?', '["Rotary Vakfı resmen bu adı aldı","Paul Harris hayatını kaybetti","Rotaract, Rotary International’ın bir üyelik türü oldu","Rotary ile USAID arasındaki su ve hijyen ortaklığı başladı"]'::jsonb, 2, '/blog/rotary-ve-rotaract-farki.html'),
(71, 'rotaract', 2, '2020 yılında ne oldu?', '["Rotary, Filipinler’de çocuk felci aşı projesiyle bu mücadeleye başladı","Rotaract’ta zorunlu üst yaş sınırı kalktı","Rotary’nin iki mottosu resmen kabul edildi","Rotaract kulüpleri Rotary International’a kişi başı aidat ödemeye başladı"]'::jsonb, 1, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(72, 'rotary', 2, '2021 yılında ne oldu?', '["Çevrenin korunması Rotary’nin odak alanlarına eklendi","Rotary, Filipinler’de çocuk felci aşı projesiyle bu mücadeleye başladı","Arch Klumph, Rotary Vakfı’na dönüşecek fonu önerdi","Rotaract’ta zorunlu üst yaş sınırı kalktı"]'::jsonb, 0, '/blog/rotary-nin-calisma-alanlari.html'),
(73, 'rotaract', 3, '2022 yılında ne oldu?', '["ABD dışındaki ilk Rotary konvansiyonu Edinburgh’da yapıldı","Anıttepe Rotaract ilk Döneme Merhaba Partisi’ni düzenledi","Arch Klumph Society kuruldu","Rotaract kulüpleri Rotary International’a kişi başı aidat ödemeye başladı"]'::jsonb, 3, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(74, 'aa', 2, '1996 yılında ne oldu?', '["Rotary ile USAID arasındaki su ve hijyen ortaklığı başladı","İlk Rotaract kulübü kuruldu","Ankara Anıttepe Rotaract Kulübü kuruldu","Rotaract, Rotary International’ın bir üyelik türü oldu"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(75, 'aa', 2, '2007 yılında ne oldu?', '["Kadınlar dünyanın her yerinde Rotary kulüplerine üye olabildi","Anıttepe Rotaract ilk Döneme Merhaba Partisi’ni düzenledi","Rotary Vakfı resmen bu adı aldı","Paul Harris hayatını kaybetti"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(76, 'rotary', 1, '“Rotaryen” ne anlama gelir?', '["Rotary kulübü üyesi","Kulübün yönetim kurulu","Kulübün aidat ve bütçesini yöneten yönetici","Kulübün yazışmalarını ve yoklamasını tutan yönetici"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(77, 'rotary', 2, '“Rotary kulübü üyesi” için hangi terim kullanılır?', '["Mutat toplantı","YK","Dönem","Rotaryen"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(78, 'rotaract', 1, '“Rotaractör” ne anlama gelir?', '["Rotary bölgesini bir yıl yöneten lider","Kulübün düzenli, olağan toplantısı","Rotaract kulübü üyesi","Rotary’nin liselilere yönelik öğrenci değişim programı"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(79, 'rotaract', 2, '“Rotaract kulübü üyesi” için hangi terim kullanılır?', '["RYLA","Rotaractör","Komite","Guvernör"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(80, 'rotaract', 1, '“Interactör” ne anlama gelir?', '["Interact kulübü üyesi","Rotary’nin yıllık uluslararası kongresi","1 Temmuz’da başlayıp 30 Haziran’da biten Rotary yılı","Vakfa 1.000 dolar katkı için verilen Paul Harris Fellow unvanı"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(81, 'rotaract', 2, '“Interact kulübü üyesi” için hangi terim kullanılır?', '["GDB","Rotaractör","Yasama Konseyi","Interactör"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(82, 'rotary', 2, '“GDB” ne anlama gelir?', '["Rotaract kulübü üyesi","Rotary Vakfı’nın büyük uluslararası projelere verdiği destek","Geçmiş dönem başkanı","Kulübün yazışmalarını ve yoklamasını tutan yönetici"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(83, 'rotary', 3, '“Geçmiş dönem başkanı” için hangi terim kullanılır?', '["TRF","GDB","Bölge hibesi","Flama"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(84, 'rotary', 2, '“Asbaşkan” ne anlama gelir?', '["Bir sonraki dönemin başkanı","Kulübün aidat ve bütçesini yöneten yönetici","Rotary’nin liselilere yönelik öğrenci değişim programı","Belirli bir alanda çalışan üye grubu"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(85, 'rotary', 3, '“Bir sonraki dönemin başkanı” için hangi terim kullanılır?', '["Rotaryen","Bölge konferansı","Yasama Konseyi","Asbaşkan"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(86, 'rotary', 1, '“Guvernör” ne anlama gelir?', '["Kulübün Rotary International’dan aldığı kuruluş belgesi","Kulübün adını ve logosunu taşıyan bayrak","Rotary bölgesini bir yıl yöneten lider","Kulübün yönetim kurulu"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(87, 'rotary', 2, '“Rotary bölgesini bir yıl yöneten lider” için hangi terim kullanılır?', '["Rotaractör","Guvernör","Sekreter","RYLA"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(88, 'rotary', 1, '“Mutat toplantı” ne anlama gelir?', '["Kulübün düzenli, olağan toplantısı","Rotary’nin çocuk felcine son verme kampanyası","Vakfa 1.000 dolar katkı için verilen Paul Harris Fellow unvanı","Rotaract ya da Interact kulübüne rehberlik eden Rotary kulübü"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(89, 'rotary', 2, '“Kulübün düzenli, olağan toplantısı” için hangi terim kullanılır?', '["Flama","Bölge hibesi","Asbaşkan","Mutat toplantı"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(90, 'rotary', 2, '“Charter” ne anlama gelir?', '["Kulübün adını ve logosunu taşıyan bayrak","Rotaract ya da Interact kulübüne rehberlik eden Rotary kulübü","Kulübün Rotary International’dan aldığı kuruluş belgesi","Rotary Vakfı (The Rotary Foundation)"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(91, 'rotary', 3, '“Kulübün Rotary International’dan aldığı kuruluş belgesi” için hangi terim kullanılır?', '["Guvernör","Charter","Sponsor kulüp","GDB"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(92, 'rotaract', 1, '“Sponsor kulüp” ne anlama gelir?', '["Rotaract ya da Interact kulübüne rehberlik eden Rotary kulübü","Yeni üyenin kulüp rozetini taktığı tören","Rotary’nin liselilere yönelik öğrenci değişim programı","Rotary’nin kurallarını değiştiren, üç yılda bir toplanan konsey"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(93, 'rotaract', 2, '“Rotaract ya da Interact kulübüne rehberlik eden Rotary kulübü” için hangi terim kullanılır?', '["Gençlik Değişimi","Uluslararası Asamble","YK","Sponsor kulüp"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(94, 'rotary', 1, '“Flama” ne anlama gelir?', '["Rotary Vakfı (The Rotary Foundation)","Rotary kulübü üyesi","Kulübün adını ve logosunu taşıyan bayrak","Interact kulübü üyesi"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(95, 'rotary', 2, '“Kulübün adını ve logosunu taşıyan bayrak” için hangi terim kullanılır?', '["Interactör","Flama","Sekreter","End Polio Now"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(96, 'rotary', 2, '“YK” ne anlama gelir?', '["Kulübün yönetim kurulu","Rotary Vakfı’nın büyük uluslararası projelere verdiği destek","Rotary Vakfı’nın küçük ölçekli kulüp projelerine verdiği destek","Belirli bir alanda çalışan üye grubu"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(97, 'rotary', 3, '“Kulübün yönetim kurulu” için hangi terim kullanılır?', '["Yasama Konseyi","Mutat toplantı","Asbaşkan","YK"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(98, 'rotary', 2, '“Konvansiyon” ne anlama gelir?', '["Rotary bölgesini bir yıl yöneten lider","Kulübün yazışmalarını ve yoklamasını tutan yönetici","Rotary’nin yıllık uluslararası kongresi","Interact kulübü üyesi"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(99, 'rotary', 3, '“Rotary’nin yıllık uluslararası kongresi” için hangi terim kullanılır?', '["Rozet töreni","Konvansiyon","Sekreter","Yasama Konseyi"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(100, 'rotary', 3, '“Uluslararası Asamble” ne anlama gelir?', '["Yeni guvernörlerin yıllık eğitim toplantısı","Yeni üyenin kulüp rozetini taktığı tören","Rotary kulübü üyesi","1 Temmuz’da başlayıp 30 Haziran’da biten Rotary yılı"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(101, 'rotary', 3, '“Yeni guvernörlerin yıllık eğitim toplantısı” için hangi terim kullanılır?', '["Bölge hibesi","Konvansiyon","Dönem","Uluslararası Asamble"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(102, 'rotary', 3, '“Yasama Konseyi” ne anlama gelir?', '["Kulübün Rotary International’dan aldığı kuruluş belgesi","Rotary’nin yıllık uluslararası kongresi","Rotary’nin kurallarını değiştiren, üç yılda bir toplanan konsey","Yeni üyenin kulüp rozetini taktığı tören"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(103, 'rotary', 3, '“Rotary’nin kurallarını değiştiren, üç yılda bir toplanan konsey” için hangi terim kullanılır?', '["Arch Klumph Society","Yasama Konseyi","Sayman","End Polio Now"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(104, 'rotary', 2, '“TRF” ne anlama gelir?', '["Rotary Vakfı (The Rotary Foundation)","Rotary Vakfı’nın küçük ölçekli kulüp projelerine verdiği destek","Geçmiş dönem başkanı","Yeni üyenin kulüp rozetini taktığı tören"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(105, 'rotary', 3, '“Rotary Vakfı (The Rotary Foundation)” için hangi terim kullanılır?', '["Rotaryen","Mutat toplantı","Yasama Konseyi","TRF"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(106, 'rotary', 2, '“PHF” ne anlama gelir?', '["Kulübün adını ve logosunu taşıyan bayrak","Bölgedeki kulüplerin yıllık buluşması","Vakfa 1.000 dolar katkı için verilen Paul Harris Fellow unvanı","Yeni guvernörlerin yıllık eğitim toplantısı"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(107, 'rotary', 3, '“Vakfa 1.000 dolar katkı için verilen Paul Harris Fellow unvanı” için hangi terim kullanılır?', '["Guvernör","PHF","End Polio Now","Rozet töreni"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(108, 'rotary', 2, '“RYLA” ne anlama gelir?', '["Rotary’nin gençlik liderliği programı","Bölgedeki kulüplerin yıllık buluşması","Rotary Vakfı’nın büyük uluslararası projelere verdiği destek","Rotaract kulübü üyesi"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(109, 'rotary', 3, '“Rotary’nin gençlik liderliği programı” için hangi terim kullanılır?', '["Charter","Komite","End Polio Now","RYLA"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(110, 'rotary', 2, '“Global hibe” ne anlama gelir?', '["Rotary’nin liselilere yönelik öğrenci değişim programı","Yeni guvernörlerin yıllık eğitim toplantısı","Rotary Vakfı’nın büyük uluslararası projelere verdiği destek","Rotary Vakfı (The Rotary Foundation)"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(111, 'rotary', 3, '“Rotary Vakfı’nın büyük uluslararası projelere verdiği destek” için hangi terim kullanılır?', '["PHF","Global hibe","Asbaşkan","Flama"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(112, 'rotary', 2, '“Bölge hibesi” ne anlama gelir?', '["Rotary Vakfı’nın küçük ölçekli kulüp projelerine verdiği destek","Rotary’nin yıllık uluslararası kongresi","Belirli bir alanda çalışan üye grubu","Rotary’nin gençlik liderliği programı"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(113, 'rotary', 3, '“Rotary Vakfı’nın küçük ölçekli kulüp projelerine verdiği destek” için hangi terim kullanılır?', '["RYLA","PHF","Rozet töreni","Bölge hibesi"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(114, 'rotary', 1, '“End Polio Now” ne anlama gelir?', '["Vakfa 250.000 dolar ve üzeri bağış yapanların onurlandırıldığı topluluk","Bir sonraki dönemin başkanı","Rotary’nin çocuk felcine son verme kampanyası","Interact kulübü üyesi"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(115, 'rotary', 2, '“Rotary’nin çocuk felcine son verme kampanyası” için hangi terim kullanılır?', '["Asbaşkan","End Polio Now","PHF","TRF"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(116, 'rotary', 2, '“Bölge konferansı” ne anlama gelir?', '["Bölgedeki kulüplerin yıllık buluşması","Belirli bir alanda çalışan üye grubu","Kulübün yazışmalarını ve yoklamasını tutan yönetici","Rotary Vakfı’nın büyük uluslararası projelere verdiği destek"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(117, 'rotary', 3, '“Bölgedeki kulüplerin yıllık buluşması” için hangi terim kullanılır?', '["Global hibe","Asbaşkan","Mutat toplantı","Bölge konferansı"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(118, 'rotary', 1, '“Dönem” ne anlama gelir?', '["Kulübün yönetim kurulu","Kulübün aidat ve bütçesini yöneten yönetici","1 Temmuz’da başlayıp 30 Haziran’da biten Rotary yılı","Rotary’nin kurallarını değiştiren, üç yılda bir toplanan konsey"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(119, 'rotary', 2, '“1 Temmuz’da başlayıp 30 Haziran’da biten Rotary yılı” için hangi terim kullanılır?', '["Yasama Konseyi","Dönem","Bölge konferansı","Global hibe"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(120, 'rotary', 2, '“Rozet töreni” ne anlama gelir?', '["Yeni üyenin kulüp rozetini taktığı tören","Rotary Vakfı’nın küçük ölçekli kulüp projelerine verdiği destek","Geçmiş dönem başkanı","Kulübün adını ve logosunu taşıyan bayrak"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(121, 'rotary', 3, '“Yeni üyenin kulüp rozetini taktığı tören” için hangi terim kullanılır?', '["Arch Klumph Society","Yasama Konseyi","Mutat toplantı","Rozet töreni"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(122, 'rotary', 3, '“Gençlik Değişimi” ne anlama gelir?', '["Rotary Vakfı’nın büyük uluslararası projelere verdiği destek","Geçmiş dönem başkanı","Rotary’nin liselilere yönelik öğrenci değişim programı","Kulübün aidat ve bütçesini yöneten yönetici"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(123, 'rotary', 3, '“Rotary’nin liselilere yönelik öğrenci değişim programı” için hangi terim kullanılır?', '["Dönem","Gençlik Değişimi","Flama","Konvansiyon"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(124, 'rotary', 2, '“Sekreter” ne anlama gelir?', '["Kulübün yazışmalarını ve yoklamasını tutan yönetici","Rotary’nin kurallarını değiştiren, üç yılda bir toplanan konsey","Rotary Vakfı (The Rotary Foundation)","Vakfa 1.000 dolar katkı için verilen Paul Harris Fellow unvanı"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(125, 'rotary', 3, '“Kulübün yazışmalarını ve yoklamasını tutan yönetici” için hangi terim kullanılır?', '["Bölge hibesi","Rotaractör","Rozet töreni","Sekreter"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(126, 'rotary', 1, '“Sayman” ne anlama gelir?', '["Bölgedeki kulüplerin yıllık buluşması","Vakfa 250.000 dolar ve üzeri bağış yapanların onurlandırıldığı topluluk","Kulübün aidat ve bütçesini yöneten yönetici","Rotary’nin yıllık uluslararası kongresi"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(127, 'rotary', 2, '“Kulübün aidat ve bütçesini yöneten yönetici” için hangi terim kullanılır?', '["RYLA","Sayman","Charter","Flama"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(128, 'rotary', 2, '“Komite” ne anlama gelir?', '["Belirli bir alanda çalışan üye grubu","Bir sonraki dönemin başkanı","Rotary Vakfı’nın küçük ölçekli kulüp projelerine verdiği destek","Rotary’nin çocuk felcine son verme kampanyası"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(129, 'rotary', 3, '“Belirli bir alanda çalışan üye grubu” için hangi terim kullanılır?', '["Sponsor kulüp","GDB","Rozet töreni","Komite"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(130, 'rotary', 3, '“Arch Klumph Society” ne anlama gelir?', '["Rotary Vakfı (The Rotary Foundation)","Bir sonraki dönemin başkanı","Vakfa 250.000 dolar ve üzeri bağış yapanların onurlandırıldığı topluluk","Kulübün adını ve logosunu taşıyan bayrak"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(131, 'rotary', 3, '“Vakfa 250.000 dolar ve üzeri bağış yapanların onurlandırıldığı topluluk” için hangi terim kullanılır?', '["YK","Arch Klumph Society","Sekreter","Bölge konferansı"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(132, 'rotary', 1, 'Rotary’nin yedi odak alanından biri hangisidir?', '["Barış ve çatışmaların önlenmesi","Otomotiv sanayi","Gayrimenkul yatırımı","Uzay araştırmaları"]'::jsonb, 0, '/blog/rotary-nin-calisma-alanlari.html'),
(133, 'rotary', 2, 'Hangisi Rotary’nin odak alanlarından biri DEĞİLDİR?', '["Toplumsal ekonomik kalkınma","Hastalıkların önlenmesi ve tedavisi","Barış ve çatışmaların önlenmesi","Uzay araştırmaları"]'::jsonb, 3, '/blog/rotary-nin-calisma-alanlari.html'),
(134, 'rotary', 1, 'Hangisi Rotary’nin odak alanlarından biridir?', '["Gayrimenkul yatırımı","Otomotiv sanayi","Hastalıkların önlenmesi ve tedavisi","Bilgisayar oyunları"]'::jsonb, 2, '/blog/rotary-nin-calisma-alanlari.html'),
(135, 'rotary', 2, 'Hangisi Rotary’nin odak alanlarından biri DEĞİLDİR?', '["Temel eğitim ve okuryazarlık","Profesyonel spor","Su, sanitasyon ve hijyen","Toplumsal ekonomik kalkınma"]'::jsonb, 1, '/blog/rotary-nin-calisma-alanlari.html'),
(136, 'rotary', 1, 'Rotary’nin yedi odak alanından biri hangisidir?', '["Su, sanitasyon ve hijyen","Profesyonel spor","Gayrimenkul yatırımı","Bilgisayar oyunları"]'::jsonb, 0, '/blog/rotary-nin-calisma-alanlari.html'),
(137, 'rotary', 2, 'Hangisi Rotary’nin odak alanlarından biri DEĞİLDİR?', '["Barış ve çatışmaların önlenmesi","Temel eğitim ve okuryazarlık","Toplumsal ekonomik kalkınma","Moda tasarımı"]'::jsonb, 3, '/blog/rotary-nin-calisma-alanlari.html'),
(138, 'rotary', 1, 'Hangisi Rotary’nin odak alanlarından biridir?', '["Otomotiv sanayi","Moda tasarımı","Anne ve çocuk sağlığı","Profesyonel spor"]'::jsonb, 2, '/blog/rotary-nin-calisma-alanlari.html'),
(139, 'rotary', 2, 'Hangisi Rotary’nin odak alanlarından biri DEĞİLDİR?', '["Hastalıkların önlenmesi ve tedavisi","Otomotiv sanayi","Temel eğitim ve okuryazarlık","Çevrenin korunması"]'::jsonb, 1, '/blog/rotary-nin-calisma-alanlari.html'),
(140, 'rotary', 1, 'Rotary’nin yedi odak alanından biri hangisidir?', '["Temel eğitim ve okuryazarlık","Moda tasarımı","Otomotiv sanayi","Bilgisayar oyunları"]'::jsonb, 0, '/blog/rotary-nin-calisma-alanlari.html'),
(141, 'rotary', 2, 'Hangisi Rotary’nin odak alanlarından biri DEĞİLDİR?', '["Toplumsal ekonomik kalkınma","Hastalıkların önlenmesi ve tedavisi","Çevrenin korunması","Bilgisayar oyunları"]'::jsonb, 3, '/blog/rotary-nin-calisma-alanlari.html'),
(142, 'rotary', 1, 'Hangisi Rotary’nin odak alanlarından biridir?', '["Profesyonel spor","Moda tasarımı","Toplumsal ekonomik kalkınma","Gayrimenkul yatırımı"]'::jsonb, 2, '/blog/rotary-nin-calisma-alanlari.html'),
(143, 'rotary', 2, 'Hangisi Rotary’nin odak alanlarından biri DEĞİLDİR?', '["Temel eğitim ve okuryazarlık","Gayrimenkul yatırımı","Su, sanitasyon ve hijyen","Toplumsal ekonomik kalkınma"]'::jsonb, 1, '/blog/rotary-nin-calisma-alanlari.html'),
(144, 'rotary', 1, 'Rotary’nin yedi odak alanından biri hangisidir?', '["Çevrenin korunması","Bilgisayar oyunları","Gayrimenkul yatırımı","Moda tasarımı"]'::jsonb, 0, '/blog/rotary-nin-calisma-alanlari.html'),
(145, 'rotary', 2, 'Hangisi Rotary’nin odak alanlarından biri DEĞİLDİR?', '["Su, sanitasyon ve hijyen","Barış ve çatışmaların önlenmesi","Anne ve çocuk sağlığı","Siyasi kampanyalar"]'::jsonb, 3, '/blog/rotary-nin-calisma-alanlari.html'),
(146, 'rotary', 1, 'Hangisi Rotary’nin beş temel değerinden biridir?', '["Şöhret","Rekabet","Dostluk","Gösteriş"]'::jsonb, 2, '/blog/rotary-mottolari-ve-degerleri.html'),
(147, 'rotary', 2, 'Hangisi Rotary’nin temel değerlerinden biri DEĞİLDİR?', '["Dürüstlük","Rekabet","Çeşitlilik","Hizmet"]'::jsonb, 1, '/blog/rotary-mottolari-ve-degerleri.html'),
(148, 'rotary', 1, 'Hangisi Rotary’nin beş temel değerinden biridir?', '["Dürüstlük","Gösteriş","Güç","Şöhret"]'::jsonb, 0, '/blog/rotary-mottolari-ve-degerleri.html'),
(149, 'rotary', 2, 'Hangisi Rotary’nin temel değerlerinden biri DEĞİLDİR?', '["Hizmet","Dostluk","Dürüstlük","Gösteriş"]'::jsonb, 3, '/blog/rotary-mottolari-ve-degerleri.html'),
(150, 'rotary', 1, 'Hangisi Rotary’nin beş temel değerinden biridir?', '["Gösteriş","Rekabet","Çeşitlilik","Güç"]'::jsonb, 2, '/blog/rotary-mottolari-ve-degerleri.html'),
(151, 'rotary', 2, 'Hangisi Rotary’nin temel değerlerinden biri DEĞİLDİR?', '["Liderlik","Kazanç","Hizmet","Dostluk"]'::jsonb, 1, '/blog/rotary-mottolari-ve-degerleri.html'),
(152, 'rotary', 1, 'Hangisi Rotary’nin beş temel değerinden biridir?', '["Hizmet","Güç","Gösteriş","Şöhret"]'::jsonb, 0, '/blog/rotary-mottolari-ve-degerleri.html'),
(153, 'rotary', 2, 'Hangisi Rotary’nin temel değerlerinden biri DEĞİLDİR?', '["Dürüstlük","Dostluk","Hizmet","Şöhret"]'::jsonb, 3, '/blog/rotary-mottolari-ve-degerleri.html'),
(154, 'rotary', 1, 'Hangisi Rotary’nin beş temel değerinden biridir?', '["Gösteriş","Şöhret","Liderlik","Rekabet"]'::jsonb, 2, '/blog/rotary-mottolari-ve-degerleri.html'),
(155, 'rotary', 2, 'Hangisi Rotary’nin temel değerlerinden biri DEĞİLDİR?', '["Hizmet","Güç","Dostluk","Dürüstlük"]'::jsonb, 1, '/blog/rotary-mottolari-ve-degerleri.html'),
(156, 'rotary', 2, 'Hangisi Rotary’nin beş hizmet yolundan biridir?', '["Kulüp hizmeti","Satış hizmeti","Ticari hizmet","Kamu ihalesi"]'::jsonb, 0, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(157, 'rotary', 3, 'Hangisi Rotary’nin hizmet yollarından biri DEĞİLDİR?', '["Meslek hizmeti","Gençlik hizmeti","Toplum hizmeti","Ticari hizmet"]'::jsonb, 3, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(158, 'rotary', 2, 'Hangisi Rotary’nin beş hizmet yolundan biridir?', '["Askerî hizmet","Reklam hizmeti","Meslek hizmeti","Kamu ihalesi"]'::jsonb, 2, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(159, 'rotary', 3, 'Hangisi Rotary’nin hizmet yollarından biri DEĞİLDİR?', '["Meslek hizmeti","Askerî hizmet","Kulüp hizmeti","Gençlik hizmeti"]'::jsonb, 1, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(160, 'rotary', 2, 'Hangisi Rotary’nin beş hizmet yolundan biridir?', '["Toplum hizmeti","Satış hizmeti","Kamu ihalesi","Reklam hizmeti"]'::jsonb, 0, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(161, 'rotary', 3, 'Hangisi Rotary’nin hizmet yollarından biri DEĞİLDİR?', '["Meslek hizmeti","Uluslararası hizmet","Kulüp hizmeti","Kamu ihalesi"]'::jsonb, 3, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(162, 'rotary', 2, 'Hangisi Rotary’nin beş hizmet yolundan biridir?', '["Satış hizmeti","Reklam hizmeti","Uluslararası hizmet","Askerî hizmet"]'::jsonb, 2, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(163, 'rotary', 3, 'Hangisi Rotary’nin hizmet yollarından biri DEĞİLDİR?', '["Gençlik hizmeti","Satış hizmeti","Kulüp hizmeti","Uluslararası hizmet"]'::jsonb, 1, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(164, 'rotary', 2, 'Hangisi Rotary’nin beş hizmet yolundan biridir?', '["Gençlik hizmeti","Ticari hizmet","Askerî hizmet","Reklam hizmeti"]'::jsonb, 0, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(165, 'rotary', 3, 'Hangisi Rotary’nin hizmet yollarından biri DEĞİLDİR?', '["Toplum hizmeti","Meslek hizmeti","Uluslararası hizmet","Reklam hizmeti"]'::jsonb, 3, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(166, 'rotary', 3, 'Dört Yönlü Özdenetim’in birinci sorusu hangisidir?', '["İlgili herkes için adil mi?","İyi niyet ve daha iyi dostluklar oluşturacak mı?","Doğru mu?","İlgili herkesin yararına mı?"]'::jsonb, 2, '/blog/dort-yonlu-ozdenetim.html'),
(167, 'rotary', 1, 'Hangisi Dört Yönlü Özdenetim’in sorularından biridir?', '["Kârlı mı?","Doğru mu?","Popüler mi?","Herkes beğenecek mi?"]'::jsonb, 1, '/blog/dort-yonlu-ozdenetim.html'),
(168, 'rotary', 3, 'Dört Yönlü Özdenetim’in ikinci sorusu hangisidir?', '["İlgili herkes için adil mi?","Doğru mu?","İyi niyet ve daha iyi dostluklar oluşturacak mı?","İlgili herkesin yararına mı?"]'::jsonb, 0, '/blog/dort-yonlu-ozdenetim.html'),
(169, 'rotary', 1, 'Hangisi Dört Yönlü Özdenetim’in sorularından biridir?', '["Bana faydalı mı?","Hızlı mı?","Popüler mi?","İlgili herkes için adil mi?"]'::jsonb, 3, '/blog/dort-yonlu-ozdenetim.html'),
(170, 'rotary', 3, 'Dört Yönlü Özdenetim’in üçüncü sorusu hangisidir?', '["Doğru mu?","İlgili herkes için adil mi?","İyi niyet ve daha iyi dostluklar oluşturacak mı?","İlgili herkesin yararına mı?"]'::jsonb, 2, '/blog/dort-yonlu-ozdenetim.html'),
(171, 'rotary', 1, 'Hangisi Dört Yönlü Özdenetim’in sorularından biridir?', '["Kârlı mı?","İyi niyet ve daha iyi dostluklar oluşturacak mı?","Bana faydalı mı?","Herkes beğenecek mi?"]'::jsonb, 1, '/blog/dort-yonlu-ozdenetim.html'),
(172, 'rotary', 3, 'Dört Yönlü Özdenetim’in dördüncü sorusu hangisidir?', '["İlgili herkesin yararına mı?","Doğru mu?","İlgili herkes için adil mi?","İyi niyet ve daha iyi dostluklar oluşturacak mı?"]'::jsonb, 0, '/blog/dort-yonlu-ozdenetim.html'),
(173, 'rotary', 1, 'Hangisi Dört Yönlü Özdenetim’in sorularından biridir?', '["Bana faydalı mı?","Kolay mı?","Kârlı mı?","İlgili herkesin yararına mı?"]'::jsonb, 3, '/blog/dort-yonlu-ozdenetim.html'),
(174, 'rotary', 1, 'İlk dört Rotaryen’den Paul Harris’in mesleği neydi?', '["Maden mühendisi","Kömür tüccarı","Avukat","Terzi"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(175, 'rotary', 3, 'İlk dört Rotaryen’den hangisi avukat idi?', '["Gustavus Loehr","Paul Harris","Silvester Schiele","Hiram Shorey"]'::jsonb, 1, '/blog/rotary-nin-kuruculari.html'),
(176, 'rotary', 3, 'İlk dört Rotaryen’den Gustavus Loehr’in mesleği neydi?', '["Maden mühendisi","Avukat","Kömür tüccarı","Terzi"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(177, 'rotary', 3, 'İlk dört Rotaryen’den hangisi maden mühendisi idi?', '["Paul Harris","Silvester Schiele","Hiram Shorey","Gustavus Loehr"]'::jsonb, 3, '/blog/rotary-nin-kuruculari.html'),
(178, 'rotary', 3, 'İlk dört Rotaryen’den Silvester Schiele’in mesleği neydi?', '["Avukat","Maden mühendisi","Kömür tüccarı","Terzi"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(179, 'rotary', 3, 'İlk dört Rotaryen’den hangisi kömür tüccarı idi?', '["Paul Harris","Silvester Schiele","Gustavus Loehr","Hiram Shorey"]'::jsonb, 1, '/blog/rotary-nin-kuruculari.html'),
(180, 'rotary', 3, 'İlk dört Rotaryen’den Hiram Shorey’in mesleği neydi?', '["Terzi","Avukat","Maden mühendisi","Kömür tüccarı"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(181, 'rotary', 3, 'İlk dört Rotaryen’den hangisi terzi idi?', '["Paul Harris","Gustavus Loehr","Silvester Schiele","Hiram Shorey"]'::jsonb, 3, '/blog/rotary-nin-kuruculari.html'),
(182, 'rotary', 1, 'Rotary’nin kurucusu kimdir?', '["Arch Klumph","Herbert J. Taylor","Paul Harris","Silvester Schiele"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(183, 'rotary', 2, 'Rotary Vakfı’na dönüşen fonu 1917’de kim önerdi?', '["Chesley R. Perry","Arch Klumph","Paul Harris","Herbert J. Taylor"]'::jsonb, 1, '/blog/rotary-nin-kuruculari.html'),
(184, 'rotary', 2, 'Dört Yönlü Özdenetim’i kim yazdı?', '["Herbert J. Taylor","Silvester Schiele","Gustavus Loehr","Paul Harris"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(185, 'rotary', 3, '1910–1942 arasında Rotary’nin genel sekreteri kimdi?', '["Silvester Schiele","Arch Klumph","Paul Harris","Chesley R. Perry"]'::jsonb, 3, '/blog/rotary-nin-kuruculari.html'),
(186, 'rotary', 3, 'Chicago Rotary Kulübü’nün ilk başkanı kimdi?', '["Herbert J. Taylor","Gustavus Loehr","Silvester Schiele","Chesley R. Perry"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(187, 'rotary', 2, 'İlk Rotary toplantısı kimin ofisinde yapıldı?', '["Silvester Schiele","Gustavus Loehr","Paul Harris","Chesley R. Perry"]'::jsonb, 1, '/blog/rotary-nin-kuruculari.html'),
(188, 'rotary', 2, 'Paul Harris Fellow unvanı adını kimden alır?', '["Paul Harris","Arch Klumph","Gustavus Loehr","Herbert J. Taylor"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(189, 'rotary', 3, 'Vakfın büyük bağışçılarını onurlandıran topluluk adını kimden alır?', '["Chesley R. Perry","Silvester Schiele","Gustavus Loehr","Arch Klumph"]'::jsonb, 3, '/blog/rotary-nin-kuruculari.html'),
(190, 'rotary', 2, 'Rotary kulübü olan ikinci şehir hangisidir?', '["Londra","Winnipeg","San Francisco","Dublin"]'::jsonb, 2, '/blog/rotary-nin-hikayesi.html'),
(191, 'rotary', 2, 'ABD dışındaki ilk Rotary kulübü hangi şehirde kuruldu?', '["Londra","Winnipeg","Toronto","Paris"]'::jsonb, 1, '/blog/rotary-nin-hikayesi.html'),
(192, 'rotary', 3, 'Avrupa’da charter alan ilk Rotary kulübü hangi şehirdedir?', '["Londra","Paris","Berlin","Madrid"]'::jsonb, 0, '/blog/rotary-nin-hikayesi.html'),
(193, 'rotary', 3, 'Güney Amerika’nın ilk Rotary kulübü hangi şehirde kuruldu?', '["Buenos Aires","Rio de Janeiro","Lima","Montevideo"]'::jsonb, 3, '/blog/rotary-nin-hikayesi.html'),
(194, 'rotary', 3, 'Asya’da charter alan ilk Rotary kulübü hangi şehirdedir?', '["Tokyo","Pekin","Manila","Bombay"]'::jsonb, 2, '/blog/rotary-nin-hikayesi.html'),
(195, 'rotary', 3, 'Afrika’nın ilk Rotary kulübü hangi şehirde kuruldu?', '["Kahire","Johannesburg","Lagos","Nairobi"]'::jsonb, 1, '/blog/rotary-nin-hikayesi.html'),
(196, 'rotary', 3, 'Avustralya’da charter alan ilk Rotary kulübü hangi şehirdedir?', '["Melbourne","Sidney","Perth","Brisbane"]'::jsonb, 0, '/blog/rotary-nin-hikayesi.html'),
(197, 'rotary', 3, 'Hindistan’ın ilk Rotary kulübü hangi şehirde kuruldu?', '["Yeni Delhi","Bombay","Madras","Kalküta"]'::jsonb, 3, '/blog/rotary-nin-hikayesi.html'),
(198, 'rotary', 2, 'Türkiye’nin ilk Rotary kulübü hangi şehirde kuruldu?', '["İstanbul","İzmir","Ankara","Bursa"]'::jsonb, 2, '/blog/rotary-nin-hikayesi.html'),
(199, 'rotary', 1, 'İlk Rotary toplantısı hangi şehirde yapıldı?', '["New York","Chicago","Boston","Londra"]'::jsonb, 1, '/blog/rotary-nin-hikayesi.html'),
(200, 'rotaract', 2, 'İlk Rotaract kulübü hangi şehirde kuruldu?', '["Charlotte","Chicago","New York","Atlanta"]'::jsonb, 0, '/blog/rotary-nin-hikayesi.html'),
(201, 'rotaract', 3, 'İlk Interact kulübü hangi eyalette kuruldu?', '["Kaliforniya","Teksas","Illinois","Florida"]'::jsonb, 3, '/blog/rotary-nin-hikayesi.html'),
(202, 'rotary', 2, 'Rotary International’ın genel merkezi hangi şehirdedir?', '["Chicago","New York","Evanston","Cenevre"]'::jsonb, 2, '/blog/rotary-nin-hikayesi.html'),
(203, 'rotary', 3, 'Hangisi Rotary’nin uluslararası ofislerinden birinin bulunduğu şehirdir?', '["İstanbul","Zürih","Paris","Madrid"]'::jsonb, 1, '/blog/rotary-nin-hikayesi.html'),
(204, 'rotary', 3, 'Rotary’nin hangi ofisi Asya’dadır?', '["Tokyo","Dubai","Bangkok","Singapur"]'::jsonb, 0, '/blog/rotary-nin-hikayesi.html'),
(205, 'rotary', 2, 'ABD dışındaki ilk Rotary konvansiyonu hangi şehirde yapıldı?', '["Londra","Paris","Toronto","Edinburgh"]'::jsonb, 3, '/blog/rotary-nin-hikayesi.html'),
(206, 'rotary', 1, 'Rotary’nin ana mottosu hangisidir?', '["Think Globally","Together We Can","Service Above Self","Make a Difference"]'::jsonb, 2, '/blog/rotary-mottolari-ve-degerleri.html'),
(207, 'rotary', 1, '“Service Above Self” mottosunun Türkçesi nedir?', '["Hizmet yoluyla dostluk","Kendinden önce hizmet","Birlikte daha güçlü","Önce kulüp"]'::jsonb, 1, '/blog/rotary-mottolari-ve-degerleri.html'),
(208, 'rotary', 2, 'Rotary’nin ikinci mottosu hangisidir?', '["One Profits Most Who Serves Best","Service Above Self","Fellowship Through Service","People of Action"]'::jsonb, 0, '/blog/rotary-mottolari-ve-degerleri.html'),
(209, 'rotary', 3, 'Rotary’nin mottolarının ilk hâlleri hangi yıl benimsendi?', '["1905","1920","1945","1911"]'::jsonb, 3, '/blog/rotary-mottolari-ve-degerleri.html'),
(210, 'rotary', 1, '“Rotary” adı nereden gelir?', '["Kurucunun soyadından","Bir çark fabrikasından","Toplantıların üyelerin iş yerlerinde sırayla yapılmasından","Latince “dostluk” kelimesinden"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(211, 'rotary', 2, 'İlk Rotary toplantısı hangi numaralı odada yapıldı?', '["101","711","305","1905"]'::jsonb, 1, '/blog/rotary-nin-kuruculari.html'),
(212, 'rotary', 3, 'Oda 711 bugün nerede yeniden kurulmuş olarak görülebilir?', '["Rotary’nin Evanston’daki genel merkezinde","Beyaz Saray’da","Chicago Belediyesi’nde","Bir Londra müzesinde"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(213, 'rotary', 1, 'İlk Rotary toplantısına kaç kişi katıldı?', '["2","10","25","4"]'::jsonb, 3, '/blog/rotary-nin-kuruculari.html'),
(214, 'rotary', 2, 'Rotary’nin kuruluş günü hangisidir?', '["1 Temmuz","24 Ekim","23 Şubat","13 Mart"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(215, 'rotary', 1, 'Rotary yılı hangi tarihte başlar?', '["1 Ocak","1 Temmuz","23 Şubat","1 Eylül"]'::jsonb, 1, '/blog/rotary-nasil-calisir.html'),
(216, 'rotary', 1, 'Rotary yılı hangi tarihte biter?', '["30 Haziran","31 Aralık","31 Ağustos","31 Mayıs"]'::jsonb, 0, '/blog/rotary-nasil-calisir.html'),
(217, 'rotary', 1, 'Rotary International başkanının görev süresi ne kadardır?', '["2 yıl","3 yıl","4 yıl","1 yıl"]'::jsonb, 3, '/blog/rotary-nasil-calisir.html'),
(218, 'rotary', 2, 'Rotary International direktörleri kaç yıllığına görev yapar?', '["1 yıl","3 yıl","2 yıl","5 yıl"]'::jsonb, 2, '/blog/rotary-nasil-calisir.html'),
(219, 'rotary', 3, 'Rotary Vakfı mütevellileri kaç yıllığına görev yapar?', '["1 yıl","4 yıl","2 yıl","10 yıl"]'::jsonb, 1, '/blog/rotary-nasil-calisir.html'),
(220, 'rotary', 1, 'Bir Rotary bölge guvernörünün görev süresi ne kadardır?', '["1 yıl","6 ay","3 yıl","5 yıl"]'::jsonb, 0, '/blog/rotary-nasil-calisir.html'),
(221, 'rotary', 2, 'Rotary’nin Yasama Konseyi kaç yılda bir toplanır?', '["Her yıl","5 yılda bir","10 yılda bir","3 yılda bir"]'::jsonb, 3, '/blog/rotary-nasil-calisir.html'),
(222, 'rotary', 2, 'Rotary Konvansiyonu ne sıklıkla yapılır?', '["İki yılda bir","Beş yılda bir","Her yıl","On yılda bir"]'::jsonb, 2, '/blog/rotary-nasil-calisir.html'),
(223, 'rotary', 3, 'Uluslararası Asamble genellikle hangi ayda yapılır?', '["Temmuz","Ocak","Ekim","Nisan"]'::jsonb, 1, '/blog/rotary-nasil-calisir.html'),
(224, 'rotary', 2, 'Rotary kulüplerini destekleyen küresel çatı kuruluşun adı nedir?', '["Rotary International","Rotary Vakfı","Rotary Bölgesi","Rotary Konseyi"]'::jsonb, 0, '/blog/rotary-nasil-calisir.html'),
(225, 'rotary', 1, 'Rotary’nin projeleri finanse eden hayır kolu hangisidir?', '["Rotary Bankası","Rotary Fonu A.Ş.","Rotary Konvansiyonu","Rotary Vakfı"]'::jsonb, 3, '/blog/rotary-vakfi.html'),
(226, 'rotary', 2, 'Rotary kulüpleri yönetim açısından nasıldır?', '["Tamamen genel merkeze bağlı","Devlet tarafından yönetilir","Özerk; kendi kararlarını verir","Guvernör tarafından atanır"]'::jsonb, 2, '/blog/rotary-nasil-calisir.html'),
(227, 'rotary', 2, 'Rotary’de kulüpler coğrafi olarak hangi birimlerde gruplanır?', '["Eyaletlerde","Bölgelerde","Şubelerde","Federasyonlarda"]'::jsonb, 1, '/blog/rotary-nasil-calisir.html'),
(228, 'rotary', 2, 'Dünyada yaklaşık kaç Rotary kulübü vardır?', '["45.000’i aşkın","500 kadar","5.000 kadar","1 milyonu aşkın"]'::jsonb, 0, '/blog/rotary-nedir.html'),
(229, 'rotary', 2, 'Rotary’nin üye sayısı yaklaşık kaçtır?', '["10.000 kadar","100.000 kadar","50 milyon","1 milyonu aşkın"]'::jsonb, 3, '/blog/rotary-nedir.html'),
(230, 'rotary', 3, 'Rotary’nin genel merkezinde ve ofislerinde yaklaşık kaç kişi çalışır?', '["50 kadar","10.000’i aşkın","800’ü aşkın","100.000 kadar"]'::jsonb, 2, '/blog/rotary-nasil-calisir.html'),
(231, 'rotary', 2, 'Rotary Vakfı’na yapılan ilk bağış ne kadardı?', '["1 dolar","26,50 dolar","100 dolar","1.000 dolar"]'::jsonb, 1, '/blog/rotary-vakfi.html'),
(232, 'rotary', 3, 'Rotary Vakfı’na ilk bağışı hangi kulüp yaptı?', '["Kansas City Rotary Kulübü","Chicago Rotary Kulübü","Londra Rotary Kulübü","Ankara Rotary Kulübü"]'::jsonb, 0, '/blog/rotary-vakfi.html'),
(233, 'rotary', 2, 'Rotary Vakfı bugüne kadar projelere yaklaşık ne kadar harcadı?', '["65 milyon dolar","650 milyon dolar","65 milyar dolar","6,5 milyar dolar"]'::jsonb, 3, '/blog/rotary-vakfi.html'),
(234, 'rotary', 2, 'Paul Harris Fellow unvanı için Vakfa ne kadar katkı yapılır?', '["100 dolar","500 dolar","1.000 dolar","10.000 dolar"]'::jsonb, 2, '/blog/rotary-vakfi.html'),
(235, 'rotary', 3, 'Arch Klumph Society için gereken bağış ne kadardır?', '["1.000 dolar","250.000 dolar ve üzeri","10.000 dolar","1 milyon dolar"]'::jsonb, 1, '/blog/rotary-vakfi.html'),
(236, 'rotary', 3, 'Rotary Vakfı’nın ilk programı neydi?', '["Yurt dışında lisansüstü eğitim bursları","Çocuk felci aşısı","Deprem yardımı","Su kuyuları"]'::jsonb, 0, '/blog/rotary-vakfi.html'),
(237, 'rotary', 3, 'Programs of Scale ödülünü ilk alan program hangisidir?', '["Hindistan’da okuma programı","Brezilya’da su programı","Türkiye’de deprem programı","Zambiya’da sıtmayla mücadele programı"]'::jsonb, 3, '/blog/rotary-vakfi.html'),
(238, 'rotary', 2, 'Rotary, kuruluşunun kaçıncı yılında altı kıtada kulübe sahipti?', '["5.","50.","16.","100."]'::jsonb, 2, '/blog/rotary-nin-hikayesi.html'),
(239, 'rotary', 2, 'Rotary 1921’de anayasasına hangi hedefi ekledi?', '["Spor turnuvalarını","Barışı ve uluslararası iyi niyeti","Siyasi temsil","Ticari reklamı"]'::jsonb, 1, '/blog/rotary-nin-hikayesi.html'),
(240, 'rotary', 3, 'The Rotarian dergisinin adı 2020’de neye dönüştü?', '["Rotary","Rotary Today","Service","The Wheel"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(241, 'rotary', 2, 'Rotary’nin genel sekreteri aynı zamanda hangi görevi üstlenir?', '["Başkan","Guvernör","Sayman","CEO (genel müdür)"]'::jsonb, 3, '/blog/rotary-nasil-calisir.html'),
(242, 'rotary', 3, 'Türkiye’de kaç Rotary bölgesi vardır?', '["1","5","3","7"]'::jsonb, 2, '/blog/turkiyede-rotary.html'),
(243, 'rotary', 2, 'Ankara’daki Rotary kulüpleri hangi bölgededir?', '["2420","2430","2440","2450"]'::jsonb, 1, '/blog/turkiyede-rotary.html'),
(244, 'rotary', 3, 'Rotary’nin 2025 raporuna göre Türkiye’de yaklaşık kaç Rotary kulübü var?', '["250 civarı","25 civarı","1.000 civarı","5.000 civarı"]'::jsonb, 0, '/blog/turkiyede-rotary.html'),
(245, 'rotary', 3, 'Hangisi Türkiye’deki Rotary bölgelerinden biri DEĞİLDİR?', '["2420","2430","2440","2450"]'::jsonb, 3, '/blog/turkiyede-rotary.html'),
(246, 'rotary', 3, 'Türkiye’nin ilk Rotary kulübünün adı nedir?', '["İstanbul Rotary Kulübü","İzmir Rotary Kulübü","Ankara Rotary Kulübü","Anıttepe Rotary Kulübü"]'::jsonb, 2, '/blog/turkiyede-rotary.html'),
(247, 'rotary', 2, 'Rotary, 2023 depremlerinin ardından hangi ülkede yardım çalışmaları yürüttü?', '["Japonya","Türkiye","Şili","İtalya"]'::jsonb, 1, '/blog/turkiyede-rotary.html'),
(248, 'rotary', 1, 'Rotary’nin en bilinen küresel kampanyası hangi hastalığa karşıdır?', '["Çocuk felci","Grip","Sıtma","Kızamık"]'::jsonb, 0, '/blog/cocuk-felcine-son.html'),
(249, 'rotary', 1, 'Dünya Çocuk Felci Günü ne zamandır?', '["23 Şubat","13 Mart","1 Temmuz","24 Ekim"]'::jsonb, 3, '/blog/cocuk-felcine-son.html'),
(250, 'rotary', 2, 'Çocuk felci bugün kaç ülkede endemik olarak sürüyor?', '["1","5","2","10"]'::jsonb, 2, '/blog/cocuk-felcine-son.html'),
(251, 'rotary', 2, 'Hangisi çocuk felcinin hâlâ endemik olduğu ülkelerden biridir?', '["Hindistan","Pakistan","Türkiye","Brezilya"]'::jsonb, 1, '/blog/cocuk-felcine-son.html'),
(252, 'rotary', 2, 'Hangisi çocuk felcinin hâlâ endemik olduğu ülkelerden biridir?', '["Afganistan","Nijerya","Mısır","Endonezya"]'::jsonb, 0, '/blog/cocuk-felcine-son.html'),
(253, 'rotary', 2, 'Çocuk felci vakaları 1988’den bu yana yüzde kaç azaldı?', '["Yüzde 50","Yüzde 75","Yüzde 90","Yüzde 99,9"]'::jsonb, 3, '/blog/cocuk-felcine-son.html'),
(254, 'rotary', 3, '1988’de çocuk felci kaç ülkede endemikti?', '["12","50","125","200"]'::jsonb, 2, '/blog/cocuk-felcine-son.html'),
(255, 'rotary', 2, 'Çocuk felci en çok hangi yaş grubunu etkiler?', '["Gençleri","Beş yaş altındaki çocukları","Yetişkinleri","Yaşlıları"]'::jsonb, 1, '/blog/cocuk-felcine-son.html'),
(256, 'rotary', 2, 'Çocuk felci virüsü genellikle nasıl yayılır?', '["Kirli su yoluyla","Böcek ısırığıyla","Güneş ışığıyla","Yalnızca hayvanlardan"]'::jsonb, 0, '/blog/cocuk-felcine-son.html'),
(257, 'rotary', 3, 'Ağızdan alınan çocuk felci aşısının tek dozu ortalama ne kadardır?', '["1,50 dolar","15 dolar","150 dolar","0,15 dolar"]'::jsonb, 3, '/blog/cocuk-felcine-son.html'),
(258, 'rotary', 2, 'Rotary’ye göre bir çocuğu çocuk felcine karşı tam korumanın ortalama maliyeti nedir?', '["30 dolar","300 dolar","3 dolar","3.000 dolar"]'::jsonb, 2, '/blog/cocuk-felcine-son.html'),
(259, 'rotary', 3, 'Rotary, PolioPlus ile çocuk felcine karşı ne kadardan fazla katkı sağladı?', '["29 milyon dolar","2,9 milyar dolar","290 milyon dolar","29 milyar dolar"]'::jsonb, 1, '/blog/cocuk-felcine-son.html'),
(260, 'rotary', 3, '2024’te kaç doz ağızdan çocuk felci aşısı uygulandı?', '["1 milyar","1 milyon","10 milyon","100 milyar"]'::jsonb, 0, '/blog/cocuk-felcine-son.html'),
(261, 'rotary', 2, 'Rotary’nin çocuk felcine karşı ilk projesi hangi ülkede yapıldı?', '["Hindistan","Nijerya","Brezilya","Filipinler"]'::jsonb, 3, '/blog/cocuk-felcine-son.html'),
(262, 'rotary', 3, 'Çocuk felci mücadelesini yürüten küresel girişimin kısaltması nedir?', '["NATO","OPEC","GPEI","UEFA"]'::jsonb, 2, '/blog/cocuk-felcine-son.html'),
(263, 'rotary', 2, 'Rotary’nin çocuk felcine son verme programının adı nedir?', '["Vaccine Now","PolioPlus","Polio Free","Health Plus"]'::jsonb, 1, '/blog/cocuk-felcine-son.html'),
(264, 'rotaract', 1, 'Rotaract’a katılmak için alt yaş sınırı kaçtır?', '["18","16","17","21"]'::jsonb, 0, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(265, 'rotaract', 2, 'Rotaract’ta bugün zorunlu bir üst yaş sınırı var mı?', '["Evet, 25","Evet, 30","Evet, 35","Hayır, kulüpler isterse koyabilir"]'::jsonb, 3, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(266, 'rotaract', 3, 'Rotaract 1968’de kurulduğunda yaş aralığı neydi?', '["12–18","18–30","17–25","21–40"]'::jsonb, 2, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(267, 'rotaract', 1, '“Rotaract” adı hangi kelimelerin birleşimidir?', '["Rota + tract","Rotary + action","Rotary + actor","Rotation + contract"]'::jsonb, 1, '/blog/rotaract-nedir.html'),
(268, 'rotaract', 1, 'Rotaract kimler için kurulmuş bir Rotary kulübüdür?', '["18 yaş ve üzeri gençler","Lise öğrencileri","Emekliler","Yalnızca doktorlar"]'::jsonb, 0, '/blog/rotaract-nedir.html'),
(269, 'rotaract', 1, 'Rotaract’ın resmî olmayan mottosu hangisidir?', '["Kendinden önce hizmet","Birlikte güçlüyüz","Önce eğlence","Hizmet yoluyla dostluk"]'::jsonb, 3, '/blog/rotary-mottolari-ve-degerleri.html'),
(270, 'rotaract', 2, 'Rotaract kulüplerini kim yönetir?', '["Sponsor kulübün başkanı","Bölge guvernörü","Gençlerin kendisi","Üniversite rektörü"]'::jsonb, 2, '/blog/rotaract-nedir.html'),
(271, 'rotaract', 2, 'Rotaract kulüplerinin iki türü hangileridir?', '["Kadın ve erkek","Üniversite tabanlı ve topluluk tabanlı","Ulusal ve yerel","Ücretli ve ücretsiz"]'::jsonb, 1, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(272, 'rotaract', 3, 'Üniversite tabanlı Rotaract kulüpleri RI’ye kişi başı yıllık kaç dolar öder?', '["5","1","8","20"]'::jsonb, 0, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(273, 'rotaract', 3, 'Topluluk tabanlı Rotaract kulüpleri RI’ye kişi başı yıllık kaç dolar öder?', '["2","5","25","8"]'::jsonb, 3, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(274, 'rotaract', 2, '2020’den beri bir Rotaract kulübü sponsor olmadan kurulabilir mi?', '["Hayır, asla","Yalnızca ABD’de","Evet","Yalnızca üniversitelerde"]'::jsonb, 2, '/blog/rotary-ve-rotaract-farki.html'),
(275, 'rotaract', 3, '2020’den beri bir Rotaract kulübüne kimler sponsor olabilir?', '["Yalnızca belediyeler","Rotary ve Rotaract kulüpleri","Yalnızca şirketler","Yalnızca guvernörler"]'::jsonb, 1, '/blog/rotary-ve-rotaract-farki.html'),
(276, 'rotaract', 2, 'Bir kişi aynı anda hem Rotary hem Rotaract üyesi olabilir mi?', '["Evet","Hayır","Yalnızca 25 yaşına kadar","Yalnızca başkanlar"]'::jsonb, 0, '/blog/rotary-ve-rotaract-farki.html'),
(277, 'rotaract', 1, 'İlk Rotaract kulübü hangi ülkede kuruldu?', '["Kanada","İngiltere","Türkiye","ABD"]'::jsonb, 3, '/blog/rotaract-nedir.html'),
(278, 'rotaract', 2, 'İlk Rotaract kulübü hangi üniversitede kuruldu?', '["Harvard","Oxford","Kuzey Karolina Üniversitesi Charlotte","ODTÜ"]'::jsonb, 2, '/blog/rotaract-nedir.html'),
(279, 'rotaract', 2, 'Rotaract’ın doğum günü olarak kabul edilen tarih hangisidir?', '["23 Şubat","13 Mart","24 Ekim","1 Temmuz"]'::jsonb, 1, '/blog/dunya-rotaract-haftasi.html'),
(280, 'rotaract', 2, 'Rotaract fikri hangi programın başarısından doğdu?', '["Interact","RYLA","Gençlik Değişimi","PolioPlus"]'::jsonb, 0, '/blog/rotaract-nedir.html'),
(281, 'rotaract', 1, 'Interact kulüpleri hangi yaştaki gençler içindir?', '["8–12","18–30","16–25","12–18"]'::jsonb, 3, '/blog/interact-nedir.html'),
(282, 'rotaract', 2, 'Interact kulüpleri her yıl en az kaç proje düzenler?', '["1","4","2","10"]'::jsonb, 2, '/blog/interact-nedir.html'),
(283, 'rotaract', 2, '“Interact” adı hangi kelimelerin birleşimidir?', '["Internet + act","International + action","Interest + action","Internal + tact"]'::jsonb, 1, '/blog/interact-nedir.html'),
(284, 'rotaract', 3, 'İlk Interact kulübü hangi okulda kuruldu?', '["Melbourne Lisesi","Chicago Lisesi","Ankara Fen Lisesi","Eton Koleji"]'::jsonb, 0, '/blog/interact-nedir.html'),
(285, 'rotaract', 3, 'Dünyada yaklaşık kaç Interact kulübü vardır?', '["150 civarı","1.500 civarı","150.000 civarı","15.000 civarı"]'::jsonb, 3, '/blog/interact-nedir.html'),
(286, 'rotaract', 3, 'Interact kulüpleri yaklaşık kaç ülkede bulunur?', '["14","45","145","245"]'::jsonb, 2, '/blog/interact-nedir.html'),
(287, 'rotaract', 2, 'Rotary neden Interact kulüplerinin listesini yayımlamaz?', '["Kulüpler gizli olduğu için","Üyeler reşit olmadığı için","Liste çok uzun olduğu için","Kulüpler ücretli olduğu için"]'::jsonb, 1, '/blog/interact-nedir.html'),
(288, 'rotaract', 1, 'Rotary ailesinde yaşa göre doğru sıra hangisidir?', '["Interact → Rotaract → Rotary","Rotary → Interact → Rotaract","Rotaract → Rotary → Interact","Interact → Rotary → Rotaract"]'::jsonb, 0, '/blog/rotary-ve-rotaract-farki.html'),
(289, 'rotaract', 1, 'Dünya Rotaract Haftası hangi günü içeren haftada kutlanır?', '["24 Ekim","23 Şubat","1 Temmuz","13 Mart"]'::jsonb, 3, '/blog/dunya-rotaract-haftasi.html'),
(290, 'rotaract', 2, 'Rotaract kulüplerinin bütçesini kim yönetir?', '["Sponsor Rotary kulübü","Rotary International","Rotaract kulübünün kendisi","Bölge guvernörü"]'::jsonb, 2, '/blog/rotaract-nedir.html'),
(291, 'rotaract', 2, 'Rotaract 2018’de kaçıncı yılını kutladı?', '["25.","50.","75.","100."]'::jsonb, 1, '/blog/rotaract-nedir.html'),
(292, 'rotaract', 1, 'Rotaract üyelerine ne denir?', '["Rotaractör","Rotaryen","Interactör","Rotasyoner"]'::jsonb, 0, '/blog/rotaract-nedir.html'),
(293, 'rotaract', 2, 'Rotaract kulüplerinde dönem kaç ay sürer?', '["3 ay","6 ay","24 ay","12 ay"]'::jsonb, 3, '/blog/rotaract-nedir.html'),
(294, 'rotaract', 2, 'Hangisi Rotaract üyeliğinin faydalarından biri sayılır?', '["Vergi muafiyeti","Ücretsiz seyahat","Liderlik deneyimi","Askerlik muafiyeti"]'::jsonb, 2, '/blog/rotaract-in-faydalari.html'),
(295, 'rotaract', 2, 'Rotaract kulüpleri projelerini genellikle neye göre planlar?', '["Borsa endekslerine","Rotary’nin odak alanlarına","Spor takvimine","Seçim takvimine"]'::jsonb, 1, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(296, 'rotaract', 3, 'Rotaract ile ilgili 2019 kararını hangi kurul aldı?', '["Yasama Konseyi","Uluslararası Asamble","Bölge konferansı","Vakıf mütevellileri"]'::jsonb, 0, '/blog/rotary-ve-rotaract-farki.html'),
(297, 'rotaract', 3, 'RYLA etkinlikleri kimlere yöneliktir?', '["Yalnızca emeklilere","Yalnızca guvernörlere","Yalnızca çocuklara","Liselilerden genç profesyonellere"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(298, 'aa', 1, 'Ankara Anıttepe Rotaract Kulübü hangi yıl kuruldu?', '["1986","2006","1996","2016"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(299, 'aa', 2, 'Anıttepe Rotaract hangi ayda kuruldu?', '["Ocak","Kasım","Mayıs","Temmuz"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(300, 'aa', 1, 'Anıttepe Rotaract’ın sponsor kulübü hangisidir?', '["Ankara Anıttepe Rotary Kulübü","Ankara Rotary Kulübü","İstanbul Rotary Kulübü","Çankaya Rotary Kulübü"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(301, 'aa', 1, 'Anıttepe Rotaract hangi Rotary bölgesindedir?', '["2420","2440","2450","2430"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(302, 'aa', 1, 'Anıttepe Rotaract 2026’da kaçıncı yaşını kutladı?', '["10","20","30","50"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(303, 'aa', 2, 'Anıttepe Rotaract 19 Kasım 2026’da kaçıncı toplantısını yaptı?', '["111.","611.","311.","911."]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(304, 'aa', 1, 'Anıttepe Rotaract hangi tür bir Rotaract kulübüdür?', '["Topluluk tabanlı","Üniversite tabanlı","Lise kulübü","Çevrim içi kulüp"]'::jsonb, 0, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(305, 'aa', 2, 'Anıttepe Rotaract ne sıklıkla toplanır?', '["Her gün","Ayda bir","Yılda bir","İki haftada bir"]'::jsonb, 3, '/blog/rotaract-nedir-nasil-katilirim.html'),
(306, 'aa', 2, 'Anıttepe Rotaract toplantıları hangi gün yapılır?', '["Pazartesi","Cumartesi","Perşembe","Pazar"]'::jsonb, 2, '/blog/rotaract-nedir-nasil-katilirim.html'),
(307, 'aa', 3, 'Anıttepe Rotaract toplantıları saat kaçta başlar?', '["09.00","19.30","12.30","23.00"]'::jsonb, 1, '/blog/rotaract-nedir-nasil-katilirim.html'),
(308, 'aa', 2, 'Anıttepe Rotaract’a üye olmadan önce kaç toplantıya misafir olarak katılmak gerekir?', '["5","1","10","20"]'::jsonb, 0, '/blog/rotaract-nedir-nasil-katilirim.html'),
(309, 'aa', 1, 'Anıttepe Rotaract’a katılmanın ilk adımı nedir?', '["Sınava girmek","Mülakat ücreti ödemek","Referans mektubu almak","Bir toplantıya misafir olmak"]'::jsonb, 3, '/blog/rotaract-nedir-nasil-katilirim.html'),
(310, 'aa', 2, 'Anıttepe Rotaract’ta üyelik hangi törenle tamamlanır?', '["Mezuniyet töreni","Kurdele kesimi","Rozet töreni","Yemin töreni"]'::jsonb, 2, '/blog/rotaract-nedir-nasil-katilirim.html'),
(311, 'aa', 3, 'Anıttepe Rotaract’ın samimi sohbet buluşmalarının adı nedir?', '["Çay Saati","Ocakbaşı","Kahve Molası","Akşam Sefası"]'::jsonb, 1, '/blog/rotaract-nedir-nasil-katilirim.html'),
(312, 'aa', 2, 'Anıttepe Rotaract’ın 2026–27 dönem teması nedir?', '["Kalıcı Etki Yarat","Birlikte Büyü","Geleceği Kur","Hizmetle Parla"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(313, 'aa', 2, 'Anıttepe Rotaract’ın 2026–27 dönem başkanı kimdir?', '["Can Kılıçaslan","Selva Tuluy","Begüm Gözüpek","Simay Oğuzkurt"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(314, 'aa', 2, 'Anıttepe Rotaract’ın 2025–26 dönem başkanı kimdir?', '["Simay Oğuzkurt","Metehan Can Çırak","Can Kılıçaslan","Oğulcan Görgülü"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(315, 'aa', 3, '2026–27 döneminde Anıttepe Rotaract’ın asbaşkanı kimdir?', '["Umut Ekin Akkuş","Selva Tuluy","Oğulcan Görgülü","Can Kılıçaslan"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(316, 'aa', 3, '2026–27 döneminde Anıttepe Rotaract’ın sekreteri kimdir?', '["Oğulcan Görgülü","Selva Tuluy","Umut Ekin Akkuş","Simay Oğuzkurt"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(317, 'aa', 3, '2026–27 döneminde Anıttepe Rotaract’ın saymanı kimdir?', '["Oğulcan Görgülü","Selva Tuluy","Metehan Can Çırak","Umut Ekin Akkuş"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(318, 'aa', 3, '2025–26 döneminde Anıttepe Rotaract’ın sekreteri kimdi?', '["Simay Oğuzkurt","Metehan Can Çırak","Selva Tuluy","Begüm Gözüpek"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(319, 'aa', 3, '2025–26 döneminde Anıttepe Rotaract’ın saymanı kimdi?', '["Selva Tuluy","Simay Oğuzkurt","Can Kılıçaslan","Oğulcan Görgülü"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(320, 'aa', 3, '2025–26 döneminde Anıttepe Rotaract’ın asbaşkanı kimdi?', '["Metehan Can Çırak","Selva Tuluy","Umut Ekin Akkuş","Begüm Gözüpek"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(321, 'aa', 1, 'Anıttepe Rotaract’ın her dönemi açan geleneksel partisinin adı nedir?', '["Yaz Sonu Partisi","Kış Balosu","Mezuniyet Gecesi","Döneme Merhaba Partisi"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(322, 'aa', 2, 'Döneme Merhaba Partisi hangi ayda yapılır?', '["Ocak","Nisan","Eylül","Haziran"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(323, 'aa', 2, 'Döneme Merhaba Partisi 2026’da kaçıncı yılını kutladı?', '["5.","20.","10.","30."]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(324, 'aa', 2, '2026 Döneme Merhaba Partisi’nin teması neydi?', '["Vogue","Matrix","Sunset Soirée","G.O.R.A."]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(325, 'aa', 3, 'Hangisi bir Döneme Merhaba Partisi teması olmuştur?', '["Uzay Yolu","Buz Devri","Vahşi Batı","Matrix"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(326, 'aa', 3, 'Hangisi bir Döneme Merhaba Partisi teması olmuştur?', '["Vahşi Batı","Titanik","G.O.R.A.","Uzay Yolu"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(327, 'aa', 3, 'Hangisi bir Döneme Merhaba Partisi teması olmuştur?', '["Buz Devri","Sunset Soirée","Kayıp Şehir","Uzay Yolu"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(328, 'aa', 1, 'Yer Gök Kırmızı Beyaz projesi hangi bayram haftasında yapılır?', '["Cumhuriyet Bayramı","Ramazan Bayramı","19 Mayıs","30 Ağustos"]'::jsonb, 0, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(329, 'aa', 2, 'Yer Gök Kırmızı Beyaz’da 2026’da kaç Türk bayrağı taşındı?', '["29","100","1923","103"]'::jsonb, 3, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(330, 'aa', 3, 'Yer Gök Kırmızı Beyaz’da öğrencilerle hangi müze ziyaret edilir?', '["Anadolu Medeniyetleri Müzesi","Etnografya Müzesi","Cumhuriyet Müzesi","Resim ve Heykel Müzesi"]'::jsonb, 2, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(331, 'aa', 1, 'Balon Perileri projesi hangi bayram haftasında yapılır?', '["29 Ekim","23 Nisan","19 Mayıs","1 Mayıs"]'::jsonb, 1, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(332, 'aa', 2, 'Balon Perileri projesinde çocuklar için ne yapılır?', '["Dilek listelerindeki hediyeler okullarına götürülür","Balon yarışması düzenlenir","Kitap yazılır","Spor turnuvası yapılır"]'::jsonb, 0, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(333, 'aa', 1, 'Yeşili Fark Et! hangi konuda farkındalık yaratır?', '["Çevre kirliliği","Diyabet","Göz sağlığı","Serebral palsi"]'::jsonb, 3, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(334, 'aa', 1, 'Yeşili Fark Et! hangi gün yapılır?', '["24 Ekim","23 Nisan","6 Ekim","13 Mart"]'::jsonb, 2, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(335, 'aa', 2, 'Yeşili Fark Et!’te katılımcılar ne yapar?', '["Ağaç diker","Yeşil giyinir ve fotoğraf paylaşır","Yeşil yemek pişirir","Bisiklet sürer"]'::jsonb, 1, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(336, 'aa', 2, 'Bordo etkinliği hangi ayda yapılır?', '["Şubat","Ağustos","Ekim","Aralık"]'::jsonb, 0, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(337, 'aa', 2, 'Bordo etkinliğinde kimler bir araya gelir?', '["Yalnızca Interactörler","Yalnızca öğretmenler","Yalnızca sporcular","Rotaractörler ve Rotaryenler"]'::jsonb, 3, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(338, 'aa', 3, 'Bordo gecesinde hangi etkinlikler yapılır?', '["Karaoke ve dans yarışması","Satranç turnuvası","Paint&Drink ve ödüllü trivia","Yemek yarışması"]'::jsonb, 2, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(339, 'aa', 2, 'Bordo etkinliğinin geliri nereye aktarılır?', '["Bir spor kulübüne","Kulübün hizmet projelerine","Üyelerin tatiline","Bir şirkete"]'::jsonb, 1, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(340, 'aa', 1, 'Anıttepe Rotaract her yıl 24 Ekim’de hangi günü destekler?', '["Dünya Çocuk Felci Günü","Dünya Kitap Günü","Dünya Su Günü","Öğretmenler Günü"]'::jsonb, 0, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(341, 'aa', 2, 'Anıttepe Rotaract’ta yönetim kurulu her yıl hangi tarihte değişir?', '["1 Ocak","1 Eylül","19 Mayıs","1 Temmuz"]'::jsonb, 3, '/blog/rotary-nasil-calisir.html'),
(342, 'aa', 2, 'Anıttepe Rotaract’ın kuruluş yıl dönümü hangi ayda kutlanır?', '["Şubat","Haziran","Kasım","Eylül"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(343, 'aa', 2, 'Kulüp başkanının dönemi anlattığı yayının adı nedir?', '["Kulüp Gazetesi","Başkan Mektubu","Rotary Postası","Ayın Haberi"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(344, 'aa', 1, 'Anıttepe Rotaract’ın Instagram hesabı hangisidir?', '["@anitteperotaract","@ankararotaract","@rotaractanittepe","@anittepe1996"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(345, 'aa', 1, 'Anıttepe Rotaract hangi şehirdedir?', '["İstanbul","İzmir","Eskişehir","Ankara"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(346, 'aa', 2, 'Hangisi Anıttepe Rotaract’ın geleneksel projelerinden biridir?', '["Kar Kardeşliği","Deniz Feneri","Balon Perileri","Mavi Kapak"]'::jsonb, 2, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(347, 'aa', 2, 'Hangisi Anıttepe Rotaract’ın geleneksel projelerinden biridir?', '["Mavi Bisiklet","Yer Gök Kırmızı Beyaz","Yeşil Yol","Turuncu Gece"]'::jsonb, 1, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(348, 'aa', 2, 'Hangisi Anıttepe Rotaract’ın geleneksel projelerinden biridir?', '["Bordo","Lacivert","Mor Gece","Gümüş Balo"]'::jsonb, 0, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(349, 'aa', 3, 'Anıttepe Rotaract kaç yılında 20. Döneme Merhaba Partisi’ni düzenledi?', '["2016","2020","2030","2026"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(350, 'aa', 2, 'Anıttepe Rotaract üyeleri ağırlıklı olarak hangi yaş aralığındadır?', '["12–18","40–60","18–30","60 ve üzeri"]'::jsonb, 2, '/blog/rotaract-nedir-nasil-katilirim.html'),
(351, 'aa', 3, 'Anıttepe Rotaract’ın kulüp e-posta adresi hangi yıl ile biter?', '["2006","1996","2016","2026"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(352, 'aa', 2, 'Anıttepe Rotaract’ın misafir başvuru formu nerededir?', '["Kulübün internet sitesinde","Bir gazete ilanında","Belediye binasında","Bir radyo programında"]'::jsonb, 0, '/blog/rotaract-nedir-nasil-katilirim.html')
on conflict (id) do update set cat = excluded.cat, level = excluded.level, q = excluded.q, options = excluded.options, answer = excluded.answer,
  q_en = null, options_en = null, link = excluded.link, active = true;
delete from public.quiz_questions where id > 352;
-- <<< QUIZ v59

-- ============================================================
-- v60: Panelden kayıtta doğum tarihi profile yazılır
-- ============================================================
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_birth date;
begin
  if new.raw_user_meta_data->>'kind' = 'guest' and (new.raw_user_meta_data->>'guest_id') is not null then
    update public.guests set user_id = new.id where id = (new.raw_user_meta_data->>'guest_id')::uuid and user_id is null;
    return new;
  end if;
  if coalesce(new.raw_user_meta_data->>'birth_date', '') ~ '^\d{4}-\d{2}-\d{2}$' then
    begin v_birth := (new.raw_user_meta_data->>'birth_date')::date; exception when others then v_birth := null; end;
  end if;
  insert into public.profiles (id, full_name, phone, email, birth_date, status, roles, past_president)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    nullif(trim(new.raw_user_meta_data->>'phone'), ''),
    new.email,
    v_birth,
    'pending', '{}', false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
