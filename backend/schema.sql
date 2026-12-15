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
(1, 'rotary', 1, '“Rotaryen” ne anlama gelir?', '["Rotary’nin kurallarını değiştiren, üç yılda bir toplanan konsey","Bir sonraki dönemin başkanı","Rotary Vakfı (The Rotary Foundation)","Rotary kulübü üyesi"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(2, 'rotary', 2, '“Rotary kulübü üyesi” için hangi terim kullanılır?', '["RYLA","Asbaşkan","Rotaryen","Konvansiyon"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(3, 'rotaract', 1, '“Rotaractör” ne anlama gelir?', '["Rotary’nin gençlik liderliği programı","Rotaract kulübü üyesi","Belirli bir alanda çalışan üye grubu","Rotary bölgesini bir yıl yöneten lider"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(4, 'rotaract', 2, '“Rotaract kulübü üyesi” için hangi terim kullanılır?', '["Rotaractör","Komite","Uluslararası Asamble","Dönem"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(5, 'rotaract', 1, '“Interactör” ne anlama gelir?', '["Rotaract ya da Interact kulübüne rehberlik eden Rotary kulübü","Kulübün aidat ve bütçesini yöneten yönetici","Kulübün yazışmalarını ve yoklamasını tutan yönetici","Interact kulübü üyesi"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(6, 'rotaract', 2, '“Interact kulübü üyesi” için hangi terim kullanılır?', '["RYLA","PHF","Interactör","Dönem"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(7, 'rotary', 2, '“GDB” ne anlama gelir?', '["Vakfa 1.000 dolar katkı için verilen Paul Harris Fellow unvanı","Geçmiş dönem başkanı","1 Temmuz’da başlayıp 30 Haziran’da biten Rotary yılı","Rotary bölgesini bir yıl yöneten lider"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(8, 'rotary', 3, '“Geçmiş dönem başkanı” için hangi terim kullanılır?', '["GDB","TRF","Flama","Global hibe"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(9, 'rotary', 2, '“Asbaşkan” ne anlama gelir?', '["Kulübün yönetim kurulu","Rotaract kulübü üyesi","Rotary Vakfı’nın büyük uluslararası projelere verdiği destek","Bir sonraki dönemin başkanı"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(10, 'rotary', 3, '“Bir sonraki dönemin başkanı” için hangi terim kullanılır?', '["Interactör","YK","Asbaşkan","Dönem"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(11, 'rotary', 1, '“Guvernör” ne anlama gelir?', '["Kulübün yönetim kurulu","Rotary bölgesini bir yıl yöneten lider","Belirli bir alanda çalışan üye grubu","Yeni üyenin kulüp rozetini taktığı tören"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(12, 'rotary', 2, '“Rotary bölgesini bir yıl yöneten lider” için hangi terim kullanılır?', '["Guvernör","Rotaractör","Yasama Konseyi","Sayman"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(13, 'rotary', 1, '“Mutat toplantı” ne anlama gelir?', '["1 Temmuz’da başlayıp 30 Haziran’da biten Rotary yılı","Rotary kulübü üyesi","Rotaract ya da Interact kulübüne rehberlik eden Rotary kulübü","Kulübün düzenli, olağan toplantısı"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(14, 'rotary', 2, '“Kulübün düzenli, olağan toplantısı” için hangi terim kullanılır?', '["Sekreter","Charter","Mutat toplantı","Uluslararası Asamble"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(15, 'rotary', 2, '“Charter” ne anlama gelir?', '["Rotaract ya da Interact kulübüne rehberlik eden Rotary kulübü","Kulübün Rotary International’dan aldığı kuruluş belgesi","Rotary Vakfı’nın büyük uluslararası projelere verdiği destek","Geçmiş dönem başkanı"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(16, 'rotary', 3, '“Kulübün Rotary International’dan aldığı kuruluş belgesi” için hangi terim kullanılır?', '["Charter","Guvernör","Bölge hibesi","Sponsor kulüp"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(17, 'rotaract', 1, '“Sponsor kulüp” ne anlama gelir?', '["Kulübün Rotary International’dan aldığı kuruluş belgesi","Belirli bir alanda çalışan üye grubu","Kulübün yönetim kurulu","Rotaract ya da Interact kulübüne rehberlik eden Rotary kulübü"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(18, 'rotaract', 2, '“Rotaract ya da Interact kulübüne rehberlik eden Rotary kulübü” için hangi terim kullanılır?', '["Flama","Guvernör","Sponsor kulüp","Charter"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(19, 'rotary', 1, '“Flama” ne anlama gelir?', '["Rotary Vakfı’nın büyük uluslararası projelere verdiği destek","Kulübün adını ve logosunu taşıyan bayrak","Rotary kulübü üyesi","Kulübün Rotary International’dan aldığı kuruluş belgesi"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(20, 'rotary', 2, '“Kulübün adını ve logosunu taşıyan bayrak” için hangi terim kullanılır?', '["Flama","Konvansiyon","Guvernör","Rotaryen"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(21, 'rotary', 2, '“YK” ne anlama gelir?', '["Bölgedeki kulüplerin yıllık buluşması","Rotary’nin gençlik liderliği programı","Vakfa 250.000 dolar ve üzeri bağış yapanların onurlandırıldığı topluluk","Kulübün yönetim kurulu"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(22, 'rotary', 3, '“Kulübün yönetim kurulu” için hangi terim kullanılır?', '["End Polio Now","Sayman","YK","Konvansiyon"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(23, 'rotary', 2, '“Konvansiyon” ne anlama gelir?', '["Rotary bölgesini bir yıl yöneten lider","Rotary’nin yıllık uluslararası kongresi","Kulübün aidat ve bütçesini yöneten yönetici","Kulübün yazışmalarını ve yoklamasını tutan yönetici"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(24, 'rotary', 3, '“Rotary’nin yıllık uluslararası kongresi” için hangi terim kullanılır?', '["Konvansiyon","Uluslararası Asamble","Mutat toplantı","Rotaractör"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(25, 'rotary', 3, '“Uluslararası Asamble” ne anlama gelir?', '["Kulübün yönetim kurulu","Interact kulübü üyesi","Rotary’nin kurallarını değiştiren, üç yılda bir toplanan konsey","Yeni guvernörlerin yıllık eğitim toplantısı"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(26, 'rotary', 3, '“Yeni guvernörlerin yıllık eğitim toplantısı” için hangi terim kullanılır?', '["Bölge konferansı","Flama","Uluslararası Asamble","Mutat toplantı"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(27, 'rotary', 3, '“Yasama Konseyi” ne anlama gelir?', '["Rotary Vakfı’nın küçük ölçekli kulüp projelerine verdiği destek","Rotary’nin kurallarını değiştiren, üç yılda bir toplanan konsey","Rotaract kulübü üyesi","Rotary bölgesini bir yıl yöneten lider"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(28, 'rotary', 3, '“Rotary’nin kurallarını değiştiren, üç yılda bir toplanan konsey” için hangi terim kullanılır?', '["Yasama Konseyi","Charter","Rotaryen","Sekreter"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(29, 'rotary', 2, '“TRF” ne anlama gelir?', '["Yeni guvernörlerin yıllık eğitim toplantısı","Kulübün yazışmalarını ve yoklamasını tutan yönetici","Rotary’nin gençlik liderliği programı","Rotary Vakfı (The Rotary Foundation)"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(30, 'rotary', 3, '“Rotary Vakfı (The Rotary Foundation)” için hangi terim kullanılır?', '["End Polio Now","Flama","TRF","RYLA"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(31, 'rotary', 2, '“PHF” ne anlama gelir?', '["Rotaract kulübü üyesi","Vakfa 1.000 dolar katkı için verilen Paul Harris Fellow unvanı","Kulübün aidat ve bütçesini yöneten yönetici","Rotary kulübü üyesi"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(32, 'rotary', 3, '“Vakfa 1.000 dolar katkı için verilen Paul Harris Fellow unvanı” için hangi terim kullanılır?', '["PHF","Yasama Konseyi","Interactör","Mutat toplantı"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(33, 'rotary', 2, '“RYLA” ne anlama gelir?', '["Geçmiş dönem başkanı","Rotary’nin çocuk felcine son verme kampanyası","Kulübün aidat ve bütçesini yöneten yönetici","Rotary’nin gençlik liderliği programı"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(34, 'rotary', 3, '“Rotary’nin gençlik liderliği programı” için hangi terim kullanılır?', '["Konvansiyon","Flama","RYLA","Mutat toplantı"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(35, 'rotary', 2, '“Global hibe” ne anlama gelir?', '["Rotary’nin gençlik liderliği programı","Rotary Vakfı’nın büyük uluslararası projelere verdiği destek","1 Temmuz’da başlayıp 30 Haziran’da biten Rotary yılı","Vakfa 1.000 dolar katkı için verilen Paul Harris Fellow unvanı"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(36, 'rotary', 3, '“Rotary Vakfı’nın büyük uluslararası projelere verdiği destek” için hangi terim kullanılır?', '["Global hibe","Yasama Konseyi","Gençlik Değişimi","Rotaractör"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(37, 'rotary', 2, '“Bölge hibesi” ne anlama gelir?', '["Rotaract kulübü üyesi","Rotary’nin liselilere yönelik öğrenci değişim programı","Kulübün düzenli, olağan toplantısı","Rotary Vakfı’nın küçük ölçekli kulüp projelerine verdiği destek"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(38, 'rotary', 3, '“Rotary Vakfı’nın küçük ölçekli kulüp projelerine verdiği destek” için hangi terim kullanılır?', '["Bölge konferansı","Charter","Bölge hibesi","End Polio Now"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(39, 'rotary', 1, '“End Polio Now” ne anlama gelir?', '["Geçmiş dönem başkanı","Rotary’nin çocuk felcine son verme kampanyası","Kulübün adını ve logosunu taşıyan bayrak","Rotary’nin liselilere yönelik öğrenci değişim programı"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(40, 'rotary', 2, '“Rotary’nin çocuk felcine son verme kampanyası” için hangi terim kullanılır?', '["End Polio Now","Dönem","Konvansiyon","Bölge hibesi"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(41, 'rotary', 2, '“Bölge konferansı” ne anlama gelir?', '["Rotaract ya da Interact kulübüne rehberlik eden Rotary kulübü","Kulübün adını ve logosunu taşıyan bayrak","Geçmiş dönem başkanı","Bölgedeki kulüplerin yıllık buluşması"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(42, 'rotary', 3, '“Bölgedeki kulüplerin yıllık buluşması” için hangi terim kullanılır?', '["Uluslararası Asamble","Sekreter","Bölge konferansı","Dönem"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(43, 'rotary', 1, '“Dönem” ne anlama gelir?', '["Kulübün düzenli, olağan toplantısı","1 Temmuz’da başlayıp 30 Haziran’da biten Rotary yılı","Rotary Vakfı’nın büyük uluslararası projelere verdiği destek","Rotary bölgesini bir yıl yöneten lider"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(44, 'rotary', 2, '“1 Temmuz’da başlayıp 30 Haziran’da biten Rotary yılı” için hangi terim kullanılır?', '["Dönem","Interactör","YK","TRF"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(45, 'rotary', 2, '“Rozet töreni” ne anlama gelir?', '["Rotary bölgesini bir yıl yöneten lider","Rotaract kulübü üyesi","Kulübün adını ve logosunu taşıyan bayrak","Yeni üyenin kulüp rozetini taktığı tören"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(46, 'rotary', 3, '“Yeni üyenin kulüp rozetini taktığı tören” için hangi terim kullanılır?', '["Bölge hibesi","Gençlik Değişimi","Rozet töreni","End Polio Now"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(47, 'rotary', 3, '“Gençlik Değişimi” ne anlama gelir?', '["1 Temmuz’da başlayıp 30 Haziran’da biten Rotary yılı","Rotary’nin liselilere yönelik öğrenci değişim programı","Kulübün yazışmalarını ve yoklamasını tutan yönetici","Rotaract ya da Interact kulübüne rehberlik eden Rotary kulübü"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(48, 'rotary', 3, '“Rotary’nin liselilere yönelik öğrenci değişim programı” için hangi terim kullanılır?', '["Gençlik Değişimi","Bölge hibesi","Interactör","Sponsor kulüp"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(49, 'rotary', 2, '“Sekreter” ne anlama gelir?', '["Rotary Vakfı’nın büyük uluslararası projelere verdiği destek","Vakfa 250.000 dolar ve üzeri bağış yapanların onurlandırıldığı topluluk","Rotaract ya da Interact kulübüne rehberlik eden Rotary kulübü","Kulübün yazışmalarını ve yoklamasını tutan yönetici"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(50, 'rotary', 3, '“Kulübün yazışmalarını ve yoklamasını tutan yönetici” için hangi terim kullanılır?', '["TRF","Asbaşkan","Sekreter","Global hibe"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(51, 'rotary', 1, '“Sayman” ne anlama gelir?', '["Yeni guvernörlerin yıllık eğitim toplantısı","Kulübün aidat ve bütçesini yöneten yönetici","Belirli bir alanda çalışan üye grubu","Rotary kulübü üyesi"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(52, 'rotary', 2, '“Kulübün aidat ve bütçesini yöneten yönetici” için hangi terim kullanılır?', '["Sayman","Asbaşkan","Konvansiyon","PHF"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(53, 'rotary', 2, '“Komite” ne anlama gelir?', '["Rotary’nin yıllık uluslararası kongresi","Rotary bölgesini bir yıl yöneten lider","Rotary’nin çocuk felcine son verme kampanyası","Belirli bir alanda çalışan üye grubu"]'::jsonb, 3, '/blog/rotary-sozlugu.html'),
(54, 'rotary', 3, '“Belirli bir alanda çalışan üye grubu” için hangi terim kullanılır?', '["Global hibe","Bölge konferansı","Komite","Konvansiyon"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(55, 'rotary', 3, '“Arch Klumph Society” ne anlama gelir?', '["Kulübün aidat ve bütçesini yöneten yönetici","Vakfa 250.000 dolar ve üzeri bağış yapanların onurlandırıldığı topluluk","Rotaract ya da Interact kulübüne rehberlik eden Rotary kulübü","Belirli bir alanda çalışan üye grubu"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(56, 'rotary', 3, '“Vakfa 250.000 dolar ve üzeri bağış yapanların onurlandırıldığı topluluk” için hangi terim kullanılır?', '["Arch Klumph Society","Rotaractör","Gençlik Değişimi","Uluslararası Asamble"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(57, 'rotary', 1, 'Rotary’nin yedi odak alanından biri hangisidir?', '["Profesyonel spor","Gayrimenkul yatırımı","Moda tasarımı","Barış ve çatışmaların önlenmesi"]'::jsonb, 3, '/blog/rotary-nin-calisma-alanlari.html'),
(58, 'rotary', 2, 'Hangisi Rotary’nin odak alanlarından biri DEĞİLDİR?', '["Anne ve çocuk sağlığı","Su, sanitasyon ve hijyen","Uzay araştırmaları","Barış ve çatışmaların önlenmesi"]'::jsonb, 2, '/blog/rotary-nin-calisma-alanlari.html'),
(59, 'rotary', 1, 'Hangisi Rotary’nin odak alanlarından biridir?', '["Siyasi kampanyalar","Hastalıkların önlenmesi ve tedavisi","Profesyonel spor","Bilgisayar oyunları"]'::jsonb, 1, '/blog/rotary-nin-calisma-alanlari.html'),
(60, 'rotary', 2, 'Hangisi Rotary’nin odak alanlarından biri DEĞİLDİR?', '["Profesyonel spor","Hastalıkların önlenmesi ve tedavisi","Su, sanitasyon ve hijyen","Anne ve çocuk sağlığı"]'::jsonb, 0, '/blog/rotary-nin-calisma-alanlari.html'),
(61, 'rotary', 1, 'Rotary’nin yedi odak alanından biri hangisidir?', '["Gayrimenkul yatırımı","Siyasi kampanyalar","Otomotiv sanayi","Su, sanitasyon ve hijyen"]'::jsonb, 3, '/blog/rotary-nin-calisma-alanlari.html'),
(62, 'rotary', 2, 'Hangisi Rotary’nin odak alanlarından biri DEĞİLDİR?', '["Temel eğitim ve okuryazarlık","Su, sanitasyon ve hijyen","Moda tasarımı","Anne ve çocuk sağlığı"]'::jsonb, 2, '/blog/rotary-nin-calisma-alanlari.html'),
(63, 'rotary', 1, 'Hangisi Rotary’nin odak alanlarından biridir?', '["Uzay araştırmaları","Anne ve çocuk sağlığı","Moda tasarımı","Siyasi kampanyalar"]'::jsonb, 1, '/blog/rotary-nin-calisma-alanlari.html'),
(64, 'rotary', 2, 'Hangisi Rotary’nin odak alanlarından biri DEĞİLDİR?', '["Otomotiv sanayi","Su, sanitasyon ve hijyen","Hastalıkların önlenmesi ve tedavisi","Çevrenin korunması"]'::jsonb, 0, '/blog/rotary-nin-calisma-alanlari.html'),
(65, 'rotary', 1, 'Rotary’nin yedi odak alanından biri hangisidir?', '["Moda tasarımı","Gayrimenkul yatırımı","Siyasi kampanyalar","Temel eğitim ve okuryazarlık"]'::jsonb, 3, '/blog/rotary-nin-calisma-alanlari.html'),
(66, 'rotary', 2, 'Hangisi Rotary’nin odak alanlarından biri DEĞİLDİR?', '["Barış ve çatışmaların önlenmesi","Çevrenin korunması","Bilgisayar oyunları","Temel eğitim ve okuryazarlık"]'::jsonb, 2, '/blog/rotary-nin-calisma-alanlari.html'),
(67, 'rotary', 1, 'Hangisi Rotary’nin odak alanlarından biridir?', '["Moda tasarımı","Toplumsal ekonomik kalkınma","Bilgisayar oyunları","Gayrimenkul yatırımı"]'::jsonb, 1, '/blog/rotary-nin-calisma-alanlari.html'),
(68, 'rotary', 2, 'Hangisi Rotary’nin odak alanlarından biri DEĞİLDİR?', '["Gayrimenkul yatırımı","Toplumsal ekonomik kalkınma","Temel eğitim ve okuryazarlık","Barış ve çatışmaların önlenmesi"]'::jsonb, 0, '/blog/rotary-nin-calisma-alanlari.html'),
(69, 'rotary', 1, 'Rotary’nin yedi odak alanından biri hangisidir?', '["Otomotiv sanayi","Profesyonel spor","Siyasi kampanyalar","Çevrenin korunması"]'::jsonb, 3, '/blog/rotary-nin-calisma-alanlari.html'),
(70, 'rotary', 2, 'Hangisi Rotary’nin odak alanlarından biri DEĞİLDİR?', '["Su, sanitasyon ve hijyen","Anne ve çocuk sağlığı","Siyasi kampanyalar","Çevrenin korunması"]'::jsonb, 2, '/blog/rotary-nin-calisma-alanlari.html'),
(71, 'rotary', 1, 'Hangisi Rotary’nin beş temel değerinden biridir?', '["Şöhret","Dostluk","Gösteriş","Güç"]'::jsonb, 1, '/blog/rotary-mottolari-ve-degerleri.html'),
(72, 'rotary', 2, 'Hangisi Rotary’nin temel değerlerinden biri DEĞİLDİR?', '["Rekabet","Hizmet","Dostluk","Liderlik"]'::jsonb, 0, '/blog/rotary-mottolari-ve-degerleri.html'),
(73, 'rotary', 1, 'Hangisi Rotary’nin beş temel değerinden biridir?', '["Gösteriş","Güç","Şöhret","Dürüstlük"]'::jsonb, 3, '/blog/rotary-mottolari-ve-degerleri.html'),
(74, 'rotary', 2, 'Hangisi Rotary’nin temel değerlerinden biri DEĞİLDİR?', '["Liderlik","Çeşitlilik","Gösteriş","Hizmet"]'::jsonb, 2, '/blog/rotary-mottolari-ve-degerleri.html'),
(75, 'rotary', 1, 'Hangisi Rotary’nin beş temel değerinden biridir?', '["Şöhret","Çeşitlilik","Gösteriş","Kazanç"]'::jsonb, 1, '/blog/rotary-mottolari-ve-degerleri.html'),
(76, 'rotary', 2, 'Hangisi Rotary’nin temel değerlerinden biri DEĞİLDİR?', '["Kazanç","Dürüstlük","Liderlik","Hizmet"]'::jsonb, 0, '/blog/rotary-mottolari-ve-degerleri.html'),
(77, 'rotary', 1, 'Hangisi Rotary’nin beş temel değerinden biridir?', '["Gösteriş","Kazanç","Güç","Hizmet"]'::jsonb, 3, '/blog/rotary-mottolari-ve-degerleri.html'),
(78, 'rotary', 2, 'Hangisi Rotary’nin temel değerlerinden biri DEĞİLDİR?', '["Dostluk","Dürüstlük","Şöhret","Liderlik"]'::jsonb, 2, '/blog/rotary-mottolari-ve-degerleri.html'),
(79, 'rotary', 1, 'Hangisi Rotary’nin beş temel değerinden biridir?', '["Kazanç","Liderlik","Güç","Rekabet"]'::jsonb, 1, '/blog/rotary-mottolari-ve-degerleri.html'),
(80, 'rotary', 2, 'Hangisi Rotary’nin temel değerlerinden biri DEĞİLDİR?', '["Güç","Dürüstlük","Hizmet","Çeşitlilik"]'::jsonb, 0, '/blog/rotary-mottolari-ve-degerleri.html'),
(81, 'rotary', 2, 'Hangisi Rotary’nin beş hizmet yolundan biridir?', '["Ticari hizmet","Askerî hizmet","Satış hizmeti","Kulüp hizmeti"]'::jsonb, 3, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(82, 'rotary', 3, 'Hangisi Rotary’nin hizmet yollarından biri DEĞİLDİR?', '["Kulüp hizmeti","Uluslararası hizmet","Ticari hizmet","Gençlik hizmeti"]'::jsonb, 2, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(83, 'rotary', 2, 'Hangisi Rotary’nin beş hizmet yolundan biridir?', '["Kamu ihalesi","Meslek hizmeti","Satış hizmeti","Ticari hizmet"]'::jsonb, 1, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(84, 'rotary', 3, 'Hangisi Rotary’nin hizmet yollarından biri DEĞİLDİR?', '["Askerî hizmet","Gençlik hizmeti","Uluslararası hizmet","Toplum hizmeti"]'::jsonb, 0, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(85, 'rotary', 2, 'Hangisi Rotary’nin beş hizmet yolundan biridir?', '["Ticari hizmet","Satış hizmeti","Kamu ihalesi","Toplum hizmeti"]'::jsonb, 3, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(86, 'rotary', 3, 'Hangisi Rotary’nin hizmet yollarından biri DEĞİLDİR?', '["Meslek hizmeti","Toplum hizmeti","Kamu ihalesi","Kulüp hizmeti"]'::jsonb, 2, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(87, 'rotary', 2, 'Hangisi Rotary’nin beş hizmet yolundan biridir?', '["Ticari hizmet","Uluslararası hizmet","Reklam hizmeti","Kamu ihalesi"]'::jsonb, 1, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(88, 'rotary', 3, 'Hangisi Rotary’nin hizmet yollarından biri DEĞİLDİR?', '["Satış hizmeti","Uluslararası hizmet","Toplum hizmeti","Kulüp hizmeti"]'::jsonb, 0, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(89, 'rotary', 2, 'Hangisi Rotary’nin beş hizmet yolundan biridir?', '["Askerî hizmet","Satış hizmeti","Ticari hizmet","Gençlik hizmeti"]'::jsonb, 3, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(90, 'rotary', 3, 'Hangisi Rotary’nin hizmet yollarından biri DEĞİLDİR?', '["Meslek hizmeti","Toplum hizmeti","Reklam hizmeti","Uluslararası hizmet"]'::jsonb, 2, '/blog/rotary-nin-amaci-ve-hizmet-yollari.html'),
(91, 'rotary', 3, 'Dört Yönlü Özdenetim’in birinci sorusu hangisidir?', '["İlgili herkes için adil mi?","Doğru mu?","İyi niyet ve daha iyi dostluklar oluşturacak mı?","İlgili herkesin yararına mı?"]'::jsonb, 1, '/blog/dort-yonlu-ozdenetim.html'),
(92, 'rotary', 1, 'Hangisi Dört Yönlü Özdenetim’in sorularından biridir?', '["Doğru mu?","Popüler mi?","Hızlı mı?","Kârlı mı?"]'::jsonb, 0, '/blog/dort-yonlu-ozdenetim.html'),
(93, 'rotary', 3, 'Dört Yönlü Özdenetim’in ikinci sorusu hangisidir?', '["Doğru mu?","İyi niyet ve daha iyi dostluklar oluşturacak mı?","İlgili herkesin yararına mı?","İlgili herkes için adil mi?"]'::jsonb, 3, '/blog/dort-yonlu-ozdenetim.html'),
(94, 'rotary', 1, 'Hangisi Dört Yönlü Özdenetim’in sorularından biridir?', '["Herkes beğenecek mi?","Bana faydalı mı?","İlgili herkes için adil mi?","Popüler mi?"]'::jsonb, 2, '/blog/dort-yonlu-ozdenetim.html'),
(95, 'rotary', 3, 'Dört Yönlü Özdenetim’in üçüncü sorusu hangisidir?', '["Doğru mu?","İyi niyet ve daha iyi dostluklar oluşturacak mı?","İlgili herkes için adil mi?","İlgili herkesin yararına mı?"]'::jsonb, 1, '/blog/dort-yonlu-ozdenetim.html'),
(96, 'rotary', 1, 'Hangisi Dört Yönlü Özdenetim’in sorularından biridir?', '["İyi niyet ve daha iyi dostluklar oluşturacak mı?","Bana faydalı mı?","Hızlı mı?","Popüler mi?"]'::jsonb, 0, '/blog/dort-yonlu-ozdenetim.html'),
(97, 'rotary', 3, 'Dört Yönlü Özdenetim’in dördüncü sorusu hangisidir?', '["Doğru mu?","İlgili herkes için adil mi?","İyi niyet ve daha iyi dostluklar oluşturacak mı?","İlgili herkesin yararına mı?"]'::jsonb, 3, '/blog/dort-yonlu-ozdenetim.html'),
(98, 'rotary', 1, 'Hangisi Dört Yönlü Özdenetim’in sorularından biridir?', '["Kolay mı?","Kârlı mı?","İlgili herkesin yararına mı?","Popüler mi?"]'::jsonb, 2, '/blog/dort-yonlu-ozdenetim.html'),
(99, 'rotary', 1, 'İlk dört Rotaryen’den Paul Harris’in mesleği neydi?', '["Maden mühendisi","Avukat","Kömür tüccarı","Terzi"]'::jsonb, 1, '/blog/rotary-nin-kuruculari.html'),
(100, 'rotary', 3, 'İlk dört Rotaryen’den hangisi avukat idi?', '["Paul Harris","Gustavus Loehr","Silvester Schiele","Hiram Shorey"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(101, 'rotary', 3, 'İlk dört Rotaryen’den Gustavus Loehr’in mesleği neydi?', '["Avukat","Kömür tüccarı","Terzi","Maden mühendisi"]'::jsonb, 3, '/blog/rotary-nin-kuruculari.html'),
(102, 'rotary', 3, 'İlk dört Rotaryen’den hangisi maden mühendisi idi?', '["Paul Harris","Silvester Schiele","Gustavus Loehr","Hiram Shorey"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(103, 'rotary', 3, 'İlk dört Rotaryen’den Silvester Schiele’in mesleği neydi?', '["Avukat","Kömür tüccarı","Maden mühendisi","Terzi"]'::jsonb, 1, '/blog/rotary-nin-kuruculari.html'),
(104, 'rotary', 3, 'İlk dört Rotaryen’den hangisi kömür tüccarı idi?', '["Silvester Schiele","Paul Harris","Gustavus Loehr","Hiram Shorey"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(105, 'rotary', 3, 'İlk dört Rotaryen’den Hiram Shorey’in mesleği neydi?', '["Avukat","Maden mühendisi","Kömür tüccarı","Terzi"]'::jsonb, 3, '/blog/rotary-nin-kuruculari.html'),
(106, 'rotary', 3, 'İlk dört Rotaryen’den hangisi terzi idi?', '["Paul Harris","Gustavus Loehr","Hiram Shorey","Silvester Schiele"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(107, 'rotary', 1, 'Rotary’nin kurucusu kimdir?', '["Arch Klumph","Paul Harris","Gustavus Loehr","Silvester Schiele"]'::jsonb, 1, '/blog/rotary-nin-kuruculari.html'),
(108, 'rotary', 2, 'Rotary Vakfı’na dönüşen fonu 1917’de kim önerdi?', '["Arch Klumph","Silvester Schiele","Herbert J. Taylor","Gustavus Loehr"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(109, 'rotary', 2, 'Dört Yönlü Özdenetim’i kim yazdı?', '["Chesley R. Perry","Arch Klumph","Paul Harris","Herbert J. Taylor"]'::jsonb, 3, '/blog/rotary-nin-kuruculari.html'),
(110, 'rotary', 3, '1910–1942 arasında Rotary’nin genel sekreteri kimdi?', '["Arch Klumph","Gustavus Loehr","Chesley R. Perry","Paul Harris"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(111, 'rotary', 3, 'Chicago Rotary Kulübü’nün ilk başkanı kimdi?', '["Gustavus Loehr","Silvester Schiele","Herbert J. Taylor","Arch Klumph"]'::jsonb, 1, '/blog/rotary-nin-kuruculari.html'),
(112, 'rotary', 2, 'İlk Rotary toplantısı kimin ofisinde yapıldı?', '["Gustavus Loehr","Silvester Schiele","Paul Harris","Herbert J. Taylor"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(113, 'rotary', 2, 'Paul Harris Fellow unvanı adını kimden alır?', '["Silvester Schiele","Chesley R. Perry","Gustavus Loehr","Paul Harris"]'::jsonb, 3, '/blog/rotary-nin-kuruculari.html'),
(114, 'rotary', 3, 'Vakfın büyük bağışçılarını onurlandıran topluluk adını kimden alır?', '["Chesley R. Perry","Herbert J. Taylor","Arch Klumph","Gustavus Loehr"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(115, 'rotary', 2, 'Rotary kulübü olan ikinci şehir hangisidir?', '["Londra","San Francisco","Winnipeg","Dublin"]'::jsonb, 1, '/blog/rotary-nin-hikayesi.html'),
(116, 'rotary', 2, 'ABD dışındaki ilk Rotary kulübü hangi şehirde kuruldu?', '["Winnipeg","Londra","Toronto","Paris"]'::jsonb, 0, '/blog/rotary-nin-hikayesi.html'),
(117, 'rotary', 3, 'Avrupa’da charter alan ilk Rotary kulübü hangi şehirdedir?', '["Paris","Berlin","Madrid","Londra"]'::jsonb, 3, '/blog/rotary-nin-hikayesi.html'),
(118, 'rotary', 3, 'Güney Amerika’nın ilk Rotary kulübü hangi şehirde kuruldu?', '["Buenos Aires","Rio de Janeiro","Montevideo","Lima"]'::jsonb, 2, '/blog/rotary-nin-hikayesi.html'),
(119, 'rotary', 3, 'Asya’da charter alan ilk Rotary kulübü hangi şehirdedir?', '["Tokyo","Manila","Pekin","Bombay"]'::jsonb, 1, '/blog/rotary-nin-hikayesi.html'),
(120, 'rotary', 3, 'Afrika’nın ilk Rotary kulübü hangi şehirde kuruldu?', '["Johannesburg","Kahire","Lagos","Nairobi"]'::jsonb, 0, '/blog/rotary-nin-hikayesi.html'),
(121, 'rotary', 3, 'Avustralya’da charter alan ilk Rotary kulübü hangi şehirdedir?', '["Sidney","Perth","Brisbane","Melbourne"]'::jsonb, 3, '/blog/rotary-nin-hikayesi.html'),
(122, 'rotary', 3, 'Hindistan’ın ilk Rotary kulübü hangi şehirde kuruldu?', '["Yeni Delhi","Bombay","Kalküta","Madras"]'::jsonb, 2, '/blog/rotary-nin-hikayesi.html'),
(123, 'rotary', 2, 'Türkiye’nin ilk Rotary kulübü hangi şehirde kuruldu?', '["İstanbul","Ankara","İzmir","Bursa"]'::jsonb, 1, '/blog/rotary-nin-hikayesi.html'),
(124, 'rotary', 1, 'İlk Rotary toplantısı hangi şehirde yapıldı?', '["Chicago","New York","Boston","Londra"]'::jsonb, 0, '/blog/rotary-nin-hikayesi.html'),
(125, 'rotaract', 2, 'İlk Rotaract kulübü hangi şehirde kuruldu?', '["Chicago","New York","Atlanta","Charlotte"]'::jsonb, 3, '/blog/rotary-nin-hikayesi.html'),
(126, 'rotaract', 3, 'İlk Interact kulübü hangi eyalette kuruldu?', '["Kaliforniya","Teksas","Florida","Illinois"]'::jsonb, 2, '/blog/rotary-nin-hikayesi.html'),
(127, 'rotary', 2, 'Rotary International’ın genel merkezi hangi şehirdedir?', '["Chicago","Evanston","New York","Cenevre"]'::jsonb, 1, '/blog/rotary-nin-hikayesi.html'),
(128, 'rotary', 3, 'Hangisi Rotary’nin uluslararası ofislerinden birinin bulunduğu şehirdir?', '["Zürih","İstanbul","Paris","Madrid"]'::jsonb, 0, '/blog/rotary-nin-hikayesi.html'),
(129, 'rotary', 3, 'Rotary’nin hangi ofisi Asya’dadır?', '["Dubai","Bangkok","Singapur","Tokyo"]'::jsonb, 3, '/blog/rotary-nin-hikayesi.html'),
(130, 'rotary', 2, 'ABD dışındaki ilk Rotary konvansiyonu hangi şehirde yapıldı?', '["Londra","Paris","Edinburgh","Toronto"]'::jsonb, 2, '/blog/rotary-nin-hikayesi.html'),
(131, 'rotary', 1, 'Rotary’nin ana mottosu hangisidir?', '["Think Globally","Service Above Self","Together We Can","Make a Difference"]'::jsonb, 1, '/blog/rotary-mottolari-ve-degerleri.html'),
(132, 'rotary', 1, '“Service Above Self” mottosunun Türkçesi nedir?', '["Kendinden önce hizmet","Hizmet yoluyla dostluk","Birlikte daha güçlü","Önce kulüp"]'::jsonb, 0, '/blog/rotary-mottolari-ve-degerleri.html'),
(133, 'rotary', 2, 'Rotary’nin ikinci mottosu hangisidir?', '["Service Above Self","Fellowship Through Service","People of Action","One Profits Most Who Serves Best"]'::jsonb, 3, '/blog/rotary-mottolari-ve-degerleri.html'),
(134, 'rotary', 1, '“Rotary” adı nereden gelir?', '["Kurucunun soyadından","Bir çark fabrikasından","Toplantıların üyelerin iş yerlerinde sırayla yapılmasından","Latince “dostluk” kelimesinden"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(135, 'rotary', 2, 'İlk Rotary toplantısı hangi numaralı odada yapıldı?', '["101","711","305","1905"]'::jsonb, 1, '/blog/rotary-nin-kuruculari.html'),
(136, 'rotary', 3, 'Oda 711 bugün nerede yeniden kurulmuş olarak görülebilir?', '["Rotary’nin Evanston’daki genel merkezinde","Beyaz Saray’da","Chicago Belediyesi’nde","Bir Londra müzesinde"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(137, 'rotary', 1, 'İlk Rotary toplantısına kaç kişi katıldı?', '["2","10","25","4"]'::jsonb, 3, '/blog/rotary-nin-kuruculari.html'),
(138, 'rotary', 2, 'Rotary’nin kuruluş günü hangisidir?', '["1 Temmuz","24 Ekim","23 Şubat","13 Mart"]'::jsonb, 2, '/blog/rotary-nin-kuruculari.html'),
(139, 'rotary', 1, 'Rotary yılı hangi tarihte başlar?', '["1 Ocak","1 Temmuz","23 Şubat","1 Eylül"]'::jsonb, 1, '/blog/rotary-nasil-calisir.html'),
(140, 'rotary', 1, 'Rotary yılı hangi tarihte biter?', '["30 Haziran","31 Aralık","31 Ağustos","31 Mayıs"]'::jsonb, 0, '/blog/rotary-nasil-calisir.html'),
(141, 'rotary', 1, 'Rotary International başkanının görev süresi ne kadardır?', '["2 yıl","3 yıl","4 yıl","1 yıl"]'::jsonb, 3, '/blog/rotary-nasil-calisir.html'),
(142, 'rotary', 2, 'Rotary International direktörleri kaç yıllığına görev yapar?', '["1 yıl","3 yıl","2 yıl","5 yıl"]'::jsonb, 2, '/blog/rotary-nasil-calisir.html'),
(143, 'rotary', 3, 'Rotary Vakfı mütevellileri kaç yıllığına görev yapar?', '["1 yıl","4 yıl","2 yıl","10 yıl"]'::jsonb, 1, '/blog/rotary-nasil-calisir.html'),
(144, 'rotary', 1, 'Bir Rotary bölge guvernörünün görev süresi ne kadardır?', '["1 yıl","6 ay","3 yıl","5 yıl"]'::jsonb, 0, '/blog/rotary-nasil-calisir.html'),
(145, 'rotary', 2, 'Rotary’nin Yasama Konseyi kaç yılda bir toplanır?', '["Her yıl","5 yılda bir","10 yılda bir","3 yılda bir"]'::jsonb, 3, '/blog/rotary-nasil-calisir.html'),
(146, 'rotary', 2, 'Rotary Konvansiyonu ne sıklıkla yapılır?', '["İki yılda bir","Beş yılda bir","Her yıl","On yılda bir"]'::jsonb, 2, '/blog/rotary-nasil-calisir.html'),
(147, 'rotary', 3, 'Uluslararası Asamble genellikle hangi ayda yapılır?', '["Temmuz","Ocak","Ekim","Nisan"]'::jsonb, 1, '/blog/rotary-nasil-calisir.html'),
(148, 'rotary', 2, 'Rotary kulüplerini destekleyen küresel çatı kuruluşun adı nedir?', '["Rotary International","Rotary Vakfı","Rotary Bölgesi","Rotary Konseyi"]'::jsonb, 0, '/blog/rotary-nasil-calisir.html'),
(149, 'rotary', 1, 'Rotary’nin projeleri finanse eden hayır kolu hangisidir?', '["Rotary Bankası","Rotary Fonu A.Ş.","Rotary Konvansiyonu","Rotary Vakfı"]'::jsonb, 3, '/blog/rotary-vakfi.html'),
(150, 'rotary', 2, 'Rotary kulüpleri yönetim açısından nasıldır?', '["Tamamen genel merkeze bağlı","Devlet tarafından yönetilir","Özerk; kendi kararlarını verir","Guvernör tarafından atanır"]'::jsonb, 2, '/blog/rotary-nasil-calisir.html'),
(151, 'rotary', 2, 'Rotary’de kulüpler coğrafi olarak hangi birimlerde gruplanır?', '["Eyaletlerde","Bölgelerde","Şubelerde","Federasyonlarda"]'::jsonb, 1, '/blog/rotary-nasil-calisir.html'),
(152, 'rotary', 2, 'Dünyada yaklaşık kaç Rotary kulübü vardır?', '["45.000’i aşkın","500 kadar","5.000 kadar","1 milyonu aşkın"]'::jsonb, 0, '/blog/rotary-nedir.html'),
(153, 'rotary', 2, 'Rotary’nin üye sayısı yaklaşık kaçtır?', '["10.000 kadar","100.000 kadar","50 milyon","1 milyonu aşkın"]'::jsonb, 3, '/blog/rotary-nedir.html'),
(154, 'rotary', 3, 'Rotary’nin genel merkezinde ve ofislerinde yaklaşık kaç kişi çalışır?', '["50 kadar","10.000’i aşkın","800’ü aşkın","100.000 kadar"]'::jsonb, 2, '/blog/rotary-nasil-calisir.html'),
(155, 'rotary', 2, 'Rotary Vakfı’na yapılan ilk bağış ne kadardı?', '["1 dolar","26,50 dolar","100 dolar","1.000 dolar"]'::jsonb, 1, '/blog/rotary-vakfi.html'),
(156, 'rotary', 3, 'Rotary Vakfı’na ilk bağışı hangi kulüp yaptı?', '["Kansas City Rotary Kulübü","Chicago Rotary Kulübü","Londra Rotary Kulübü","Ankara Rotary Kulübü"]'::jsonb, 0, '/blog/rotary-vakfi.html'),
(157, 'rotary', 2, 'Rotary Vakfı bugüne kadar projelere yaklaşık ne kadar harcadı?', '["65 milyon dolar","650 milyon dolar","65 milyar dolar","6,5 milyar dolar"]'::jsonb, 3, '/blog/rotary-vakfi.html'),
(158, 'rotary', 2, 'Paul Harris Fellow unvanı için Vakfa ne kadar katkı yapılır?', '["100 dolar","500 dolar","1.000 dolar","10.000 dolar"]'::jsonb, 2, '/blog/rotary-vakfi.html'),
(159, 'rotary', 3, 'Arch Klumph Society için gereken bağış ne kadardır?', '["1.000 dolar","250.000 dolar ve üzeri","10.000 dolar","1 milyon dolar"]'::jsonb, 1, '/blog/rotary-vakfi.html'),
(160, 'rotary', 3, 'Rotary Vakfı’nın ilk programı neydi?', '["Yurt dışında lisansüstü eğitim bursları","Çocuk felci aşısı","Deprem yardımı","Su kuyuları"]'::jsonb, 0, '/blog/rotary-vakfi.html'),
(161, 'rotary', 3, 'Programs of Scale ödülünü ilk alan program hangisidir?', '["Hindistan’da okuma programı","Brezilya’da su programı","Türkiye’de deprem programı","Zambiya’da sıtmayla mücadele programı"]'::jsonb, 3, '/blog/rotary-vakfi.html'),
(162, 'rotary', 2, 'Rotary, kuruluşunun kaçıncı yılında altı kıtada kulübe sahipti?', '["5.","50.","16.","100."]'::jsonb, 2, '/blog/rotary-nin-hikayesi.html'),
(163, 'rotary', 2, 'Rotary 1921’de anayasasına hangi hedefi ekledi?', '["Spor turnuvalarını","Barışı ve uluslararası iyi niyeti","Siyasi temsil","Ticari reklamı"]'::jsonb, 1, '/blog/rotary-nin-hikayesi.html'),
(164, 'rotary', 3, 'The Rotarian dergisinin adı 2020’de neye dönüştü?', '["Rotary","Rotary Today","Service","The Wheel"]'::jsonb, 0, '/blog/rotary-nin-kuruculari.html'),
(165, 'rotary', 2, 'Rotary’nin genel sekreteri aynı zamanda hangi görevi üstlenir?', '["Başkan","Guvernör","Sayman","CEO (genel müdür)"]'::jsonb, 3, '/blog/rotary-nasil-calisir.html'),
(166, 'rotary', 3, 'Türkiye’de kaç Rotary bölgesi vardır?', '["1","5","3","7"]'::jsonb, 2, '/blog/turkiyede-rotary.html'),
(167, 'rotary', 3, 'Rotary’nin 2025 raporuna göre Türkiye’de yaklaşık kaç Rotary kulübü var?', '["25 civarı","250 civarı","1.000 civarı","5.000 civarı"]'::jsonb, 1, '/blog/turkiyede-rotary.html'),
(168, 'rotary', 3, 'Türkiye’nin ilk Rotary kulübünün adı nedir?', '["Ankara Rotary Kulübü","İstanbul Rotary Kulübü","İzmir Rotary Kulübü","Anıttepe Rotary Kulübü"]'::jsonb, 0, '/blog/turkiyede-rotary.html'),
(169, 'rotary', 2, 'Rotary, 2023 depremlerinin ardından hangi ülkede yardım çalışmaları yürüttü?', '["Japonya","Şili","İtalya","Türkiye"]'::jsonb, 3, '/blog/turkiyede-rotary.html'),
(170, 'rotary', 1, 'Rotary’nin en bilinen küresel kampanyası hangi hastalığa karşıdır?', '["Grip","Sıtma","Çocuk felci","Kızamık"]'::jsonb, 2, '/blog/cocuk-felcine-son.html'),
(171, 'rotary', 1, 'Dünya Çocuk Felci Günü ne zamandır?', '["23 Şubat","24 Ekim","13 Mart","1 Temmuz"]'::jsonb, 1, '/blog/cocuk-felcine-son.html'),
(172, 'rotary', 2, 'Çocuk felci bugün kaç ülkede endemik olarak sürüyor?', '["2","1","5","10"]'::jsonb, 0, '/blog/cocuk-felcine-son.html'),
(173, 'rotary', 2, 'Hangisi çocuk felcinin hâlâ endemik olduğu ülkelerden biridir?', '["Hindistan","Türkiye","Brezilya","Pakistan"]'::jsonb, 3, '/blog/cocuk-felcine-son.html'),
(174, 'rotary', 2, 'Hangisi çocuk felcinin hâlâ endemik olduğu ülkelerden biridir?', '["Nijerya","Mısır","Afganistan","Endonezya"]'::jsonb, 2, '/blog/cocuk-felcine-son.html'),
(175, 'rotary', 2, 'Çocuk felci vakaları 1988’den bu yana yüzde kaç azaldı?', '["Yüzde 50","Yüzde 99,9","Yüzde 75","Yüzde 90"]'::jsonb, 1, '/blog/cocuk-felcine-son.html'),
(176, 'rotary', 3, '1988’de çocuk felci kaç ülkede endemikti?', '["125","12","50","200"]'::jsonb, 0, '/blog/cocuk-felcine-son.html'),
(177, 'rotary', 2, 'Çocuk felci en çok hangi yaş grubunu etkiler?', '["Gençleri","Yetişkinleri","Yaşlıları","Beş yaş altındaki çocukları"]'::jsonb, 3, '/blog/cocuk-felcine-son.html'),
(178, 'rotary', 2, 'Çocuk felci virüsü genellikle nasıl yayılır?', '["Böcek ısırığıyla","Güneş ışığıyla","Kirli su yoluyla","Yalnızca hayvanlardan"]'::jsonb, 2, '/blog/cocuk-felcine-son.html'),
(179, 'rotary', 3, 'Ağızdan alınan çocuk felci aşısının tek dozu ortalama ne kadardır?', '["1,50 dolar","0,15 dolar","15 dolar","150 dolar"]'::jsonb, 1, '/blog/cocuk-felcine-son.html'),
(180, 'rotary', 2, 'Rotary’ye göre bir çocuğu çocuk felcine karşı tam korumanın ortalama maliyeti nedir?', '["3 dolar","30 dolar","300 dolar","3.000 dolar"]'::jsonb, 0, '/blog/cocuk-felcine-son.html'),
(181, 'rotary', 3, 'Rotary, PolioPlus ile çocuk felcine karşı ne kadardan fazla katkı sağladı?', '["29 milyon dolar","290 milyon dolar","29 milyar dolar","2,9 milyar dolar"]'::jsonb, 3, '/blog/cocuk-felcine-son.html'),
(182, 'rotary', 3, '2024’te kaç doz ağızdan çocuk felci aşısı uygulandı?', '["1 milyon","10 milyon","1 milyar","100 milyar"]'::jsonb, 2, '/blog/cocuk-felcine-son.html'),
(183, 'rotary', 2, 'Rotary’nin çocuk felcine karşı ilk projesi hangi ülkede yapıldı?', '["Hindistan","Filipinler","Nijerya","Brezilya"]'::jsonb, 1, '/blog/cocuk-felcine-son.html'),
(184, 'rotary', 3, 'Çocuk felci mücadelesini yürüten küresel girişimin kısaltması nedir?', '["GPEI","NATO","OPEC","UEFA"]'::jsonb, 0, '/blog/cocuk-felcine-son.html'),
(185, 'rotary', 2, 'Rotary’nin çocuk felcine son verme programının adı nedir?', '["Vaccine Now","Polio Free","Health Plus","PolioPlus"]'::jsonb, 3, '/blog/cocuk-felcine-son.html'),
(186, 'rotaract', 1, 'Rotaract’a katılmak için alt yaş sınırı kaçtır?', '["16","17","18","21"]'::jsonb, 2, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(187, 'rotaract', 2, 'Rotaract’ta bugün zorunlu bir üst yaş sınırı var mı?', '["Evet, 25","Hayır, kulüpler isterse koyabilir","Evet, 30","Evet, 35"]'::jsonb, 1, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(188, 'rotaract', 3, 'Rotaract 1968’de kurulduğunda yaş aralığı neydi?', '["17–25","12–18","18–30","21–40"]'::jsonb, 0, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(189, 'rotaract', 1, '“Rotaract” adı hangi kelimelerin birleşimidir?', '["Rota + tract","Rotary + actor","Rotation + contract","Rotary + action"]'::jsonb, 3, '/blog/rotaract-nedir.html'),
(190, 'rotaract', 1, 'Rotaract kimler için kurulmuş bir Rotary kulübüdür?', '["Lise öğrencileri","Emekliler","18 yaş ve üzeri gençler","Yalnızca doktorlar"]'::jsonb, 2, '/blog/rotaract-nedir.html'),
(191, 'rotaract', 1, 'Rotaract’ın resmî olmayan mottosu hangisidir?', '["Kendinden önce hizmet","Hizmet yoluyla dostluk","Birlikte güçlüyüz","Önce eğlence"]'::jsonb, 1, '/blog/rotary-mottolari-ve-degerleri.html'),
(192, 'rotaract', 2, 'Rotaract kulüplerini kim yönetir?', '["Gençlerin kendisi","Sponsor kulübün başkanı","Bölge guvernörü","Üniversite rektörü"]'::jsonb, 0, '/blog/rotaract-nedir.html'),
(193, 'rotaract', 2, 'Rotaract kulüplerinin iki türü hangileridir?', '["Kadın ve erkek","Ulusal ve yerel","Ücretli ve ücretsiz","Üniversite tabanlı ve topluluk tabanlı"]'::jsonb, 3, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(194, 'rotaract', 3, 'Üniversite tabanlı Rotaract kulüpleri RI’ye kişi başı yıllık kaç dolar öder?', '["1","8","5","20"]'::jsonb, 2, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(195, 'rotaract', 3, 'Topluluk tabanlı Rotaract kulüpleri RI’ye kişi başı yıllık kaç dolar öder?', '["2","8","5","25"]'::jsonb, 1, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(196, 'rotaract', 2, '2020’den beri bir Rotaract kulübü sponsor olmadan kurulabilir mi?', '["Evet","Hayır, asla","Yalnızca ABD’de","Yalnızca üniversitelerde"]'::jsonb, 0, '/blog/rotary-ve-rotaract-farki.html'),
(197, 'rotaract', 3, '2020’den beri bir Rotaract kulübüne kimler sponsor olabilir?', '["Yalnızca belediyeler","Yalnızca şirketler","Yalnızca guvernörler","Rotary ve Rotaract kulüpleri"]'::jsonb, 3, '/blog/rotary-ve-rotaract-farki.html'),
(198, 'rotaract', 2, 'Bir kişi aynı anda hem Rotary hem Rotaract üyesi olabilir mi?', '["Hayır","Yalnızca 25 yaşına kadar","Evet","Yalnızca başkanlar"]'::jsonb, 2, '/blog/rotary-ve-rotaract-farki.html'),
(199, 'rotaract', 1, 'İlk Rotaract kulübü hangi ülkede kuruldu?', '["Kanada","ABD","İngiltere","Türkiye"]'::jsonb, 1, '/blog/rotaract-nedir.html'),
(200, 'rotaract', 2, 'İlk Rotaract kulübü hangi üniversitede kuruldu?', '["Kuzey Karolina Üniversitesi Charlotte","Harvard","Oxford","ODTÜ"]'::jsonb, 0, '/blog/rotaract-nedir.html'),
(201, 'rotaract', 2, 'Rotaract’ın doğum günü olarak kabul edilen tarih hangisidir?', '["23 Şubat","24 Ekim","1 Temmuz","13 Mart"]'::jsonb, 3, '/blog/dunya-rotaract-haftasi.html'),
(202, 'rotaract', 2, 'Rotaract fikri hangi programın başarısından doğdu?', '["RYLA","Gençlik Değişimi","Interact","PolioPlus"]'::jsonb, 2, '/blog/rotaract-nedir.html'),
(203, 'rotaract', 1, 'Interact kulüpleri hangi yaştaki gençler içindir?', '["8–12","12–18","18–30","16–25"]'::jsonb, 1, '/blog/interact-nedir.html'),
(204, 'rotaract', 2, 'Interact kulüpleri her yıl en az kaç proje düzenler?', '["2","1","4","10"]'::jsonb, 0, '/blog/interact-nedir.html'),
(205, 'rotaract', 2, '“Interact” adı hangi kelimelerin birleşimidir?', '["Internet + act","Interest + action","Internal + tact","International + action"]'::jsonb, 3, '/blog/interact-nedir.html'),
(206, 'rotaract', 3, 'İlk Interact kulübü hangi okulda kuruldu?', '["Chicago Lisesi","Ankara Fen Lisesi","Melbourne Lisesi","Eton Koleji"]'::jsonb, 2, '/blog/interact-nedir.html'),
(207, 'rotaract', 3, 'Dünyada yaklaşık kaç Interact kulübü vardır?', '["150 civarı","15.000 civarı","1.500 civarı","150.000 civarı"]'::jsonb, 1, '/blog/interact-nedir.html'),
(208, 'rotaract', 3, 'Interact kulüpleri yaklaşık kaç ülkede bulunur?', '["145","14","45","245"]'::jsonb, 0, '/blog/interact-nedir.html'),
(209, 'rotaract', 2, 'Rotary neden Interact kulüplerinin listesini yayımlamaz?', '["Kulüpler gizli olduğu için","Liste çok uzun olduğu için","Kulüpler ücretli olduğu için","Üyeler reşit olmadığı için"]'::jsonb, 3, '/blog/interact-nedir.html'),
(210, 'rotaract', 1, 'Rotary ailesinde yaşa göre doğru sıra hangisidir?', '["Rotary → Interact → Rotaract","Rotaract → Rotary → Interact","Interact → Rotaract → Rotary","Interact → Rotary → Rotaract"]'::jsonb, 2, '/blog/rotary-ve-rotaract-farki.html'),
(211, 'rotaract', 1, 'Dünya Rotaract Haftası hangi günü içeren haftada kutlanır?', '["24 Ekim","13 Mart","23 Şubat","1 Temmuz"]'::jsonb, 1, '/blog/dunya-rotaract-haftasi.html'),
(212, 'rotaract', 2, 'Rotaract kulüplerinin bütçesini kim yönetir?', '["Rotaract kulübünün kendisi","Sponsor Rotary kulübü","Rotary International","Bölge guvernörü"]'::jsonb, 0, '/blog/rotaract-nedir.html'),
(213, 'rotaract', 2, 'Rotaract 2018’de kaçıncı yılını kutladı?', '["25.","75.","100.","50."]'::jsonb, 3, '/blog/rotaract-nedir.html'),
(214, 'rotaract', 1, 'Rotaract üyelerine ne denir?', '["Rotaryen","Interactör","Rotaractör","Rotasyoner"]'::jsonb, 2, '/blog/rotaract-nedir.html'),
(215, 'rotaract', 2, 'Rotaract kulüplerinde dönem kaç ay sürer?', '["3 ay","12 ay","6 ay","24 ay"]'::jsonb, 1, '/blog/rotaract-nedir.html'),
(216, 'rotaract', 2, 'Hangisi Rotaract üyeliğinin faydalarından biri sayılır?', '["Liderlik deneyimi","Vergi muafiyeti","Ücretsiz seyahat","Askerlik muafiyeti"]'::jsonb, 0, '/blog/rotaract-in-faydalari.html'),
(217, 'rotaract', 2, 'Rotaract kulüpleri projelerini genellikle neye göre planlar?', '["Borsa endekslerine","Spor takvimine","Seçim takvimine","Rotary’nin odak alanlarına"]'::jsonb, 3, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(218, 'rotaract', 3, 'Rotaract ile ilgili 2019 kararını hangi kurul aldı?', '["Uluslararası Asamble","Bölge konferansı","Yasama Konseyi","Vakıf mütevellileri"]'::jsonb, 2, '/blog/rotary-ve-rotaract-farki.html'),
(219, 'rotaract', 3, 'RYLA etkinlikleri kimlere yöneliktir?', '["Yalnızca emeklilere","Liselilerden genç profesyonellere","Yalnızca guvernörlere","Yalnızca çocuklara"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(220, 'aa', 1, 'Ankara Anıttepe Rotaract Kulübü hangi yıl kuruldu?', '["1996","1986","2006","2016"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(221, 'aa', 2, 'Anıttepe Rotaract hangi ayda kuruldu?', '["Ocak","Mayıs","Temmuz","Kasım"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(222, 'aa', 1, 'Anıttepe Rotaract’ın sponsor kulübü hangisidir?', '["Ankara Rotary Kulübü","İstanbul Rotary Kulübü","Ankara Anıttepe Rotary Kulübü","Çankaya Rotary Kulübü"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(223, 'aa', 1, 'Anıttepe Rotaract 2026’da kaçıncı yaşını kutladı?', '["10","30","20","50"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(224, 'aa', 2, 'Anıttepe Rotaract 19 Kasım 2026’da kaçıncı toplantısını yaptı?', '["611.","111.","311.","911."]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(225, 'aa', 1, 'Anıttepe Rotaract hangi tür bir Rotaract kulübüdür?', '["Üniversite tabanlı","Lise kulübü","Çevrim içi kulüp","Topluluk tabanlı"]'::jsonb, 3, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(226, 'aa', 2, 'Anıttepe Rotaract ne sıklıkla toplanır?', '["Her gün","Ayda bir","İki haftada bir","Yılda bir"]'::jsonb, 2, '/blog/rotaract-nedir-nasil-katilirim.html'),
(227, 'aa', 2, 'Anıttepe Rotaract toplantıları hangi gün yapılır?', '["Pazartesi","Perşembe","Cumartesi","Pazar"]'::jsonb, 1, '/blog/rotaract-nedir-nasil-katilirim.html'),
(228, 'aa', 3, 'Anıttepe Rotaract toplantıları saat kaçta başlar?', '["19.30","09.00","12.30","23.00"]'::jsonb, 0, '/blog/rotaract-nedir-nasil-katilirim.html'),
(229, 'aa', 2, 'Anıttepe Rotaract’a üye olmadan önce kaç toplantıya misafir olarak katılmak gerekir?', '["1","10","20","5"]'::jsonb, 3, '/blog/rotaract-nedir-nasil-katilirim.html'),
(230, 'aa', 1, 'Anıttepe Rotaract’a katılmanın ilk adımı nedir?', '["Sınava girmek","Mülakat ücreti ödemek","Bir toplantıya misafir olmak","Referans mektubu almak"]'::jsonb, 2, '/blog/rotaract-nedir-nasil-katilirim.html'),
(231, 'aa', 2, 'Anıttepe Rotaract’ta üyelik hangi törenle tamamlanır?', '["Mezuniyet töreni","Rozet töreni","Kurdele kesimi","Yemin töreni"]'::jsonb, 1, '/blog/rotaract-nedir-nasil-katilirim.html'),
(232, 'aa', 3, 'Anıttepe Rotaract’ın samimi sohbet buluşmalarının adı nedir?', '["Ocakbaşı","Çay Saati","Kahve Molası","Akşam Sefası"]'::jsonb, 0, '/blog/rotaract-nedir-nasil-katilirim.html'),
(233, 'aa', 2, 'Anıttepe Rotaract’ın 2026–27 dönem teması nedir?', '["Birlikte Büyü","Geleceği Kur","Hizmetle Parla","Kalıcı Etki Yarat"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(234, 'aa', 2, 'Anıttepe Rotaract’ın 2026–27 dönem başkanı kimdir?', '["Can Kılıçaslan","Selva Tuluy","Simay Oğuzkurt","Begüm Gözüpek"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(235, 'aa', 2, 'Anıttepe Rotaract’ın 2025–26 dönem başkanı kimdir?', '["Simay Oğuzkurt","Can Kılıçaslan","Metehan Can Çırak","Oğulcan Görgülü"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(236, 'aa', 3, '2026–27 döneminde Anıttepe Rotaract’ın asbaşkanı kimdir?', '["Selva Tuluy","Umut Ekin Akkuş","Oğulcan Görgülü","Can Kılıçaslan"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(237, 'aa', 3, '2026–27 döneminde Anıttepe Rotaract’ın sekreteri kimdir?', '["Selva Tuluy","Umut Ekin Akkuş","Simay Oğuzkurt","Oğulcan Görgülü"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(238, 'aa', 3, '2026–27 döneminde Anıttepe Rotaract’ın saymanı kimdir?', '["Oğulcan Görgülü","Selva Tuluy","Umut Ekin Akkuş","Metehan Can Çırak"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(239, 'aa', 3, '2025–26 döneminde Anıttepe Rotaract’ın sekreteri kimdi?', '["Simay Oğuzkurt","Selva Tuluy","Metehan Can Çırak","Begüm Gözüpek"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(240, 'aa', 3, '2025–26 döneminde Anıttepe Rotaract’ın saymanı kimdi?', '["Simay Oğuzkurt","Selva Tuluy","Can Kılıçaslan","Oğulcan Görgülü"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(241, 'aa', 3, '2025–26 döneminde Anıttepe Rotaract’ın asbaşkanı kimdi?', '["Selva Tuluy","Umut Ekin Akkuş","Begüm Gözüpek","Metehan Can Çırak"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(242, 'aa', 1, 'Anıttepe Rotaract’ın her dönemi açan geleneksel partisinin adı nedir?', '["Yaz Sonu Partisi","Kış Balosu","Döneme Merhaba Partisi","Mezuniyet Gecesi"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(243, 'aa', 2, 'Döneme Merhaba Partisi hangi ayda yapılır?', '["Ocak","Eylül","Nisan","Haziran"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(244, 'aa', 2, 'Döneme Merhaba Partisi 2026’da kaçıncı yılını kutladı?', '["20.","5.","10.","30."]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(245, 'aa', 2, '2026 Döneme Merhaba Partisi’nin teması neydi?', '["Matrix","Sunset Soirée","G.O.R.A.","Vogue"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(246, 'aa', 3, 'Hangisi bir Döneme Merhaba Partisi teması olmuştur?', '["Buz Devri","Kayıp Şehir","Matrix","Vahşi Batı"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(247, 'aa', 3, 'Hangisi bir Döneme Merhaba Partisi teması olmuştur?', '["Kayıp Şehir","G.O.R.A.","Titanik","Buz Devri"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(248, 'aa', 3, 'Hangisi bir Döneme Merhaba Partisi teması olmuştur?', '["Sunset Soirée","Titanik","Uzay Yolu","Kayıp Şehir"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(249, 'aa', 1, 'Yer Gök Kırmızı Beyaz projesi hangi bayram haftasında yapılır?', '["Ramazan Bayramı","19 Mayıs","30 Ağustos","Cumhuriyet Bayramı"]'::jsonb, 3, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(250, 'aa', 2, 'Yer Gök Kırmızı Beyaz’da 2026’da kaç Türk bayrağı taşındı?', '["29","100","103","1923"]'::jsonb, 2, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(251, 'aa', 3, 'Yer Gök Kırmızı Beyaz’da öğrencilerle hangi müze ziyaret edilir?', '["Anadolu Medeniyetleri Müzesi","Cumhuriyet Müzesi","Etnografya Müzesi","Resim ve Heykel Müzesi"]'::jsonb, 1, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(252, 'aa', 1, 'Balon Perileri projesi hangi bayram haftasında yapılır?', '["23 Nisan","29 Ekim","19 Mayıs","1 Mayıs"]'::jsonb, 0, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(253, 'aa', 2, 'Balon Perileri projesinde çocuklar için ne yapılır?', '["Balon yarışması düzenlenir","Kitap yazılır","Spor turnuvası yapılır","Dilek listelerindeki hediyeler okullarına götürülür"]'::jsonb, 3, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(254, 'aa', 1, 'Yeşili Fark Et! hangi konuda farkındalık yaratır?', '["Çevre kirliliği","Diyabet","Serebral palsi","Göz sağlığı"]'::jsonb, 2, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(255, 'aa', 1, 'Yeşili Fark Et! hangi gün yapılır?', '["24 Ekim","6 Ekim","23 Nisan","13 Mart"]'::jsonb, 1, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(256, 'aa', 2, 'Yeşili Fark Et!’te katılımcılar ne yapar?', '["Yeşil giyinir ve fotoğraf paylaşır","Ağaç diker","Yeşil yemek pişirir","Bisiklet sürer"]'::jsonb, 0, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(257, 'aa', 2, 'Bordo etkinliği hangi ayda yapılır?', '["Ağustos","Ekim","Aralık","Şubat"]'::jsonb, 3, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(258, 'aa', 2, 'Bordo etkinliğinde kimler bir araya gelir?', '["Yalnızca Interactörler","Yalnızca öğretmenler","Rotaractörler ve Rotaryenler","Yalnızca sporcular"]'::jsonb, 2, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(259, 'aa', 3, 'Bordo gecesinde hangi etkinlikler yapılır?', '["Karaoke ve dans yarışması","Paint&Drink ve ödüllü trivia","Satranç turnuvası","Yemek yarışması"]'::jsonb, 1, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(260, 'aa', 2, 'Bordo etkinliğinin geliri nereye aktarılır?', '["Kulübün hizmet projelerine","Bir spor kulübüne","Üyelerin tatiline","Bir şirkete"]'::jsonb, 0, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(261, 'aa', 1, 'Anıttepe Rotaract her yıl 24 Ekim’de hangi günü destekler?', '["Dünya Kitap Günü","Dünya Su Günü","Öğretmenler Günü","Dünya Çocuk Felci Günü"]'::jsonb, 3, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(262, 'aa', 2, 'Anıttepe Rotaract’ta yönetim kurulu her yıl hangi tarihte değişir?', '["1 Ocak","1 Eylül","1 Temmuz","19 Mayıs"]'::jsonb, 2, '/blog/rotary-nasil-calisir.html'),
(263, 'aa', 2, 'Anıttepe Rotaract’ın kuruluş yıl dönümü hangi ayda kutlanır?', '["Şubat","Kasım","Haziran","Eylül"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(264, 'aa', 2, 'Kulüp başkanının dönemi anlattığı yayının adı nedir?', '["Başkan Mektubu","Kulüp Gazetesi","Rotary Postası","Ayın Haberi"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(265, 'aa', 1, 'Anıttepe Rotaract’ın Instagram hesabı hangisidir?', '["@ankararotaract","@rotaractanittepe","@anittepe1996","@anitteperotaract"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(266, 'aa', 1, 'Anıttepe Rotaract hangi şehirdedir?', '["İstanbul","İzmir","Ankara","Eskişehir"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(267, 'aa', 2, 'Hangisi Anıttepe Rotaract’ın geleneksel projelerinden biridir?', '["Kar Kardeşliği","Balon Perileri","Deniz Feneri","Mavi Kapak"]'::jsonb, 1, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(268, 'aa', 2, 'Hangisi Anıttepe Rotaract’ın geleneksel projelerinden biridir?', '["Yer Gök Kırmızı Beyaz","Mavi Bisiklet","Yeşil Yol","Turuncu Gece"]'::jsonb, 0, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(269, 'aa', 2, 'Hangisi Anıttepe Rotaract’ın geleneksel projelerinden biridir?', '["Lacivert","Mor Gece","Gümüş Balo","Bordo"]'::jsonb, 3, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(270, 'aa', 2, 'Anıttepe Rotaract üyeleri ağırlıklı olarak hangi yaş aralığındadır?', '["12–18","40–60","18–30","60 ve üzeri"]'::jsonb, 2, '/blog/rotaract-nedir-nasil-katilirim.html'),
(271, 'aa', 2, 'Anıttepe Rotaract’ın misafir başvuru formu nerededir?', '["Bir gazete ilanında","Kulübün internet sitesinde","Belediye binasında","Bir radyo programında"]'::jsonb, 1, '/blog/rotaract-nedir-nasil-katilirim.html'),
(272, 'aa', 1, 'Anıttepe Rotaract toplantıları nerede yapılır?', '["HybridHub","Atakule","Kızılay Meydanı","ODTÜ Kültür Merkezi"]'::jsonb, 0, '/blog/rotaract-nedir-nasil-katilirim.html'),
(273, 'aa', 1, 'Anıttepe Rotaract’ın sloganı hangisidir?', '["Birlikte daha güçlüyüz","Önce eğlence, sonra iş","Gençlik geleceğimizdir","30 yıldır hizmet yoluyla dostluk"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(274, 'aa', 2, 'Anıttepe Rotaract hukuken hangi yapıda çalışır?', '["Şirket","Vakıf üniversitesi","Dernek","Kamu kurumu"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(275, 'aa', 1, 'Anıttepe Rotaract’ta üye olmak için öğrenci olmak şart mı?', '["Evet, yalnızca öğrenciler","Hayır","Yalnızca lisans öğrencileri","Yalnızca ODTÜ öğrencileri"]'::jsonb, 1, '/blog/rotaract-nedir-nasil-katilirim.html'),
(276, 'aa', 2, 'Anıttepe Rotaract’a misafir olarak gelmek üyelik taahhüdü doğurur mu?', '["Hayır","Evet, hemen üye olunur","Evet, aidat ödenir","Evet, bir yıl bağlanılır"]'::jsonb, 0, '/blog/rotaract-nedir-nasil-katilirim.html'),
(277, 'aa', 2, 'Misafir başvurusuna kim yanıt verir?', '["Bölge guvernörü","Sponsor Rotary kulübü","Rotary International","Üyelik komitesi"]'::jsonb, 3, '/blog/rotaract-nedir-nasil-katilirim.html'),
(278, 'aa', 2, 'Anıttepe Rotaract toplantısına ilk kez gelen misafiri kim karşılar?', '["Bölge guvernörü","Bir güvenlik görevlisi","Kulüp üyelerinden biri","Kimse karşılamaz"]'::jsonb, 2, '/blog/rotaract-nedir-nasil-katilirim.html'),
(279, 'aa', 2, 'Anıttepe Rotaract’ta üyelik sürecinin ikinci adımı nedir?', '["Rozet töreni","Rotary’yi tanımak","Aidat ödemek","Sınava girmek"]'::jsonb, 1, '/blog/rotaract-nedir-nasil-katilirim.html'),
(280, 'aa', 2, 'Anıttepe Rotaract’ta üyelik sürecinin son adımı nedir?', '["Rozet töreni","Misafir olmak","Başvuru formu","Mülakat"]'::jsonb, 0, '/blog/rotaract-nedir-nasil-katilirim.html'),
(281, 'aa', 2, 'Anıttepe Rotaract’ta üyelik süreci kaç adımdan oluşur?', '["2","8","10","5"]'::jsonb, 3, '/blog/rotaract-nedir-nasil-katilirim.html'),
(282, 'aa', 1, 'Hangisi Anıttepe Rotaract’ın komitelerinden biridir?', '["Spor Komitesi","Finans Komitesi","Afet Komitesi","Turizm Komitesi"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(283, 'aa', 1, 'Hangisi Anıttepe Rotaract’ın komitelerinden biridir?', '["Reklam Komitesi","Hobi Komitesi","Satış Komitesi","Moda Komitesi"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(284, 'aa', 2, 'Hangisi Anıttepe Rotaract’ın komitelerinden biridir?', '["Meslek Hizmetleri Komitesi","Borsa Komitesi","Seyahat Komitesi","Müzik Komitesi"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(285, 'aa', 2, 'Hangisi Anıttepe Rotaract’ın komitelerinden biri DEĞİLDİR?', '["Uluslararası Hizmetler Komitesi","Kulüp Hizmetleri Komitesi","Hizmet Projeleri Komitesi","Spor Komitesi"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(286, 'aa', 2, 'Kulübün tanıtımından ve sosyal medyasından hangi komite sorumludur?', '["Afet Komitesi","Hobi Komitesi","Halkla İlişkiler ve Tanıtım Komitesi","Meslek Hizmetleri Komitesi"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(287, 'aa', 2, 'Yeni üye kazanmak hangi komitenin görevidir?', '["Afet Komitesi","Üyelik ve Üyeliği Geliştirme Komitesi","Uluslararası Hizmetler Komitesi","Hobi Komitesi"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(288, 'aa', 2, 'Başka ülkelerden kulüplerle ortak projeler hangi komitenin alanıdır?', '["Uluslararası Hizmetler Komitesi","Kulüp Hizmetleri Komitesi","Afet Komitesi","Meslek Hizmetleri Komitesi"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(289, 'aa', 2, 'Kariyer ve meslek odaklı etkinlikler hangi komitenin alanıdır?', '["Hobi Komitesi","Afet Komitesi","Halkla İlişkiler ve Tanıtım Komitesi","Meslek Hizmetleri Komitesi"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(290, 'aa', 2, 'HİTK kısaltması hangi komiteyi ifade eder?', '["Hizmet ve İletişim Komitesi","Hobi ve İlgi Komitesi","Halkla İlişkiler ve Tanıtım Komitesi","Haber ve İnternet Komitesi"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(291, 'aa', 1, 'Anıttepe Rotaract yönetim kurulunda hangisi bir görev DEĞİLDİR?', '["Başkan","Genel müdür","Sekreter","Sayman"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(292, 'aa', 2, 'Anıttepe Rotaract’ta yoklamayı tutmak kimin görevidir?', '["Sekreter","Sayman","Asbaşkan","Hobi Komitesi Başkanı"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(293, 'aa', 2, 'Anıttepe Rotaract’ta aidatları kim takip eder?', '["Sekreter","Asbaşkan","Afet Komitesi Başkanı","Sayman"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(294, 'aa', 3, '2025–26 döneminde Anıttepe Rotaract’ın geçmiş dönem başkanı kimdi?', '["Selva Tuluy","Simay Oğuzkurt","Begüm Gözüpek","Metehan Can Çırak"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(295, 'aa', 3, '2026–27 döneminde Anıttepe Rotaract’ın yönetim kurulu üyesi kimdir?', '["Selva Tuluy","Can Kılıçaslan","Begüm Gözüpek","Metehan Can Çırak"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(296, 'aa', 1, 'Döneme Merhaba Partisi kimleri bir araya getirir?', '["Farklı kulüplerden Rotaractörleri","Yalnızca Rotaryenleri","Yalnızca Interactörleri","Yalnızca sponsorları"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(297, 'aa', 3, '18. Döneme Merhaba Partisi’nin teması neydi?', '["Vogue","Matrix","G.O.R.A.","Sunset Soirée"]'::jsonb, 3, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(298, 'aa', 2, 'Bordo hangi tür bir projedir?', '["Farkındalık","Toplum hizmeti","Kaynak geliştirme","Uluslararası hizmet"]'::jsonb, 2, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(299, 'aa', 2, 'Yeşili Fark Et! hangi tür bir projedir?', '["Kaynak geliştirme","Farkındalık","Kulüp hayatı","Meslek hizmeti"]'::jsonb, 1, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(300, 'aa', 2, 'Balon Perileri hangi tür bir projedir?', '["Toplum hizmeti","Kaynak geliştirme","Kulüp hayatı","Farkındalık"]'::jsonb, 0, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(301, 'aa', 2, 'Döneme Merhaba Partisi hangi tür bir etkinliktir?', '["Toplum hizmeti","Farkındalık","Afet yardımı","Kulüp hayatı"]'::jsonb, 3, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(302, 'aa', 2, 'Yer Gök Kırmızı Beyaz hangi tür bir projedir?', '["Kaynak geliştirme","Kulüp hayatı","Toplum hizmeti","Meslek hizmeti"]'::jsonb, 2, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(303, 'aa', 2, 'Yer Gök Kırmızı Beyaz’da öğrencilerle hangi tarihî bina ziyaret edilir?', '["Anıtkabir Kulesi","Birinci Meclis binası","Topkapı Sarayı","Dolmabahçe Sarayı"]'::jsonb, 1, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(304, 'aa', 2, 'Yer Gök Kırmızı Beyaz’da Türk bayraklarının yanında hangi bayraklar taşındı?', '["Atatürk bayrakları","Rotary bayrakları","Okul bayrakları","Spor kulübü bayrakları"]'::jsonb, 0, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(305, 'aa', 3, 'Yer Gök Kırmızı Beyaz’da 2026’da kaç Atatürk bayrağı taşındı?', '["29","81","1919","103"]'::jsonb, 3, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(306, 'aa', 2, 'Balon Perileri’nde hediyeler neye göre hazırlanır?', '["Bütçeye göre rastgele","Üyelerin zevkine","Çocukların dilek listelerine","Mağaza kampanyalarına"]'::jsonb, 2, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(307, 'aa', 3, 'Balon Perileri afişinde adı geçen okul hangisidir?', '["Anıttepe Ortaokulu","Dostlar Tepecik İlkokulu","Kızılay İlkokulu","Çankaya Lisesi"]'::jsonb, 1, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(308, 'aa', 3, 'Yeşili Fark Et! afişindeki slogan hangisidir?', '["Farkındalığa yeşil ışık yak","Yeşil düşün, yeşil yaşa","Doğaya saygı","Yeşil bir gelecek"]'::jsonb, 0, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(309, 'aa', 2, 'Bordo gecesi hangi iki grubu buluşturur?', '["Öğrencileri ve öğretmenleri","Sporcuları ve hakemleri","Sanatçıları ve galericileri","Rotaractörleri ve Rotaryenleri"]'::jsonb, 3, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(310, 'aa', 2, 'Anıttepe Rotaract’ın Dünya Çocuk Felci Günü’ndeki amacı nedir?', '["Spor turnuvası düzenlemek","Kitap toplamak","Aşının önemine dikkat çekmek","Ağaç dikmek"]'::jsonb, 2, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(311, 'aa', 2, 'Başkan Mektubu’nun ilk sayısı hangi ayda yayımlandı?', '["Ocak","Eylül","Nisan","Haziran"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(312, 'aa', 3, 'Başkan Mektubu’nun ilk sayısı hangi ayları kapsar?', '["Temmuz–Ağustos","Ocak–Şubat","Mart–Nisan","Kasım–Aralık"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(313, 'aa', 2, 'Anıttepe Rotaract’ın 611. toplantısı dönemin kaçıncı toplantısıydı?', '["1.","6.","24.","12."]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(314, 'aa', 3, 'Eylül 2026’da kulübü ziyaret eden Bölge Rotaract Temsilcisi Yardımcısı kimdir?', '["Alper Abacıgil","Can Kılıçaslan","Mert Toktaş","Selva Tuluy"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(315, 'aa', 3, '2026–27 döneminde Rotaract Bölge 2430’un Bölge Rotaract Temsilcisi kimdir?', '["Mert Toktaş","Alper Abacıgil","Simay Oğuzkurt","Begüm Gözüpek"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(316, 'aa', 2, 'Anıttepe Rotaract’ın e-posta adresi hangisidir?', '["anitteperotaract1996@gmail.com","anittepe@rotary.org","info@rotaract.com","rotaract2430@gmail.com"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(317, 'aa', 2, 'Anıttepe Rotaract’ın internet sitesi hangisidir?', '["rotaract.com.tr","anittepe.org","ankararotary.org","anitteperotaract.org"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(318, 'aa', 2, 'Kulübün internet sitesinde hangi bölüm yoktur?', '["Blog","Misafir başvurusu","Online mağaza","Üye paneli"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(319, 'aa', 2, 'Anıttepe Rotaract üyeleri panelde neyi takip edebilir?', '["Borsa fiyatlarını","Yoklama ve aidat durumunu","Uçuş saatlerini","Hava durumunu"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(320, 'aa', 1, 'Anıttepe Rotaract hangi Rotary ailesinin parçasıdır?', '["Rotary International","Lions Club","Kiwanis","Red Cross"]'::jsonb, 0, '/blog/anittepe-rotaract-ta-30-yil.html'),
(321, 'aa', 2, 'Anıttepe Rotaract’ın kurulduğu ay hangi gelenekle kutlanır?', '["Döneme Merhaba","Bordo","Balon Perileri","Kuruluş yıl dönümü"]'::jsonb, 3, '/blog/anittepe-rotaract-ta-30-yil.html'),
(322, 'aa', 1, 'Anıttepe Rotaract’ın toplantıları hangi şehirde yapılır?', '["İstanbul","Konya","Ankara","Antalya"]'::jsonb, 2, '/blog/anittepe-rotaract-ta-30-yil.html'),
(323, 'aa', 2, 'Anıttepe Rotaract’ın 2026–27 dönemine adını veren tema hangisidir?', '["Hizmetle Büyü","Kalıcı Etki Yarat","Birlikte Değiştir","Işığını Paylaş"]'::jsonb, 1, '/blog/anittepe-rotaract-ta-30-yil.html'),
(324, 'rotaract', 1, 'Rotaract kulüplerinin bağlı olduğu uluslararası kuruluş hangisidir?', '["Rotary International","UNICEF","Kızılay","AIESEC"]'::jsonb, 0, '/blog/rotaract-nedir.html'),
(325, 'rotaract', 1, 'Rotaract’a katılmak için öğrenci olmak şart mı?', '["Evet","Yalnızca lisansüstü","Yalnızca üniversite birinci sınıf","Hayır"]'::jsonb, 3, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(326, 'rotaract', 2, 'Rotaract kulüplerinde başkan ne kadar süreyle görev yapar?', '["6 ay","3 yıl","1 yıl","Ömür boyu"]'::jsonb, 2, '/blog/rotaract-in-faydalari.html'),
(327, 'rotaract', 2, 'Rotaract kulüplerinde yönetim kurulu nasıl belirlenir?', '["Rotary atar","Üyeler arasından seçilir","Kurayla belirlenir","En yaşlı üyeler olur"]'::jsonb, 1, '/blog/rotaract-in-faydalari.html'),
(328, 'rotaract', 2, 'Rotaract’ta Rotary dönemi hangi tarihte başlar?', '["1 Temmuz","1 Ocak","13 Mart","1 Eylül"]'::jsonb, 0, '/blog/rotary-nasil-calisir.html'),
(329, 'rotaract', 2, 'Rotaract kulüpleri için 2022’de hangi ücret kaldırıldı?', '["Aylık aidat","Konvansiyon ücreti","Rozet ücreti","50 dolarlık kuruluş ücreti"]'::jsonb, 3, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(330, 'rotaract', 2, 'Bir bölgedeki Rotaract kulüplerini temsil eden kişiye ne denir?', '["Guvernör","Rotary başkanı","Bölge Rotaract Temsilcisi","Mütevelli"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(331, 'rotaract', 2, 'Rotaract Bölge 2430’un kulüpleri hangi ülkelerdedir?', '["Yalnızca Türkiye","Türkiye ve Azerbaycan","Türkiye ve Yunanistan","Türkiye ve Gürcistan"]'::jsonb, 1, '/blog/rotaract-nedir.html'),
(332, 'rotaract', 3, 'Rotaract Bölge 2430’da yaklaşık kaç Rotaract kulübü vardır?', '["50 civarı","10 civarı","150 civarı","500 civarı"]'::jsonb, 0, '/blog/rotaract-nedir.html'),
(333, 'rotaract', 2, 'Rotaract Bölge 2430’un internet sitesi hangisidir?', '["rotaract.com","rotaract2430.gov.tr","my.rotaract.org","2430rotaract.org"]'::jsonb, 3, '/blog/rotaract-nedir.html'),
(334, 'rotaract', 2, 'Rotary International’ın Rotaract’ı tanımladığı üç amaç hangileridir?', '["Para kazanmak, seyahat ve spor","Siyaset, ticaret ve reklam","Fikir alışverişi, liderlik gelişimi ve hizmet ederken eğlenmek","Sınav, diploma ve iş"]'::jsonb, 2, '/blog/rotaract-nedir.html'),
(335, 'rotaract', 1, 'Hangisi bir Rotaract kulübünün yaptığı işlerden biri DEĞİLDİR?', '["Toplum hizmeti projesi","Siyasi kampanya yürütmek","Farkındalık kampanyası","Bağış etkinliği"]'::jsonb, 1, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(336, 'rotaract', 2, 'Hangisi Rotaract’ın kazandırdığı becerilerden biridir?', '["Proje yönetimi","Pilotluk ehliyeti","Doktorluk diploması","Avukatlık ruhsatı"]'::jsonb, 0, '/blog/rotaract-in-faydalari.html'),
(337, 'rotaract', 2, 'Hangisi Rotaract’ın kazandırdığı becerilerden biridir?', '["Cerrahi beceri","Gemi kaptanlığı","Noterlik","Topluluk önünde konuşma"]'::jsonb, 3, '/blog/rotaract-in-faydalari.html'),
(338, 'rotaract', 1, 'Rotaract’ta yeni üye olunca ne takılır?', '["Madalya","Diploma","Kulüp rozeti","Kol bandı"]'::jsonb, 2, '/blog/rotary-sozlugu.html'),
(339, 'rotaract', 1, 'Rotaract kulübünün düzenli toplantısına ne denir?', '["Genel kurul","Mutat toplantı","Konvansiyon","Asamble"]'::jsonb, 1, '/blog/rotary-sozlugu.html'),
(340, 'rotaract', 2, 'Rotaract kulüpleri Rotary Vakfı’na bağış yapabilir mi?', '["Evet","Hayır","Yalnızca ABD’de","Yalnızca 30 yaş üstü üyeler"]'::jsonb, 0, '/blog/rotary-vakfi.html'),
(341, 'rotaract', 2, 'Rotaract’ta “sponsor kulüp” ne yapar?', '["Kulübü yönetir","Aidatları belirler","Üyeleri seçer","Rehberlik eder ve hizmette ortak olur"]'::jsonb, 3, '/blog/rotaract-nedir.html'),
(342, 'rotaract', 2, 'Dünya Rotaract Haftası’nı kim belirledi?', '["Birleşmiş Milletler","UNESCO","Rotary International Yönetim Kurulu","Bir Rotaract kulübü"]'::jsonb, 2, '/blog/dunya-rotaract-haftasi.html'),
(343, 'rotaract', 2, 'Dünya Rotaract Haftası’nda kulüpler genellikle ne yapar?', '["Seçim kampanyası","Hizmet projeleri ve tanıtım etkinlikleri","Spor ligi","Kapanış töreni"]'::jsonb, 1, '/blog/dunya-rotaract-haftasi.html'),
(344, 'rotaract', 2, 'İlk Rotaract kulübü ilk kurulduğunda kimler içindi?', '["Üniversite çağındaki gençler ve genç profesyoneller","Emekliler","İlkokul öğrencileri","Yalnızca öğretmenler"]'::jsonb, 0, '/blog/rotaract-nedir.html'),
(345, 'rotaract', 2, 'Interact kulüplerine kim mentorluk yapar?', '["Belediye","Okul müdürü","Bir Rotaract kulübü","Sponsor Rotary kulübü"]'::jsonb, 3, '/blog/interact-nedir.html'),
(346, 'rotaract', 2, 'Interact kulüplerinin yıllık iki projesinden biri neyi amaçlar?', '["Para kazanmayı","Sınav başarısını","Uluslararası anlayışı geliştirmeyi","Spor turnuvasını"]'::jsonb, 2, '/blog/interact-nedir.html'),
(347, 'rotaract', 2, 'Hangisi Interact’la ilgili bir Rotary etkinliğidir?', '["Dünya Kitap Fuarı","Dünya Interact Haftası","Olimpiyat Oyunları","Avrupa Müzik Yarışması"]'::jsonb, 1, '/blog/interact-nedir.html'),
(348, 'rotaract', 2, 'Hangisi Rotary’nin gençlik programlarından biri DEĞİLDİR?', '["Erasmus","Interact","RYLA","Rotary Gençlik Değişimi"]'::jsonb, 0, '/blog/rotary-sozlugu.html'),
(349, 'rotaract', 1, '18 yaşını dolduran bir Interactör hangi kulübe geçebilir?', '["Interact’ta kalmak zorundadır","Lions","Kiwanis","Rotaract"]'::jsonb, 3, '/blog/interact-nedir.html'),
(350, 'rotaract', 2, 'Rotaract kulüpleri projelerini kimlerle birlikte yapabilir?', '["Yalnızca kendi üyeleri","Yalnızca devlet","Rotary kulüpleri ve diğer Rotaract kulüpleri","Hiç kimseyle"]'::jsonb, 2, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(351, 'rotaract', 2, 'Rotaract’ta yönetim kurulu görevleri ne sıklıkla değişir?', '["Her ay","Her yıl","Beş yılda bir","Hiç değişmez"]'::jsonb, 1, '/blog/rotaract-in-faydalari.html'),
(352, 'rotaract', 2, 'Hangisi Rotaract’ta sık görülen bir proje fikridir?', '["Kan bağışı günü","Reklam ajansı kurmak","Borsa yatırımı","Siyasi miting"]'::jsonb, 0, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(353, 'rotaract', 2, 'Hangisi Rotaract’ta sık görülen bir proje fikridir?', '["Kumarhane gecesi","Emlak satışı","Seçim anketi","Ağaç dikimi ve atık toplama"]'::jsonb, 3, '/blog/rotaract-ne-is-yapar-proje-ornekleri.html'),
(354, 'rotaract', 1, 'Rotaract kulüpleri kâr amacı güder mi?', '["Evet, şirket gibi çalışır","Yalnızca yaz aylarında","Hayır, gönüllü hizmet kulübüdür","Yalnızca üyeler için"]'::jsonb, 2, '/blog/rotaract-nedir.html'),
(355, 'rotaract', 2, 'Rotaract kulüpleri hangi kurallara göre çalışır?', '["Yalnızca sponsorun isteğine","Kendi tüzüklerine ve Rotary kurallarına","Hiçbir kurala","Yalnızca okul kurallarına"]'::jsonb, 1, '/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html'),
(356, 'rotaract', 3, 'Rotaract’ın ilk kulübüne hangi Rotary kulübü sponsor oldu?', '["Charlotte North Rotary Kulübü","Chicago Rotary Kulübü","Londra Rotary Kulübü","Ankara Rotary Kulübü"]'::jsonb, 0, '/blog/rotaract-nedir.html'),
(357, 'rotaract', 2, 'Rotaractörler genellikle hangi büyük bölgesel etkinliklerde buluşur?', '["Olimpiyatlarda","Seçim sandıklarında","Futbol maçlarında","Bölge toplantıları ve konferanslarında"]'::jsonb, 3, '/blog/rotaract-in-faydalari.html'),
(358, 'rotaract', 2, 'Rotaract üyeliği özgeçmişte hangi deneyim olarak yer alabilir?', '["Askerlik","Yüksek lisans","Gönüllülük ve liderlik deneyimi","Tam zamanlı iş"]'::jsonb, 2, '/blog/rotaract-in-faydalari.html'),
(359, 'rotaract', 1, 'Rotary Bölge 2430’un merkezi hangi şehirdir?', '["İstanbul","Ankara","İzmir","Antalya"]'::jsonb, 1, null),
(360, 'rotaract', 2, '2026–27 döneminde Rotaract Bölge 2430’da kaç kulüp var?', '["53","23","83","153"]'::jsonb, 0, null),
(361, 'rotaract', 2, 'Rotaract Bölge 2430’un kulüpleri Türkiye’de kaç şehirde bulunur?', '["3","25","81","11"]'::jsonb, 3, null),
(362, 'rotaract', 1, 'Rotaract Bölge 2430’da en çok kulübün bulunduğu şehir hangisidir?', '["Antalya","Adana","Ankara","Eskişehir"]'::jsonb, 2, null),
(363, 'rotaract', 2, 'Ankara’da kaç Rotaract kulübü var?', '["5","19","9","39"]'::jsonb, 1, null),
(364, 'rotaract', 3, 'Ankara’dan sonra en çok Rotaract kulübünün bulunduğu il hangisidir?', '["Antalya","Konya","Kayseri","Hatay"]'::jsonb, 0, null),
(365, 'rotaract', 2, 'Rotaract Bölge 2430’un Türkiye dışındaki kulübü hangi şehirdedir?', '["Tiflis","Lefkoşa","Atina","Bakü"]'::jsonb, 3, null),
(366, 'rotaract', 3, 'Bakü’deki Rotaract kulübünün adı nedir?', '["Baku Flame","Baku Caspian","Baku Khazar","Baku Old City"]'::jsonb, 2, null),
(367, 'rotaract', 1, 'Bakü hangi ülkenin başkentidir?', '["Gürcistan","Azerbaycan","Kazakistan","Türkmenistan"]'::jsonb, 1, null),
(368, 'rotaract', 2, 'Rotaract Bölge 2430’daki kulüpler kaç gruba ayrılır?', '["11","3","7","20"]'::jsonb, 0, null),
(369, 'rotaract', 2, 'Bölge 2430’da kulüpler hangi ölçüte göre gruplara ayrılır?', '["Kuruluş yılı","Üye sayısı","Kura","Coğrafi yakınlık"]'::jsonb, 3, null),
(370, 'rotaract', 2, 'Bölgede her grubun sorumlusu kimdir?', '["Bir Rotary guvernörü","En eski kulübün başkanı","Bir BRT yardımcısı","Bölge saymanı"]'::jsonb, 2, null),
(371, 'rotaract', 2, 'Bölge Rotaract Temsilcisini (BRT) kim seçer?', '["Rotary International","Kulüpler","Bölge guvernörü","Sponsor Rotary kulübü"]'::jsonb, 1, null),
(372, 'rotaract', 1, 'BRT kısaltmasının açılımı nedir?', '["Bölge Rotaract Temsilcisi","Başkan Rotaract Temsilcisi","Bölge Rotary Toplantısı","Birlik Rotaract Takımı"]'::jsonb, 0, null),
(373, 'rotaract', 2, 'Ankara Anıttepe Rotaract bölgede hangi gruptadır?', '["3. grup","7. grup","11. grup","1. grup"]'::jsonb, 3, null),
(374, 'rotaract', 3, 'Baku Khazar Rotaract Kulübü bölgede hangi gruptadır?', '["1. grup","4. grup","8. grup","11. grup"]'::jsonb, 2, null),
(375, 'rotaract', 3, 'Eskişehir’deki Rotaract kulüpleri hangi gruptadır?', '["1. grup","11. grup","2. grup","7. grup"]'::jsonb, 1, null),
(376, 'rotaract', 3, 'Antalya’daki Rotaract kulüpleri hangi gruptadır?', '["7. grup","1. grup","4. grup","10. grup"]'::jsonb, 0, null),
(377, 'rotaract', 3, 'Mersin’deki Rotaract kulüpleri hangi gruptadır?', '["2. grup","7. grup","9. grup","4. grup"]'::jsonb, 3, null),
(378, 'rotaract', 3, 'Gaziantep’teki Rotaract kulüpleri hangi gruptadır?', '["3. grup","5-6. grup","9. grup","10. grup"]'::jsonb, 2, null),
(379, 'rotaract', 2, 'Bölge 2430’da kulüplerin en çok toplandığı gün hangisidir?', '["Pazartesi","Perşembe","Cumartesi","Pazar"]'::jsonb, 1, null),
(380, 'rotaract', 2, 'Hangi Rotaract kulübü toplantılarını çevrim içi (Zoom) yapar?', '["Anadolu Evrensel","Ankara Anıttepe","Ankara Ulus","Gazi"]'::jsonb, 0, null),
(381, 'rotaract', 2, '“Toros” Rotaract Kulübü hangi şehirdedir?', '["Adana","Antalya","Konya","Mersin"]'::jsonb, 3, null),
(382, 'rotaract', 2, '“Kızkalesi” Rotaract Kulübü hangi ildedir?', '["Antalya","Samsun","Mersin","Hatay"]'::jsonb, 2, null),
(383, 'rotaract', 2, '“İlkadım 1919” Rotaract Kulübü hangi şehirdedir?', '["Amasya","Samsun","Ankara","Eskişehir"]'::jsonb, 1, null),
(384, 'rotaract', 2, '“Yesemek” Rotaract Kulübü hangi şehirdedir?', '["Gaziantep","Adana","Mersin","Kayseri"]'::jsonb, 0, null),
(385, 'rotaract', 2, '“Aspendos” Rotaract Kulübü hangi şehirdedir?', '["Mersin","Adana","Konya","Antalya"]'::jsonb, 3, null),
(386, 'rotaract', 2, '“Yazılıkaya” Rotaract Kulübü hangi şehirdedir?', '["Ankara","Kayseri","Eskişehir","Samsun"]'::jsonb, 2, null),
(387, 'rotaract', 2, '“Yeşilırmak” Rotaract Kulübü hangi ildedir?', '["Samsun","Amasya","Eskişehir","Konya"]'::jsonb, 1, null),
(388, 'rotaract', 2, '“Çukurova” Rotaract Kulübü hangi şehirdedir?', '["Adana","Gaziantep","Hatay","Mersin"]'::jsonb, 0, null),
(389, 'rotaract', 2, '“Meram” Rotaract Kulübü hangi şehirdedir?', '["Kayseri","Eskişehir","Ankara","Konya"]'::jsonb, 3, null),
(390, 'rotaract', 2, 'Hatay’daki Rotaract kulübünün adı nedir?', '["İskenderun","Defne","Antakya","Samandağ"]'::jsonb, 2, null),
(391, 'rotaract', 2, 'Hangisi Gaziantep’teki Rotaract kulüplerinden biridir?', '["Kaleiçi","İpekyolu","Atakum","Yazılıkaya"]'::jsonb, 1, null),
(392, 'rotaract', 2, 'Hangisi Antalya’daki Rotaract kulüplerinden biridir?', '["Perge","Canik","Gordion","Alleben"]'::jsonb, 0, null),
(393, 'rotaract', 2, 'Hangisi Samsun’daki Rotaract kulüplerinden biridir?', '["Falez","Kavaklık","Tarsus","Atakum"]'::jsonb, 3, null),
(394, 'rotaract', 2, 'Hangisi Eskişehir’deki Rotaract kulüplerinden biridir?', '["Kocatepe","Seyhan","Gordion","Kaleiçi"]'::jsonb, 2, null),
(395, 'rotaract', 2, 'Hangisi Ankara’daki Rotaract kulüplerinden biridir?', '["Kaleiçi","Kavaklıdere","Atakum","Gordion"]'::jsonb, 1, null),
(396, 'rotaract', 2, 'Hangisi Ankara’daki Rotaract kulüplerinden biridir?', '["Ulus","Perge","Toros","Alleben"]'::jsonb, 0, null),
(397, 'rotaract', 2, 'Hangisi Mersin’deki Rotaract kulüplerinden biridir?', '["Alanya","Canik","Yesemek","Tarsus"]'::jsonb, 3, null),
(398, 'rotaract', 1, 'Rotaract Bölge Asamblesi’nin amacı nedir?', '["Dönemi kapatmak","Yeni kulüp kurmak","Yeni döneme hazırlanmak","Bağış toplamak"]'::jsonb, 2, null),
(399, 'rotaract', 2, 'Rotaract Bölge Asamblesi genellikle hangi ayda yapılır?', '["Temmuz","Mart","Ekim","Aralık"]'::jsonb, 1, null),
(400, 'rotaract', 1, 'Rotaract Bölge Konferansı dönemin hangi buluşmasıdır?', '["Kapanış buluşması","Açılış partisi","Kuruluş toplantısı","Seçim günü"]'::jsonb, 0, null),
(401, 'rotaract', 2, 'Rotaract Bölge Konferansı genellikle hangi ayda yapılır?', '["Ağustos","Kasım","Ocak","Mayıs"]'::jsonb, 3, null),
(402, 'rotaract', 2, 'Asamble kimlere görevleri için hazırlık sağlar?', '["Yalnızca yeni üyelere","Yalnızca Rotaryenlere","Başkan, sekreter, sayman ve komite başkanlarına","Yalnızca misafirlere"]'::jsonb, 2, null),
(403, 'rotaract', 3, '39. Rotaract Asamblesi’nin adı nedir?', '["Asamble Phoenix","Asamble Infinity","Asamble Horizon","Asamble Legacy"]'::jsonb, 1, null),
(404, 'rotaract', 3, 'Asamble Infinity’nin teması nedir?', '["Geçmişten geleceğe sınırsız etki","Birlikte daha güçlü","Kalıcı etki yarat","Geleceği bugün kur"]'::jsonb, 0, null),
(405, 'rotaract', 3, 'Asamble Infinity hangi şehirde yapılacak?', '["Ankara","Mersin","Eskişehir","Antalya"]'::jsonb, 3, null),
(406, 'rotaract', 3, 'Asamble Infinity’yi hangi kulüp düzenliyor?', '["Ankara Anıttepe Rotaract Kulübü","Mersin Rotaract Kulübü","Ankara Rotaract Kulübü","Antalya Rotaract Kulübü"]'::jsonb, 2, null),
(407, 'rotaract', 3, '38. Rotaract Konferansı’na hangi kulüp ev sahipliği yapıyor?', '["Ankara Rotaract Kulübü","Mersin Rotaract Kulübü","Adana Rotaract Kulübü","Samsun Rotaract Kulübü"]'::jsonb, 1, null),
(408, 'rotaract', 2, 'Bölge Konferansı’nda öne çıkan projelere ne olur?', '["Tanınır ve ödüllendirilir","Kapatılır","Başka bölgeye devredilir","Hiçbir şey olmaz"]'::jsonb, 0, null),
(409, 'rotaract', 2, 'Rotary Bölge 2420 hangi bölgeyi kapsar?', '["Ege ve Güney Marmara","İç Anadolu","Karadeniz","İstanbul, Trakya, Kocaeli ve Yalova"]'::jsonb, 3, null),
(410, 'rotaract', 2, 'Rotary Bölge 2440 hangi bölgeyi kapsar?', '["İstanbul ve Trakya","Doğu Anadolu","Ege ve Güney Marmara","Akdeniz"]'::jsonb, 2, null),
(411, 'rotaract', 2, 'Rotaract Bölge 2430’un Instagram hesabı hangisidir?', '["@rotaract2430tr","@2430rotaract","@rotaractturkiye","@bolge2430"]'::jsonb, 1, null),
(412, 'rotaract', 2, 'Rotary Bölge 2430’un internet sitesi hangisidir?', '["rotary2430.org.tr","rotary.com.tr","2430rotary.com","rotaryturkiye.org"]'::jsonb, 0, null),
(413, 'rotaract', 2, 'Bölge 2430’da Rotary kulüplerinin Rotaract ve Interact kulüplerine karşı rolü nedir?', '["Rakip","Denetçi şirket","Hiçbir rolü yok","Sponsor ve mentor"]'::jsonb, 3, null),
(414, 'rotaract', 2, 'Bölge sitesindeki “bu haftaki toplantılar” listesi nereden oluşturulur?', '["Instagram paylaşımlarından","Gazete ilanlarından","Kulüplerin My Rotary’deki kayıtlarından","Rastgele"]'::jsonb, 2, null),
(415, 'rotaract', 1, 'Şehrinde Rotaract kulübü olmayan biri ne yapabilir?', '["Hiçbir şey yapamaz","Bölge ekibine yazıp yeni kulüp kurabilir","Interact’a katılmak zorundadır","Başka bölgeye taşınmalıdır"]'::jsonb, 1, null),
(416, 'rotaract', 3, '2026–27 döneminde Bölge 2430’da Halkla İlişkiler ve Tanıtım’dan sorumlu BRT yardımcısı kimdir?', '["Can Kılıçaslan","Mert Toktaş","Alper Abacıgil","Batuhan Sönmez"]'::jsonb, 0, null),
(417, 'rotaract', 3, '2026–27 döneminde Bölge 2430’un saymanı kimdir?', '["Ekin Çoşkun","Neslihan Doğan","Mithat Şakar","Emre Kaan Kocaman"]'::jsonb, 3, null),
(418, 'rotaract', 3, 'Bölge 2430’un 1. grubundan sorumlu BRT yardımcısı kimdir?', '["Mert Üstek","Asya Büyükerk","Mert Toktaş","Serenay Karakoç"]'::jsonb, 2, null),
(419, 'rotaract', 3, '2027–28 döneminde Rotaract Bölge 2430’un Bölge Rotaract Temsilcisi kim olacak?', '["Alper Abacıgil","Mert Keleş","Mert Toktaş","Mert Üstek"]'::jsonb, 1, null),
(420, 'rotaract', 3, '2026–27 döneminin BRT’si Alper Abacıgil’den sonra görevi kim devralacak?', '["Mert Keleş","Mert Toktaş","Batuhan Sönmez","Emre Kaan Kocaman"]'::jsonb, 0, null),
(421, 'rotaract', 3, 'Asamble Infinity hangi dönemin BRT’sinin dönemine hazırlık asamblesidir?', '["Alper Abacıgil (2026–27)","Mert Toktaş (2027–28)","Can Kılıçaslan (2026–27)","Mert Keleş (2027–28)"]'::jsonb, 3, null),
(422, 'rotaract', 2, 'Bölge takviminde hangisi bir organizasyon türü DEĞİLDİR?', '["Parti","Etkinlik","Seçim","Proje"]'::jsonb, 2, null)
on conflict (id) do update set cat = excluded.cat, level = excluded.level, q = excluded.q, options = excluded.options, answer = excluded.answer,
  q_en = null, options_en = null, link = excluded.link, active = true;
delete from public.quiz_questions where id > 422;
-- <<< QUIZ v59

-- ============================================================
-- v61: Toplantı takvimi (Sekreter, Başkan, site sahibi panelden düzenler)
-- Saat ve yer toplantı başına tutulur; site "sıradaki toplantı"yı buradan okur.
-- ============================================================
alter table public.meetings add column if not exists start_time time not null default '19:30';
alter table public.meetings add column if not exists place text;

-- Herkese açık: başlamamış en yakın toplantılar (anasayfa kartı ve misafir başvuru formu)
create or replace function public.public_upcoming_meetings(p_limit int default 3)
returns table(date date, start_time text, place text, club_no int, term_no int, label text)
language sql stable security definer set search_path = public as $$
  select m.date, to_char(m.start_time, 'HH24:MI'), coalesce(nullif(btrim(m.place), ''), 'HybridHub'), m.club_no, m.term_no, m.label
  from public.meetings m
  where (m.date + m.start_time) > (now() at time zone 'Europe/Istanbul')
  order by m.date, m.start_time
  limit least(greatest(coalesce(p_limit, 3), 1), 10)
$$;
revoke execute on function public.public_upcoming_meetings(int) from public;
grant execute on function public.public_upcoming_meetings(int) to anon, authenticated;

-- ============================================================
-- v62: Gelecek dönem planı: yapılacaklar, özel günler, proje fikirleri, parti planı
-- Yalnızca planlayıcı (asbaşkan ve site sahibi) okur ve yazar. İçerik depoda tutulmaz.
-- projects.plan_meta: { end, alt:[{d,e}], ay:"YYYY-MM", soru, parti }
-- ============================================================
alter table public.projects add column if not exists plan_meta jsonb;
create table if not exists public.term_plan_items (
  id         uuid primary key default gen_random_uuid(),
  term_id    uuid not null references public.terms(id) on delete cascade,
  kind       text not null check (kind in ('gorev','gun','fikir','parti')),
  grp        text,
  title      text not null check (char_length(title) between 1 and 300),
  note       text,
  d1         date,
  d2         date,
  done       boolean not null default false,
  status     text not null default '',
  data       jsonb not null default '{}'::jsonb,
  sort       int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.term_plan_items add column if not exists created_at timestamptz not null default now();
create unique index if not exists term_plan_items_parti_idx on public.term_plan_items (term_id) where kind = 'parti';
create index if not exists term_plan_items_idx on public.term_plan_items (term_id, kind, sort);
alter table public.term_plan_items enable row level security;
drop policy if exists term_plan_items_planner on public.term_plan_items;
create policy term_plan_items_planner on public.term_plan_items for all to authenticated
  using (public.is_planner()) with check (public.is_planner());
revoke all on public.term_plan_items from anon;
grant select, insert, update, delete on public.term_plan_items to authenticated;

-- ============================================================
-- v63: Onur üyesi: panele girer, resmî üye sayılmaz; aidat ve yoklama işlenmez
-- ============================================================
alter table public.profiles add column if not exists honorary boolean not null default false;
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
    new.honorary         := old.honorary;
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
  new.honorary         := old.honorary;
  new.email            := old.email;
  new.id               := old.id;
  new.created_at       := old.created_at;
  new.joined_at        := old.joined_at;
  new.hide_roles       := old.hide_roles;
  new.start_meeting_id := old.start_meeting_id;
  return new;
end;
$$;
-- Onur üyesine aidat yazılmaz (toplu eklemede satırı sessizce atlanır)
create or replace function public.skip_honorary_charge()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles p where p.id = new.member_id and p.honorary) then return null; end if;
  return new;
end $$;
revoke all on function public.skip_honorary_charge() from public, anon, authenticated;
drop trigger if exists charges_skip_honorary on public.charges;
create trigger charges_skip_honorary before insert on public.charges
  for each row execute function public.skip_honorary_charge();
