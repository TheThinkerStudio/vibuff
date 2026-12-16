/* VitalFit trang chủ: phòng tập, PT, đăng ký liên kết, cửa hàng và giỏ hàng. */
(function () {
  const { db, isMissingTable, esc, money, safeUrl, toast, SAMPLE } = window.VF;
  const SHOP = window.VITALFIT_SHOP || {};
  const CART_KEY = 'vitalfit-cart';
  const $ = (s) => document.querySelector(s);

  const state = { gyms: [], trainers: [], products: [], category: 'Tất cả', sample: false, cart: loadCart(), checkout: false };

  function loadCart() { try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch { return []; } }
  function saveCart() { localStorage.setItem(CART_KEY, JSON.stringify(state.cart)); renderCartCount(); }

  async function load(table, query) {
    try { return await db.list(table, query); }
    catch (e) {
      if (isMissingTable(e)) { state.sample = true; return SAMPLE[table]; }
      console.warn(table, e); return [];
    }
  }

  const initials = (name) => String(name || '?').trim().split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const media = (url, name, cls) => {
    const u = safeUrl(url);
    return u ? `<div class="${cls}"><img src="${esc(u)}" alt="${esc(name)}" loading="lazy" /></div>` : `<div class="${cls} ph"><span>${esc(initials(name))}</span></div>`;
  };

  function renderGyms() {
    const q = ($('#gymSearch').value || '').toLowerCase().trim();
    const list = state.gyms.filter((g) => !q || [g.name, g.area, g.address].join(' ').toLowerCase().includes(q));
    $('#gymList').innerHTML = list.length ? list.map((g) => `
      <article class="card gym">
        ${media(g.image_url, g.name, 'gym-img')}
        <div class="pad">
          <span class="tag">${esc(g.area || 'Đang cập nhật')}</span>
          <h3>${esc(g.name)}</h3>
          ${g.address ? `<p class="muted small">${esc(g.address)}</p>` : ''}
          ${g.perks ? `<p class="perk">★ ${esc(g.perks)}</p>` : ''}
          <div class="row-actions">
            ${g.phone ? `<a class="btn btn-sm btn-ghost" href="tel:${esc(g.phone.replace(/\s/g, ''))}">Gọi ${esc(g.phone)}</a>` : ''}
            ${safeUrl(g.map_url) ? `<a class="btn btn-sm btn-ghost" href="${esc(safeUrl(g.map_url))}" target="_blank" rel="noopener">Chỉ đường</a>` : ''}
          </div>
        </div>
      </article>`).join('') : `<p class="empty">${q ? 'Không tìm thấy phòng tập phù hợp.' : 'Phòng tập liên kết sẽ sớm có mặt tại đây.'}</p>`;
  }

  function renderTrainers() {
    const gymName = (id) => (state.gyms.find((g) => g.id === id) || {}).name;
    $('#ptList').innerHTML = state.trainers.length ? state.trainers.map((t) => `
      <article class="card pt">
        ${media(t.image_url, t.name, 'pt-img')}
        <h3>${esc(t.name)}</h3>
        <p class="accent small">${esc(t.specialty || '')}</p>
        <p class="muted small">${[t.experience_years ? `${t.experience_years} năm kinh nghiệm` : '', gymName(t.gym_id)].filter(Boolean).map(esc).join(' · ')}</p>
        ${t.bio ? `<p class="small bio">${esc(t.bio)}</p>` : ''}
        ${safeUrl(t.contact_url) ? `<a class="btn btn-sm btn-primary" href="${esc(safeUrl(t.contact_url))}" target="_blank" rel="noopener">Liên hệ PT</a>`
          : `<a class="btn btn-sm btn-ghost" href="#cong-dong" data-pt="${esc(t.name)}">Đăng ký tập</a>`}
      </article>`).join('') : '<p class="empty">Danh sách PT đang được cập nhật.</p>';
  }

  function renderProducts() {
    const cats = ['Tất cả', ...new Set(state.products.map((p) => p.category).filter(Boolean))];
    $('#catChips').innerHTML = cats.length > 2 ? cats.map((c) => `<button class="chip${c === state.category ? ' active' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('') : '';
    const list = state.products.filter((p) => state.category === 'Tất cả' || p.category === state.category);
    $('#productList').innerHTML = list.length ? list.map((p) => {
      const out = p.stock !== null && p.stock !== undefined && p.stock <= 0;
      const sale = p.sale_price !== null && p.sale_price !== undefined && p.sale_price < p.price;
      return `
      <article class="card product">
        ${media(p.image_url, p.name, 'prod-img')}
        ${sale ? `<span class="badge">-${Math.round((1 - p.sale_price / p.price) * 100)}%</span>` : ''}
        <div class="pad">
          <small class="muted">${esc(p.category || '')}</small>
          <h3>${esc(p.name)}</h3>
          ${p.description ? `<p class="muted small desc">${esc(p.description)}</p>` : ''}
          <div class="price">${sale ? `<b>${money(p.sale_price)}</b><s>${money(p.price)}</s>` : `<b>${money(p.price)}</b>`}</div>
          <button class="btn btn-primary full" data-add="${esc(p.id)}" ${out ? 'disabled' : ''}>${out ? 'Hết hàng' : 'Thêm vào giỏ'}</button>
        </div>
      </article>`;
    }).join('') : '<p class="empty">Sản phẩm đang được cập nhật, quay lại sau nhé.</p>';
  }

  /* Giỏ hàng */
  const priceOf = (p) => (p.sale_price !== null && p.sale_price !== undefined ? p.sale_price : p.price);
  function cartLines() {
    return state.cart.map((c) => ({ ...c, product: state.products.find((p) => p.id === c.id) })).filter((l) => l.product);
  }
  function renderCartCount() {
    const n = state.cart.reduce((s, c) => s + c.qty, 0);
    $('#cartCount').textContent = n;
    $('#cartCount').classList.toggle('show', n > 0);
  }
  function addToCart(id) {
    const p = state.products.find((x) => x.id === id);
    if (!p) return;
    const line = state.cart.find((c) => c.id === id);
    const max = p.stock === null || p.stock === undefined ? 99 : p.stock;
    if (line) { if (line.qty >= max) return toast(`Chỉ còn ${max} sản phẩm.`, true); line.qty++; }
    else state.cart.push({ id, qty: 1 });
    saveCart();
    toast(`Đã thêm "${p.name}" vào giỏ.`);
  }
  function setQty(id, delta) {
    const line = state.cart.find((c) => c.id === id);
    if (!line) return;
    const p = state.products.find((x) => x.id === id);
    const max = p && p.stock !== null && p.stock !== undefined ? p.stock : 99;
    line.qty = Math.min(max, line.qty + delta);
    if (line.qty <= 0) state.cart = state.cart.filter((c) => c.id !== id);
    saveCart(); renderCart();
  }

  function renderCart() {
    const lines = cartLines();
    const sub = lines.reduce((s, l) => s + priceOf(l.product) * l.qty, 0);
    const ship = lines.length ? Number(SHOP.shippingFee) || 0 : 0;
    const body = $('#cartBody');
    if (!lines.length) { body.innerHTML = '<p class="empty">Giỏ hàng đang trống.</p><a class="btn btn-ghost full" href="#cua-hang" data-close>Xem sản phẩm</a>'; return; }
    const items = lines.map((l) => `
      <div class="cart-line">
        ${media(l.product.image_url, l.product.name, 'cart-img')}
        <div class="grow"><b>${esc(l.product.name)}</b><small class="muted">${money(priceOf(l.product))}</small></div>
        <div class="qty"><button data-qty="${esc(l.id)}" data-d="-1" aria-label="Bớt">−</button><span>${l.qty}</span><button data-qty="${esc(l.id)}" data-d="1" aria-label="Thêm">+</button></div>
      </div>`).join('');
    const totals = `<div class="totals"><div><span>Tạm tính</span><b>${money(sub)}</b></div><div><span>Giao hàng</span><b>${ship ? money(ship) : 'Miễn phí'}</b></div><div class="grand"><span>Tổng</span><b>${money(sub + ship)}</b></div></div>`;
    if (!state.checkout) { body.innerHTML = items + totals + '<button class="btn btn-primary full" id="toCheckout">Đặt hàng</button>'; return; }
    const bank = SHOP.bankAccount ? `<p class="small muted bank">Chuyển khoản tới <b>${esc(SHOP.bankName)}</b> · STK <b>${esc(SHOP.bankAccount)}</b>${SHOP.bankOwner ? ` · ${esc(SHOP.bankOwner)}` : ''}. Nội dung: mã đơn hàng.</p>` : '';
    body.innerHTML = totals + `
      <form class="form" id="orderForm">
        <label>Họ tên<input name="name" required maxlength="120" autocomplete="name" /></label>
        <label>Số điện thoại<input name="phone" required minlength="6" maxlength="30" inputmode="tel" autocomplete="tel" /></label>
        <label>Địa chỉ giao hàng<textarea name="address" required minlength="3" maxlength="400" autocomplete="street-address"></textarea></label>
        <label>Ghi chú<input name="note" maxlength="600" /></label>
        <div class="seg"><label><input type="radio" name="payment" value="cod" checked /><span>Trả tiền khi nhận</span></label>${SHOP.bankAccount ? '<label><input type="radio" name="payment" value="bank" /><span>Chuyển khoản</span></label>' : ''}</div>
        ${bank}
        <button class="btn btn-primary full" type="submit">Xác nhận đặt hàng</button>
        <button class="btn btn-text full" type="button" id="backToCart">← Quay lại giỏ</button>
      </form>`;
  }

  async function placeOrder(form) {
    const f = Object.fromEntries(new FormData(form));
    if (state.sample) return toast('Cửa hàng đang ở chế độ xem trước, chưa nhận đơn thật.', true);
    const btn = form.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Đang gửi…';
    try {
      const r = await db.rpc('place_shop_order', { p_name: f.name, p_phone: f.phone, p_address: f.address, p_note: f.note || '', p_payment: f.payment || 'cod', p_items: state.cart.map((c) => ({ id: c.id, qty: c.qty })) });
      state.cart = []; state.checkout = false; saveCart();
      $('#cartBody').innerHTML = `<div class="success"><div class="big">✓</div><h3>Đặt hàng thành công</h3><p>Mã đơn <b>${esc(r.code)}</b> · Tổng ${money(r.total + (Number(SHOP.shippingFee) || 0))}</p><p class="muted small">VitalFit sẽ gọi xác nhận trong thời gian sớm nhất${SHOP.hotline ? `. Hỗ trợ: ${esc(SHOP.hotline)}` : ''}.</p></div>`;
      refreshProducts();
    } catch (e) {
      toast(e.message || 'Không gửi được đơn hàng.', true);
      btn.disabled = false; btn.textContent = 'Xác nhận đặt hàng';
    }
  }

  async function refreshProducts() {
    state.products = await load('shop_products', 'select=*&is_active=eq.true&order=sort_order.asc,created_at.desc');
    renderProducts();
  }

  function openCart(open) {
    $('#cart').hidden = !open; $('#drawerBg').hidden = !open;
    document.body.classList.toggle('lock', open);
    if (open) { state.checkout = false; renderCart(); }
  }

  /* Sự kiện */
  document.addEventListener('click', (e) => {
    const t = e.target.closest('button, a');
    if (!t) return;
    if (t.dataset.add) addToCart(t.dataset.add);
    else if (t.dataset.cat) { state.category = t.dataset.cat; renderProducts(); }
    else if (t.dataset.qty) setQty(t.dataset.qty, Number(t.dataset.d));
    else if (t.id === 'cartOpen') openCart(true);
    else if (t.id === 'cartClose' || t.hasAttribute('data-close')) openCart(false);
    else if (t.id === 'toCheckout') { state.checkout = true; renderCart(); }
    else if (t.id === 'backToCart') { state.checkout = false; renderCart(); }
    else if (t.id === 'menuBtn') $('#navLinks').classList.toggle('open');
    else if (t.dataset.pt) { const m = document.querySelector('#joinForm [name=message]'); m.value = `Mình muốn đăng ký tập với PT ${t.dataset.pt}.`; }
    if (t.closest('#navLinks')) $('#navLinks').classList.remove('open');
  });
  $('#drawerBg').addEventListener('click', () => openCart(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') openCart(false); });
  $('#gymSearch').addEventListener('input', renderGyms);
  document.addEventListener('submit', (e) => {
    if (e.target.id === 'orderForm') { e.preventDefault(); placeOrder(e.target); }
  });
  $('#joinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target, f = Object.fromEntries(new FormData(form));
    if (state.sample) return toast('Trang đang ở chế độ xem trước, chưa nhận đăng ký thật.', true);
    const btn = form.querySelector('[type=submit]'); btn.disabled = true;
    try {
      const row = { kind: f.kind, name: f.name.trim(), phone: f.phone.trim(), area: f.area.trim() || null, message: f.message.trim() || null };
      if (f.kind === 'pt') Object.assign(row, { specialty: f.specialty.trim() || null, experience_years: f.experience_years === '' ? null : Math.round(Number(f.experience_years)), certificate: f.certificate.trim() || null, contact_url: f.contact_url.trim() || null });
      await window.VF.request('/rest/v1/partner_requests', 'POST', row);
      form.reset(); syncJoinKind(); toast('Đã gửi! VitalFit sẽ liên hệ với bạn sớm.');
    } catch (err) { toast(err.message || 'Gửi thất bại, thử lại sau.', true); }
    btn.disabled = false;
  });

  /* Form đăng ký: PT có thêm trường hồ sơ và tiêu chuẩn */
  const ptMin = Number(SHOP.ptMinYears) || 0;
  $('#ptCriteria').textContent = `Tiêu chuẩn nhận PT: ${ptMin ? `từ ${ptMin} năm kinh nghiệm` : 'không yêu cầu số năm kinh nghiệm'}${SHOP.ptRequireCertificate ? ' và có chứng chỉ huấn luyện' : ''}. Hồ sơ đạt chuẩn sẽ được duyệt và hiện trên trang.`;
  function syncJoinKind() {
    const isPt = ($('#joinForm').elements.kind.value || 'gymer') === 'pt';
    $('#ptFields').hidden = !isPt;
    $('#joinForm').elements.experience_years.required = isPt && ptMin > 0;
    $('#joinForm').elements.certificate.required = isPt && !!SHOP.ptRequireCertificate;
  }
  $('#joinForm').addEventListener('change', (e) => { if (e.target.name === 'kind') syncJoinKind(); });
  syncJoinKind();

  /* Khởi động */
  $('#year').textContent = new Date().getFullYear();
  renderCartCount();
  (async () => {
    const [gyms, trainers, products] = await Promise.all([
      load('partner_gyms', 'select=*&is_active=eq.true&order=sort_order.asc,created_at.desc'),
      load('partner_trainers', 'select=*&is_active=eq.true&order=sort_order.asc,created_at.desc'),
      load('shop_products', 'select=*&is_active=eq.true&order=sort_order.asc,created_at.desc'),
    ]);
    Object.assign(state, { gyms, trainers, products });
    state.cart = state.cart.filter((c) => products.some((p) => p.id === c.id));
    saveCart();
    $('#statGyms').textContent = gyms.length; $('#statPts').textContent = trainers.length; $('#statProducts').textContent = products.length;
    renderGyms(); renderTrainers(); renderProducts();
    dispatchEvent(new Event('vf:rendered'));
    if (state.sample) document.body.insertAdjacentHTML('afterbegin', '<div class="preview-bar">Bản xem trước với dữ liệu mẫu. Sản phẩm thật sẽ hiện khi bạn thêm trong trang Quản lý.</div>');
  })();
})();
