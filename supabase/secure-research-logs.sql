-- إغلاق سجل البحوث research_logs وحماية لوحة الإدارة بكلمة سر محفوظة مشفّرة في قاعدة البيانات.
--
-- الاستعمال: Supabase ➔ مشروعك ➔ SQL Editor ➔ الصق الملف كله،
-- غيّر كلمة السر في السطر المشار إليه أدناه (12 حرفًا على الأقل)، ثم اضغط Run.
-- لا تحفظ كلمة السر الحقيقية في هذا الملف داخل المستودع.
-- لتغيير كلمة السر لاحقًا: أعد تشغيل الملف بكلمة جديدة. لا يحذف أي سجل موجود.

begin;

create extension if not exists pgcrypto with schema extensions;

-- 1) مكان خاص لا يصل إليه الموقع ولا الزوار
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.admin_access (
  id boolean primary key default true check (id),
  password_hash text not null
);
alter table private.admin_access enable row level security;
revoke all on private.admin_access from public, anon, authenticated;

do $$
declare
  new_password text := 'ضع كلمة السر هنا'; -- <<< غيّر هذا السطر
begin
  if new_password = 'ضع' || ' كلمة السر هنا' then
    raise exception 'لم تكتب كلمة السر بعد. غيّر السطر المشار إليه ثم أعد التشغيل.';
  end if;
  if length(new_password) < 12 or octet_length(new_password) > 72 then
    raise exception 'اختر كلمة سر من 12 حرفًا على الأقل، ولا تتجاوز 72 حرفًا لاتينيًا (36 حرفًا عربيًا).';
  end if;
  insert into private.admin_access (id, password_hash)
  values (true, extensions.crypt(new_password, extensions.gen_salt('bf', 10)))
  on conflict (id) do update set password_hash = excluded.password_hash;
end $$;

-- 2) إغلاق الجدول: حذف كل السياسات القديمة، ثم السماح بالإضافة فقط
alter table public.research_logs enable row level security;

do $$
declare
  p record;
begin
  for p in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'research_logs'
  loop
    execute format('drop policy %I on public.research_logs', p.policyname);
  end loop;
end $$;

revoke all on public.research_logs from public, anon, authenticated;
grant insert on public.research_logs to anon, authenticated;

create policy "Insert known events only" on public.research_logs
  for insert to anon, authenticated
  with check (
    event_type in (
      'visit', 'generate', 'export_pdf', 'export_word', 'export_pptx',
      'download_apk', 'study_lesson', 'study_generate'
    )
  );

-- تقصير النصوص الطويلة وضبط الأرقام والتاريخ قبل الحفظ
create or replace function private.clean_research_log()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.topic := left(new.topic, 300);
  new.university := left(new.university, 200);
  new.device := left(new.device, 20);
  new.pages_count := least(greatest(coalesce(new.pages_count, 0), 0), 1000);
  new.created_at := now();
  return new;
end $$;

drop trigger if exists clean_research_log on public.research_logs;
create trigger clean_research_log
  before insert on public.research_logs
  for each row execute function private.clean_research_log();

-- 3) الطريق الوحيد للقراءة: دالة تتحقق من كلمة السر أولًا
create or replace function public.admin_research_stats(p_password text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved text;
begin
  select password_hash into saved from private.admin_access;
  if saved is null or p_password is null or octet_length(p_password) > 72
     or extensions.crypt(p_password, saved) is distinct from saved then
    return jsonb_build_object('ok', false);
  end if;

  return jsonb_build_object(
    'ok', true,
    'events', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.created_at desc)
      from (
        select id, event_type, topic, pages_count, university, device, created_at
        from public.research_logs
        -- السجلات القديمة ذات الساعة المتقدمة تأتي أخيرًا حتى لا تحجب الجديدة
        order by (created_at > now() + interval '90 seconds'), created_at desc
        limit 500
      ) r
    ), '[]'::jsonb),
    'counts', coalesce((
      select jsonb_object_agg(event_type, n)
      from (select event_type, count(*) as n from public.research_logs group by event_type) t
    ), '{}'::jsonb),
    'devices', coalesce((
      select jsonb_object_agg(device, n)
      from (
        select device, count(*) as n from public.research_logs
        where device is not null group by device
      ) t
    ), '{}'::jsonb)
  );
end $$;

revoke all on function public.admin_research_stats(text) from public;
grant execute on function public.admin_research_stats(text) to anon, authenticated;

commit;

-- إعلام واجهة Supabase بالدالة الجديدة فورًا
notify pgrst, 'reload schema';
