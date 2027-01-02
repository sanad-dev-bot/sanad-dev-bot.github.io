-- شغّل الملف ده مرة واحدة في Supabase: SQL Editor > New query > الصق > Run
-- جدول البروفايلات: اليوزر، Gmail اختياري، والدور (user/admin)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  gmail text,
  role text not null default 'user' check (role in ('user','admin')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- دالة: هل المستخدم الحالي أدمن؟ (security definer عشان ما يحصلش تكرار في السياسات)
create or replace function public.is_admin()
returns boolean language sql security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- كل مستخدم يشوف بروفايله بس، والأدمن يشوف الكل
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select using (id = auth.uid() or public.is_admin());

-- المستخدم يعمل بروفايله بنفسه وقت التسجيل (دور user بس)
drop policy if exists "profiles_insert" on public.profiles;
create policy "profiles_insert" on public.profiles
  for insert with check (id = auth.uid() and role = 'user');

-- المستخدم يعدل بروفايله، والأدمن يعدل أي بروفايل
drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_update" on public.profiles
  for update using (id = auth.uid() or public.is_admin());

-- منع أي مستخدم عادي يرفع نفسه لأدمن
create or replace function public.prevent_role_escalation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role <> old.role and not public.is_admin() then
    raise exception 'تغيير الدور مسموح للأدمن بس';
  end if;
  return new;
end; $$;

drop trigger if exists trg_prevent_role_escalation on public.profiles;
create trigger trg_prevent_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_role_escalation();

-- ============================================================
-- تخلي محمد أدمن (بعد ما يعمل حسابه من الموقع مرة):
-- شيل علامات التعليق من السطر اللي تحت وبدّل اليوزر بيوزر محمد:
-- update public.profiles set role = 'admin' where username = 'PUT_MOHAMED_USERNAME_HERE';
-- ============================================================
