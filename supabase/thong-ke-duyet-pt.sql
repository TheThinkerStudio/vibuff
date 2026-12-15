-- ĐÃ CHẠY trên Supabase vitalfit-neon ngày 15/12/2026 (migration vitalfit_home_stats_pt_review), không cần chạy lại.
-- Thêm hồ sơ PT vào đơn đăng ký, hàm duyệt PT và hàm thống kê cho trang Quản lý.

alter table public.partner_requests
  add column if not exists specialty text check (char_length(specialty) <= 120),
  add column if not exists experience_years int check (experience_years between 0 and 60),
  add column if not exists certificate text check (char_length(certificate) <= 300),
  add column if not exists contact_url text check (char_length(contact_url) <= 300),
  add column if not exists trainer_id uuid references public.partner_trainers(id) on delete set null;
alter table public.partner_requests drop constraint if exists partner_requests_status_check;
alter table public.partner_requests add constraint partner_requests_status_check
  check (status in ('new','contacted','done','approved','rejected'));
create index if not exists partner_requests_trainer_id_idx on public.partner_requests(trainer_id);

-- Nhận PT: tạo hồ sơ PT (hiện trên trang chủ) từ đơn đăng ký, đánh dấu đơn đã nhận.
create or replace function public.approve_pt_request(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare r public.partner_requests; tid uuid;
begin
  if not public.is_app_admin() then raise exception 'Không có quyền'; end if;
  select * into r from public.partner_requests where id = p_id for update;
  if not found or r.kind <> 'pt' then raise exception 'Không tìm thấy đơn đăng ký PT'; end if;
  if r.trainer_id is not null then return r.trainer_id; end if;
  insert into public.partner_trainers(name, specialty, experience_years, contact_url, bio, is_active)
  values (r.name, r.specialty, r.experience_years,
          case when r.contact_url ~* '^https?://' then r.contact_url end,
          nullif(concat_ws(' · ', nullif(r.certificate,''), nullif(r.area,'')), ''), true)
  returning id into tid;
  update public.partner_requests set status = 'approved', trainer_id = tid where id = p_id;
  return tid;
end $$;
revoke all on function public.approve_pt_request(uuid) from public, anon;
grant execute on function public.approve_pt_request(uuid) to authenticated;

-- Thống kê cho trang Quản lý: tổng và theo tháng (6 tháng gần nhất).
create or replace function public.admin_stats() returns json
language plpgsql stable security definer set search_path = public as $$
declare res json;
begin
  if not public.is_app_admin() then raise exception 'Không có quyền'; end if;
  with months as (
    select generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month')::date m
  )
  select json_build_object(
    'totals', json_build_object(
      'users', (select count(*) from profiles),
      'active_users_30d', (select count(distinct user_id) from workout_entries where logged_on >= current_date - 30),
      'workouts', (select count(*) from workout_entries),
      'orders', (select count(*) from shop_orders where status <> 'cancelled'),
      'revenue', (select coalesce(sum(total),0) from shop_orders where status = 'done'),
      'pending_orders', (select count(*) from shop_orders where status in ('new','confirmed','shipping')),
      'gyms', (select count(*) from partner_gyms where is_active),
      'trainers', (select count(*) from partner_trainers where is_active),
      'products', (select count(*) from shop_products where is_active),
      'requests_new', (select count(*) from partner_requests where status = 'new'),
      'pt_pending', (select count(*) from partner_requests where kind = 'pt' and status in ('new','contacted'))
    ),
    'monthly', (select json_agg(json_build_object(
      'month', to_char(m, 'MM/YYYY'),
      'users', (select count(*) from profiles where date_trunc('month', created_at)::date = m),
      'active_users', (select count(distinct user_id) from workout_entries where date_trunc('month', logged_on)::date = m),
      'workouts', (select count(*) from workout_entries where date_trunc('month', logged_on)::date = m),
      'orders', (select count(*) from shop_orders where status <> 'cancelled' and date_trunc('month', created_at)::date = m),
      'revenue', (select coalesce(sum(total),0) from shop_orders where status <> 'cancelled' and date_trunc('month', created_at)::date = m),
      'requests', (select count(*) from partner_requests where date_trunc('month', created_at)::date = m)
    ) order by m) from months)
  ) into res;
  return res;
end $$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;
