-- Fu Jen Housing · final-project upgrade (Dec 2026)
-- Super Admin + Administrator applications (pending → approved/rejected), district-scoped Administrators,
-- stronger passwords, bilingual listing content (EN / 中文) and audit trail with before/after values.
-- Idempotent: safe to run again in the Supabase SQL Editor.

-- 1. Columns -------------------------------------------------------------------------------------
alter table public.profiles add column if not exists admin_status text not null default 'none';
alter table public.profiles add column if not exists admin_districts text[] not null default '{}';
alter table public.profiles add column if not exists admin_reason text;
alter table public.profiles add column if not exists admin_applied_at timestamptz;
alter table public.profiles drop constraint if exists profiles_admin_status_check;
alter table public.profiles add constraint profiles_admin_status_check check (admin_status in ('none','pending','approved','rejected'));
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('student','landlord','applicant','admin','super_admin'));
alter table public.listings add column if not exists title_zh text;
alter table public.listings add column if not exists description_zh text;
alter table public.activity_log add column if not exists before_data jsonb;
alter table public.activity_log add column if not exists after_data jsonb;

-- 2. Helper functions ----------------------------------------------------------------------------
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select role in ('admin','super_admin') and is_active from public.profiles where id = (select auth.uid())), false) $$;
create or replace function public.is_super_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select role = 'super_admin' and is_active from public.profiles where id = (select auth.uid())), false) $$;
-- Administrator scope = assigned districts; Super Admin scope = all
create or replace function public.in_scope(p_district text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select is_active and (role = 'super_admin' or (role = 'admin' and p_district = any(admin_districts)))
                   from public.profiles where id = (select auth.uid())), false) $$;

drop function if exists public.log_activity(text, text, text);
create or replace function public.log_activity(p_action text, p_target text, p_details text, p_before jsonb default null, p_after jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.activity_log(actor_id, actor_name, action, target, details, before_data, after_data)
  values ((select auth.uid()), coalesce((select full_name from public.profiles where id = (select auth.uid())), 'System'), p_action, p_target, p_details, p_before, p_after);
end $$;

create or replace function public.notify_admins(p_district text, p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications(user_id, title, body, link)
  select id, p_title, p_body, p_link from public.profiles
  where is_active and (role = 'super_admin' or (role = 'admin' and (p_district is null or p_district = any(admin_districts)))) $$;

-- 3. Registration: strong passwords + optional Administrator application ---------------------------
create or replace function public.register_user(p_email text, p_password text, p_full_name text, p_role text, p_phone text default null, p_nationality text default null, p_reason text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := gen_random_uuid(); em text := lower(trim(p_email));
begin
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please enter a valid email.'; end if;
  if length(coalesce(p_password,'')) < 8 or p_password !~ '[A-Z]' or p_password !~ '[a-z]' or p_password !~ '[0-9]' then
    raise exception 'Password must have at least 8 characters, an uppercase letter, a lowercase letter and a number.'; end if;
  if length(trim(coalesce(p_full_name,''))) < 2 then raise exception 'Please enter your full name.'; end if;
  if p_role not in ('student','landlord','applicant') then raise exception 'Invalid role.'; end if;
  if p_role = 'applicant' and length(trim(coalesce(p_reason,''))) < 10 then raise exception 'Please explain why you need Administrator access (at least 10 characters).'; end if;
  if exists (select 1 from auth.users where lower(email) = em) then raise exception 'This email is already registered. Try logging in.'; end if;
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,
     confirmation_token,recovery_token,email_change_token_new,email_change,email_change_token_current,phone_change,phone_change_token,reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000',uid,'authenticated','authenticated',em,extensions.crypt(p_password,extensions.gen_salt('bf')),now(),
     '{"provider":"email","providers":["email"]}',
     jsonb_build_object('full_name',trim(p_full_name),'role',p_role,'phone',nullif(trim(p_phone),''),'nationality',nullif(trim(p_nationality),''),'reason',nullif(trim(p_reason),'')),now(),now(),
     '','','','','','','','');
  insert into auth.identities(id,provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
  values (gen_random_uuid(),uid::text,uid,jsonb_build_object('sub',uid::text,'email',em,'email_verified',true),'email',now(),now(),now());
  return uid;
end $$;
drop function if exists public.register_user(text, text, text, text, text, text);

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare r text := coalesce(new.raw_user_meta_data->>'role','student');
begin
  if r not in ('student','landlord','applicant') then r := 'student'; end if;
  insert into public.profiles(id,email,full_name,role,phone,nationality,admin_status,admin_reason,admin_applied_at)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), r,
          new.raw_user_meta_data->>'phone', new.raw_user_meta_data->>'nationality',
          case when r = 'applicant' then 'pending' else 'none' end,
          case when r = 'applicant' then new.raw_user_meta_data->>'reason' end,
          case when r = 'applicant' then now() end);
  return new;
end $$;

-- Existing users can also apply from "My profile"
create or replace function public.apply_for_admin(p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles;
begin
  select * into me from public.profiles where id = (select auth.uid());
  if me.id is null or not me.is_active then raise exception 'Please log in first.'; end if;
  if me.role in ('admin','super_admin') then raise exception 'You already have back-office access.'; end if;
  if me.admin_status = 'pending' then raise exception 'Your application is already pending.'; end if;
  if length(trim(coalesce(p_reason,''))) < 10 then raise exception 'Please explain why you need Administrator access (at least 10 characters).'; end if;
  perform set_config('app.sys','1',true);
  update public.profiles set admin_status = 'pending', admin_reason = trim(p_reason), admin_applied_at = now() where id = me.id;
  perform set_config('app.sys','',true);
  perform public.log_activity('admin.applied', me.email, trim(p_reason), jsonb_build_object('admin_status', me.admin_status), jsonb_build_object('admin_status','pending'));
  perform public.notify_admins('__super_only__', 'New Administrator application', me.full_name || ' applied for Administrator access', '#/admin/applications');
end $$;

-- 4. Profile guard: only Super Admin changes roles / scopes; nobody elevates themselves --------------
create or replace function public.protect_profile() returns trigger language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if coalesce(current_setting('app.sys',true),'') = '1' then return new; end if;
  new.email := old.email; new.created_at := old.created_at;
  if public.is_super_admin() then
    if old.id = me and (new.role is distinct from old.role or new.is_active is distinct from old.is_active) then
      raise exception 'You cannot change your own role or suspend yourself.'; end if;
    if old.role = 'super_admin' and new.role is distinct from old.role then raise exception 'A Super Admin cannot be demoted here.'; end if;
    if new.role = 'super_admin' and old.role <> 'super_admin' then raise exception 'Super Admin can only be assigned by the system owner.'; end if;
    if new.role = 'admin' and old.role <> 'admin' then
      new.admin_status := 'approved';
      if coalesce(cardinality(new.admin_districts),0) = 0 then new.admin_districts := array['Xinzhuang']; end if;
    end if;
    if new.role = 'applicant' and old.role <> 'applicant' then raise exception 'Use the Administrator applications page.'; end if;
    if old.role = 'admin' and new.role <> 'admin' then new.admin_districts := '{}'; new.admin_status := 'none'; end if;
  else
    new.role := old.role; new.admin_status := old.admin_status; new.admin_districts := old.admin_districts;
    new.admin_reason := old.admin_reason; new.admin_applied_at := old.admin_applied_at;
    if not public.is_admin() or old.id = me then new.is_active := old.is_active; new.landlord_verified := old.landlord_verified; end if;
  end if;
  return new;
end $$;

create or replace function public.profile_events() returns trigger language plpgsql security definer set search_path = '' as $$
declare b jsonb := '{}'; a jsonb := '{}';
begin
  if coalesce(current_setting('app.sys',true),'') = '1' then return null; end if;
  if tg_op = 'INSERT' then
    insert into public.activity_log(actor_id, actor_name, action, target, details, after_data)
    values (new.id, new.full_name, case when new.role = 'applicant' then 'admin.applied' else 'user.registered' end, new.email, new.role,
            jsonb_build_object('role', new.role, 'admin_status', new.admin_status));
    if new.role = 'applicant' then perform public.notify_admins('__super_only__', 'New Administrator application', new.full_name || ' applied for Administrator access', '#/admin/applications'); end if;
    return null;
  end if;
  if new.role is distinct from old.role then b := b || jsonb_build_object('role', old.role); a := a || jsonb_build_object('role', new.role); end if;
  if new.is_active is distinct from old.is_active then b := b || jsonb_build_object('is_active', old.is_active); a := a || jsonb_build_object('is_active', new.is_active); end if;
  if new.landlord_verified is distinct from old.landlord_verified then b := b || jsonb_build_object('landlord_verified', old.landlord_verified); a := a || jsonb_build_object('landlord_verified', new.landlord_verified); end if;
  if new.admin_status is distinct from old.admin_status then b := b || jsonb_build_object('admin_status', old.admin_status); a := a || jsonb_build_object('admin_status', new.admin_status); end if;
  if new.admin_districts is distinct from old.admin_districts then b := b || jsonb_build_object('admin_districts', old.admin_districts); a := a || jsonb_build_object('admin_districts', new.admin_districts); end if;
  if a = '{}'::jsonb then return null; end if;
  if new.admin_status is distinct from old.admin_status and new.admin_status in ('approved','rejected') then
    perform public.log_activity('admin.' || new.admin_status, new.email, new.full_name, b, a);
    perform public.notify(new.id, case when new.admin_status = 'approved' then 'Administrator access approved ✅' else 'Administrator application rejected' end,
      case when new.admin_status = 'approved' then 'You can now open the Back office for: ' || array_to_string(new.admin_districts, ', ') else 'Contact the Super Admin for details.' end,
      case when new.admin_status = 'approved' then '#/admin' else '#/account' end);
  else
    perform public.log_activity('user.updated', new.email, new.full_name, b, a);
  end if;
  if new.landlord_verified and not old.landlord_verified then
    perform public.notify(new.id, 'You are a verified landlord', 'Your listings now show a verified badge.', '#/landlord');
  end if;
  return null;
end $$;

-- notify_admins('__super_only__', ...) reaches only Super Admins (no district is named like that)

-- 5. Listings: Chinese fields go back to review when edited; audit diff; scoped notifications ---------
create or replace function public.listing_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('app.sys',true),'') = '1' then return new; end if;
  new.updated_at := now();
  if tg_op = 'INSERT' then
    if not public.is_admin() or new.landlord_id is null then new.landlord_id := (select auth.uid()); end if;
    select full_name, landlord_verified into new.landlord_name, new.landlord_verified from public.profiles where id = new.landlord_id;
    if not public.is_admin() then new.status := 'pending'; new.admin_note := null; new.views := 0; end if;
  else
    new.landlord_id := old.landlord_id; new.created_at := old.created_at;
    if not public.is_admin() then
      new.reviewed_at := old.reviewed_at; new.reviewed_by := old.reviewed_by; new.admin_note := old.admin_note;
      new.views := old.views; new.landlord_verified := old.landlord_verified; new.landlord_name := old.landlord_name;
      if new.status = 'archived' then null;
      elsif (new.title, new.description, new.title_zh, new.description_zh, new.price, new.photos, new.address, new.type) is distinct from
            (old.title, old.description, old.title_zh, old.description_zh, old.price, old.photos, old.address, old.type)
         or old.status in ('archived','rejected') then new.status := 'pending';
      else new.status := old.status;
      end if;
    elsif new.status is distinct from old.status and new.status in ('approved','rejected') then
      new.reviewed_at := now(); new.reviewed_by := (select auth.uid());
    end if;
  end if;
  return new;
end $$;

create or replace function public.listing_events() returns trigger language plpgsql security definer set search_path = '' as $$
declare b jsonb := '{}'; a jsonb := '{}'; f text;
begin
  if coalesce(current_setting('app.sys',true),'') = '1' then return null; end if;
  if tg_op = 'INSERT' then
    perform public.log_activity('listing.created', 'Listing #'||new.id, new.title, null, jsonb_build_object('title', new.title, 'price', new.price, 'district', new.district, 'status', new.status));
    perform public.notify_admins(new.district, 'New listing to review', new.title, '#/admin/moderation');
    return null;
  end if;
  foreach f in array array['title','title_zh','description','description_zh','price','deposit','district','address','type','status','admin_note','photos'] loop
    if (to_jsonb(old)->f) is distinct from (to_jsonb(new)->f) then
      b := b || jsonb_build_object(f, to_jsonb(old)->f); a := a || jsonb_build_object(f, to_jsonb(new)->f);
    end if;
  end loop;
  if a = '{}'::jsonb then return null; end if;
  if new.status is distinct from old.status then
    perform public.log_activity('listing.'||new.status, 'Listing #'||new.id, coalesce(new.admin_note, new.title), b, a);
    if new.status = 'approved' then
      perform public.notify(new.landlord_id, 'Your listing is live 🎉', new.title||' was approved and is now visible to students.', '#/listing/'||new.id);
    elsif new.status = 'rejected' then
      perform public.notify(new.landlord_id, 'Listing needs changes', new.title||': '||coalesce(new.admin_note,'see admin note'), '#/landlord/listings');
    elsif new.status = 'pending' and old.status <> 'pending' then
      perform public.notify_admins(new.district, 'Listing re-submitted for review', new.title, '#/admin/moderation');
    end if;
  else
    perform public.log_activity('listing.updated', 'Listing #'||new.id, new.title, b, a);
  end if;
  return null;
end $$;

create or replace function public.viewing_events() returns trigger language plpgsql security definer set search_path = '' as $$
declare t text; sname text;
begin
  if coalesce(current_setting('app.sys',true),'') = '1' then return null; end if;
  select title into t from public.listings where id = new.listing_id;
  select full_name into sname from public.profiles where id = new.student_id;
  if tg_op = 'INSERT' then
    perform public.log_activity('viewing.requested', 'Listing #'||new.listing_id, sname||' → '||t, null, jsonb_build_object('status', new.status, 'preferred_at', new.preferred_at));
    perform public.notify(new.landlord_id, 'New viewing request', sname||' wants to visit "'||t||'"', '#/landlord/requests');
  elsif new.status is distinct from old.status then
    perform public.log_activity('viewing.'||new.status, 'Viewing #'||new.id, t, jsonb_build_object('status', old.status), jsonb_build_object('status', new.status, 'landlord_reply', new.landlord_reply));
    if new.status in ('accepted','declined','completed') then
      perform public.notify(new.student_id,
        case new.status when 'accepted' then 'Viewing confirmed ✅' when 'declined' then 'Viewing declined' else 'Viewing completed' end,
        '"'||t||'"'||coalesce(' — '||new.landlord_reply,''), '#/student/requests');
    elsif new.status = 'cancelled' then
      perform public.notify(new.landlord_id, 'Viewing cancelled', sname||' cancelled the visit to "'||t||'"', '#/landlord/requests');
    end if;
  end if;
  return null;
end $$;

-- 6. Row Level Security: Administrator = assigned districts, Super Admin = all -----------------------
drop policy if exists listings_select on public.listings;
create policy listings_select on public.listings for select using (status = 'approved' or landlord_id = (select auth.uid()) or public.in_scope(district));
drop policy if exists listings_update on public.listings;
create policy listings_update on public.listings for update using (landlord_id = (select auth.uid()) or public.in_scope(district));
drop policy if exists listings_delete on public.listings;
create policy listings_delete on public.listings for delete using (landlord_id = (select auth.uid()) or public.in_scope(district));
drop policy if exists listings_insert on public.listings;
create policy listings_insert on public.listings for insert with check ((select public.my_role()) in ('landlord','admin','super_admin'));

drop policy if exists viewings_select on public.viewings;
create policy viewings_select on public.viewings for select using (student_id = (select auth.uid()) or landlord_id = (select auth.uid())
  or exists (select 1 from public.listings l where l.id = listing_id and public.in_scope(l.district)));
drop policy if exists viewings_update on public.viewings;
create policy viewings_update on public.viewings for update using (student_id = (select auth.uid()) or landlord_id = (select auth.uid())
  or exists (select 1 from public.listings l where l.id = listing_id and public.in_scope(l.district)));
drop policy if exists viewings_insert on public.viewings;
create policy viewings_insert on public.viewings for insert with check ((select public.my_role()) in ('student','admin','super_admin'));

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select using (
  id = (select auth.uid()) or (select public.is_super_admin())
  or ((select public.is_admin()) and role in ('student','landlord'))
  or exists (select 1 from public.viewings v where (v.landlord_id = (select auth.uid()) and v.student_id = profiles.id)
             or (v.student_id = (select auth.uid()) and v.landlord_id = profiles.id and v.status in ('accepted','completed'))));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update using (
  id = (select auth.uid()) or (select public.is_super_admin()) or ((select public.is_admin()) and role in ('student','landlord')));

drop policy if exists activity_select on public.activity_log;
create policy activity_select on public.activity_log for select using ((select public.is_super_admin()) or actor_id = (select auth.uid()));

drop policy if exists "photos upload own folder" on storage.objects;
create policy "photos upload own folder" on storage.objects for insert with check (bucket_id = 'listing-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.my_role()) in ('landlord','admin','super_admin'));

grant execute on function public.apply_for_admin(text) to authenticated;
grant execute on function public.register_user(text, text, text, text, text, text, text) to anon, authenticated;
