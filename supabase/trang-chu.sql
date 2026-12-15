-- VitalFit trang chủ: phòng tập, PT, đăng ký liên kết, cửa hàng.
-- Chỉ THÊM bảng mới, không đụng tới bảng của app lịch tập.
-- ĐÃ CHẠY trên Supabase vitalfit-neon ngày 15/12/2026, không cần chạy lại.
-- Quyền quản trị dùng lại hàm public.is_app_admin() và bảng app_admins sẵn có.

create table if not exists public.partner_gyms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  area text,
  address text,
  phone text,
  map_url text,
  image_url text,
  perks text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.partner_trainers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  specialty text,
  gym_id uuid references public.partner_gyms(id) on delete set null,
  experience_years int,
  contact_url text,
  image_url text,
  bio text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.partner_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('gym','pt','gymer')),
  name text not null check (char_length(name) between 1 and 120),
  phone text not null check (char_length(phone) between 6 and 30),
  area text check (char_length(area) <= 120),
  message text check (char_length(message) <= 1000),
  status text not null default 'new' check (status in ('new','contacted','done')),
  created_at timestamptz not null default now()
);

create table if not exists public.shop_products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text,
  description text,
  price int not null check (price >= 0),
  sale_price int check (sale_price >= 0),
  image_url text,
  stock int,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.shop_orders (
  id uuid primary key default gen_random_uuid(),
  code text not null default upper(substr(md5(random()::text), 1, 6)),
  customer_name text not null check (char_length(customer_name) between 1 and 120),
  phone text not null check (char_length(phone) between 6 and 30),
  address text not null check (char_length(address) between 3 and 400),
  note text check (char_length(note) <= 600),
  payment text not null default 'cod' check (payment in ('cod','bank')),
  items jsonb not null default '[]',
  total int not null default 0,
  status text not null default 'new' check (status in ('new','confirmed','shipping','done','cancelled')),
  created_at timestamptz not null default now()
);

create index if not exists partner_trainers_gym_id_idx on public.partner_trainers(gym_id);

alter table public.partner_gyms enable row level security;
alter table public.partner_trainers enable row level security;
alter table public.partner_requests enable row level security;
alter table public.shop_products enable row level security;
alter table public.shop_orders enable row level security;

-- Ai cũng xem được phòng tập, PT, sản phẩm đang bật. Admin xem và sửa tất cả.
create policy gyms_public_read on public.partner_gyms for select using (is_active or (select public.is_app_admin()));
create policy gyms_admin_insert on public.partner_gyms for insert with check ((select public.is_app_admin()));
create policy gyms_admin_update on public.partner_gyms for update using ((select public.is_app_admin()));
create policy gyms_admin_delete on public.partner_gyms for delete using ((select public.is_app_admin()));
create policy trainers_public_read on public.partner_trainers for select using (is_active or (select public.is_app_admin()));
create policy trainers_admin_insert on public.partner_trainers for insert with check ((select public.is_app_admin()));
create policy trainers_admin_update on public.partner_trainers for update using ((select public.is_app_admin()));
create policy trainers_admin_delete on public.partner_trainers for delete using ((select public.is_app_admin()));
create policy products_public_read on public.shop_products for select using (is_active or (select public.is_app_admin()));
create policy products_admin_insert on public.shop_products for insert with check ((select public.is_app_admin()));
create policy products_admin_update on public.shop_products for update using ((select public.is_app_admin()));
create policy products_admin_delete on public.shop_products for delete using ((select public.is_app_admin()));

-- Khách gửi đăng ký liên kết: chỉ được thêm, chỉ admin xem/sửa.
create policy requests_public_insert on public.partner_requests for insert with check (status = 'new');
create policy requests_admin_read on public.partner_requests for select using ((select public.is_app_admin()));
create policy requests_admin_update on public.partner_requests for update using ((select public.is_app_admin()));
create policy requests_admin_delete on public.partner_requests for delete using ((select public.is_app_admin()));

-- Đơn hàng: khách gửi qua hàm place_shop_order (tự tính giá từ bảng sản phẩm), admin xem/sửa.
create policy orders_admin_read on public.shop_orders for select using ((select public.is_app_admin()));
create policy orders_admin_update on public.shop_orders for update using ((select public.is_app_admin()));
create policy orders_admin_delete on public.shop_orders for delete using ((select public.is_app_admin()));

-- Đặt hàng: giá lấy từ CSDL chứ không tin giá gửi từ trình duyệt; trừ tồn kho nếu có quản lý tồn.
create or replace function public.place_shop_order(
  p_name text, p_phone text, p_address text, p_note text, p_payment text, p_items jsonb
) returns json
language plpgsql security definer set search_path = public as $$
declare
  it jsonb; prod public.shop_products; qty int; line_price int;
  lines jsonb := '[]'; sum_total int := 0; o public.shop_orders;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    raise exception 'Giỏ hàng trống hoặc quá nhiều món';
  end if;
  for it in select * from jsonb_array_elements(p_items) loop
    qty := greatest(1, least(99, coalesce((it->>'qty')::int, 1)));
    select * into prod from public.shop_products where id = (it->>'id')::uuid and is_active for update;
    if not found then raise exception 'Có sản phẩm không còn bán, hãy tải lại trang'; end if;
    if prod.stock is not null and prod.stock < qty then
      raise exception 'Sản phẩm "%" chỉ còn % cái', prod.name, prod.stock;
    end if;
    line_price := coalesce(prod.sale_price, prod.price);
    sum_total := sum_total + line_price * qty;
    lines := lines || jsonb_build_object('id', prod.id, 'name', prod.name, 'price', line_price, 'qty', qty);
    if prod.stock is not null then
      update public.shop_products set stock = stock - qty, updated_at = now() where id = prod.id;
    end if;
  end loop;
  insert into public.shop_orders(customer_name, phone, address, note, payment, items, total)
  values (trim(p_name), trim(p_phone), trim(p_address), nullif(trim(coalesce(p_note,'')), ''),
          case when p_payment = 'bank' then 'bank' else 'cod' end, lines, sum_total)
  returning * into o;
  return json_build_object('code', o.code, 'total', o.total);
end $$;

revoke all on function public.place_shop_order(text,text,text,text,text,jsonb) from public;
grant execute on function public.place_shop_order(text,text,text,text,text,jsonb) to anon, authenticated;

-- Kho ảnh sản phẩm: ai cũng xem, chỉ admin tải lên/xóa.
insert into storage.buckets (id, name, public) values ('shop-images', 'shop-images', true)
on conflict (id) do nothing;
create policy shop_images_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'shop-images' and (select public.is_app_admin()));
create policy shop_images_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'shop-images' and (select public.is_app_admin()));
create policy shop_images_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'shop-images' and (select public.is_app_admin()));
