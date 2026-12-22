-- Sản phẩm affiliate: có affiliate_url thì nút mua mở sang sàn (Shopee...), không đặt qua giỏ hàng.
alter table public.shop_products add column if not exists affiliate_url text
  check (affiliate_url is null or affiliate_url ~* '^https://');
create unique index if not exists shop_products_affiliate_url_key on public.shop_products (affiliate_url);
