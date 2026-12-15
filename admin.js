/* VitalFit trang quản lý: sản phẩm, đơn hàng, phòng tập, PT, đăng ký liên kết. */
(function () {
  const { db, isMissingTable, session, signIn, signOut, esc, money, safeUrl, toast } = window.VF;
  const root = document.getElementById('admin');
  const $ = (s) => root.querySelector(s);

  // Mỗi mục quản lý: bảng, cột hiển thị, các trường trong form.
  const SECTIONS = {
    products: {
      label: 'Sản phẩm', table: 'shop_products', order: 'sort_order.asc,created_at.desc',
      title: (r) => r.name, sub: (r) => [r.category, r.sale_price != null ? `${money(r.sale_price)} (gốc ${money(r.price)})` : money(r.price), r.stock == null ? 'Không giới hạn' : `Kho: ${r.stock}`].filter(Boolean).join(' · '),
      fields: [
        ['name', 'Tên sản phẩm', 'text', true], ['category', 'Danh mục', 'text'], ['price', 'Giá (đồng)', 'number', true], ['sale_price', 'Giá khuyến mãi (để trống nếu không)', 'number'],
        ['stock', 'Tồn kho (để trống = không giới hạn)', 'number'], ['sort_order', 'Thứ tự hiển thị (nhỏ lên trước)', 'number'],
        ['image_url', 'Ảnh sản phẩm', 'image'], ['description', 'Mô tả', 'textarea'], ['is_active', 'Đang bán', 'bool'],
      ],
    },
    orders: { label: 'Đơn hàng', table: 'shop_orders', order: 'created_at.desc' },
    gyms: {
      label: 'Phòng tập', table: 'partner_gyms', order: 'sort_order.asc,created_at.desc',
      title: (r) => r.name, sub: (r) => [r.area, r.address, r.phone].filter(Boolean).join(' · '),
      fields: [
        ['name', 'Tên phòng tập', 'text', true], ['area', 'Khu vực', 'text'], ['address', 'Địa chỉ', 'text'], ['phone', 'Số điện thoại', 'text'],
        ['map_url', 'Link Google Maps', 'url'], ['sort_order', 'Thứ tự hiển thị', 'number'], ['image_url', 'Ảnh', 'image'],
        ['perks', 'Ưu đãi cho thành viên VitalFit', 'textarea'], ['is_active', 'Hiện trên trang', 'bool'],
      ],
    },
    trainers: {
      label: 'PT', table: 'partner_trainers', order: 'sort_order.asc,created_at.desc',
      title: (r) => r.name, sub: (r) => [r.specialty, r.experience_years ? `${r.experience_years} năm` : ''].filter(Boolean).join(' · '),
      fields: [
        ['name', 'Tên PT', 'text', true], ['specialty', 'Chuyên môn', 'text'], ['experience_years', 'Số năm kinh nghiệm', 'number'], ['gym_id', 'Phòng tập', 'gym'],
        ['contact_url', 'Link liên hệ (Zalo, Facebook…)', 'url'], ['sort_order', 'Thứ tự hiển thị', 'number'], ['image_url', 'Ảnh đại diện', 'image'],
        ['bio', 'Giới thiệu ngắn', 'textarea'], ['is_active', 'Hiện trên trang', 'bool'],
      ],
    },
    requests: { label: 'Đăng ký liên kết', table: 'partner_requests', order: 'created_at.desc' },
  };
  const ORDER_STATUS = { new: 'Mới', confirmed: 'Đã xác nhận', shipping: 'Đang giao', done: 'Hoàn tất', cancelled: 'Đã hủy' };
  const REQ_KIND = { gym: 'Phòng tập', pt: 'PT', gymer: 'Gymer' };
  const REQ_STATUS = { new: 'Mới', contacted: 'Đã liên hệ', done: 'Xong' };

  const state = { tab: 'products', rows: {}, editing: null, gyms: [], missing: false };

  /* Đăng nhập */
  function renderLogin(msg) {
    document.getElementById('logout').hidden = true;
    root.innerHTML = `
      <form class="card form login" id="loginForm">
        <h2>Đăng nhập quản lý</h2>
        <p class="muted small">Dùng tài khoản quản trị của app VitalFit Lịch tập.</p>
        ${msg ? `<p class="notice">${esc(msg)}</p>` : ''}
        <label>Email<input name="email" type="email" required autocomplete="username" /></label>
        <label>Mật khẩu<input name="password" type="password" required autocomplete="current-password" /></label>
        <button class="btn btn-primary full" type="submit">Đăng nhập</button>
      </form>`;
    $('#loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target)), btn = e.target.querySelector('button');
      btn.disabled = true;
      try { await signIn(f.email.trim(), f.password); await start(); }
      catch (err) { toast(err.message === 'Invalid login credentials' ? 'Sai email hoặc mật khẩu.' : err.message, true); btn.disabled = false; }
    });
  }

  async function start() {
    if (!session.read()) return renderLogin();
    let ok = false;
    try { ok = await db.rpc('is_app_admin', {}); } catch (e) { session.write(null); return renderLogin('Phiên đăng nhập hết hạn, đăng nhập lại nhé.'); }
    if (!ok) { await signOut(); return renderLogin('Tài khoản này không có quyền quản lý.'); }
    document.getElementById('logout').hidden = false;
    await loadTab();
  }

  async function loadTab() {
    const s = SECTIONS[state.tab];
    try {
      state.rows[state.tab] = await db.list(s.table, `select=*&order=${s.order}&limit=300`);
      if (state.tab === 'trainers' || !state.gyms.length) state.gyms = await db.list('partner_gyms', 'select=id,name&order=name.asc');
      state.missing = false;
    } catch (e) {
      if (isMissingTable(e)) state.missing = true; else toast(e.message, true);
      state.rows[state.tab] = [];
    }
    render();
  }

  /* Giao diện */
  function render() {
    const s = SECTIONS[state.tab];
    const newOrders = (state.rows.orders || []).filter((o) => o.status === 'new').length;
    const tabs = Object.entries(SECTIONS).map(([k, v]) => `<button data-tab="${k}" class="${k === state.tab ? 'active' : ''}">${v.label}${k === 'orders' && newOrders ? `<span class="n">${newOrders}</span>` : ''}</button>`).join('');
    let body = '';
    if (state.missing) body = '<p class="notice">Bảng dữ liệu cho mục này chưa được tạo trên Supabase. Chạy file supabase/trang-chu.sql một lần là xong.</p>';
    else if (state.tab === 'orders') body = renderOrders();
    else if (state.tab === 'requests') body = renderRequests();
    else body = renderList(s);
    root.innerHTML = `<div class="tabs">${tabs}</div>${body}`;
  }

  const thumb = (url, name) => (safeUrl(url) ? `<div class="thumb"><img src="${esc(safeUrl(url))}" alt="" /></div>` : `<div class="thumb ph"><span>${esc(String(name || '?').slice(0, 2).toUpperCase())}</span></div>`);

  function renderList(s) {
    const rows = state.rows[state.tab] || [];
    const editor = state.editing ? renderEditor(s, state.editing) : '';
    return `
      <div class="toolbar"><p class="muted">${rows.length} mục</p><button class="btn btn-primary btn-sm" data-new>+ Thêm ${s.label.toLowerCase()}</button></div>
      ${editor}
      <div class="items">${rows.length ? rows.map((r) => `
        <div class="item${r.is_active === false ? ' off' : ''}">
          ${thumb(r.image_url, r.name)}
          <div class="info"><b>${esc(s.title(r))}</b><small class="muted">${esc(s.sub(r))}${r.is_active === false ? ' · Đang ẩn' : ''}</small></div>
          <div class="acts">
            <button class="btn btn-sm btn-ghost" data-toggle="${esc(r.id)}">${r.is_active === false ? 'Hiện' : 'Ẩn'}</button>
            <button class="btn btn-sm btn-ghost" data-edit="${esc(r.id)}">Sửa</button>
            <button class="btn btn-sm btn-danger" data-del="${esc(r.id)}">Xóa</button>
          </div>
        </div>`).join('') : '<p class="empty">Chưa có mục nào. Bấm "+ Thêm" để bắt đầu.</p>'}</div>`;
  }

  function renderEditor(s, row) {
    const input = ([k, label, type, req]) => {
      const v = row[k] ?? '';
      if (type === 'bool') return `<label class="check wide"><input type="checkbox" name="${k}" ${row[k] !== false ? 'checked' : ''} />${label}</label>`;
      if (type === 'textarea') return `<label class="wide">${label}<textarea name="${k}">${esc(v)}</textarea></label>`;
      if (type === 'gym') return `<label>${label}<select name="${k}"><option value="">Không chọn</option>${state.gyms.map((g) => `<option value="${esc(g.id)}" ${g.id === v ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>`;
      if (type === 'image') return `<label class="wide">${label}<div class="img-field">${safeUrl(v) ? `<img src="${esc(safeUrl(v))}" alt="" id="imgPreview" />` : ''}<input type="file" accept="image/*" data-upload="${k}" /></div><input name="${k}" value="${esc(v)}" placeholder="…hoặc dán link ảnh https://" /></label>`;
      return `<label>${label}<input name="${k}" type="${type === 'number' ? 'number' : type === 'url' ? 'url' : 'text'}" ${type === 'number' ? 'min="0" step="1"' : ''} value="${esc(v)}" ${req ? 'required' : ''} /></label>`;
    };
    return `<div class="card editor"><form class="form" id="editForm">
      <h3 class="wide">${row.id ? 'Sửa' : 'Thêm'} ${s.label.toLowerCase()}</h3>
      ${s.fields.map(input).join('')}
      <div class="wide row-actions"><button class="btn btn-primary" type="submit">Lưu</button><button class="btn btn-ghost" type="button" data-cancel>Hủy</button></div>
    </form></div>`;
  }

  function renderOrders() {
    const rows = state.rows.orders || [];
    const revenue = rows.filter((o) => o.status === 'done').reduce((s, o) => s + o.total, 0);
    return `<div class="toolbar"><p class="muted">${rows.length} đơn · Doanh thu đơn hoàn tất: <b class="accent">${money(revenue)}</b></p><button class="btn btn-sm btn-ghost" data-reload>Tải lại</button></div>
      <div class="items">${rows.length ? rows.map((o) => `
        <div class="order">
          <div class="order-top"><b>#${esc(o.code)} · ${esc(o.customer_name)}</b><span class="status ${esc(o.status)}">${esc(ORDER_STATUS[o.status] || o.status)}</span></div>
          <p class="small muted">${new Date(o.created_at).toLocaleString('vi-VN')} · <a class="accent" href="tel:${esc(o.phone)}">${esc(o.phone)}</a> · ${o.payment === 'bank' ? 'Chuyển khoản' : 'Trả khi nhận'}</p>
          <p class="small">${esc(o.address)}</p>
          ${o.note ? `<p class="small muted">Ghi chú: ${esc(o.note)}</p>` : ''}
          <ul>${(o.items || []).map((i) => `<li>${esc(i.name)} × ${Number(i.qty)} — ${money(i.price * i.qty)}</li>`).join('')}</ul>
          <div class="order-top"><b class="accent">Tổng ${money(o.total)}</b>
            <select data-ostatus="${esc(o.id)}">${Object.entries(ORDER_STATUS).map(([k, v]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        </div>`).join('') : '<p class="empty">Chưa có đơn hàng nào.</p>'}</div>`;
  }

  function renderRequests() {
    const rows = state.rows.requests || [];
    return `<div class="toolbar"><p class="muted">${rows.length} đăng ký</p><button class="btn btn-sm btn-ghost" data-reload>Tải lại</button></div>
      <div class="items">${rows.length ? rows.map((r) => `
        <div class="order">
          <div class="order-top"><b><span class="tag">${esc(REQ_KIND[r.kind] || r.kind)}</span> ${esc(r.name)}</b>
            <select data-rstatus="${esc(r.id)}">${Object.entries(REQ_STATUS).map(([k, v]) => `<option value="${k}" ${k === r.status ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
          <p class="small muted">${new Date(r.created_at).toLocaleString('vi-VN')} · <a class="accent" href="tel:${esc(r.phone)}">${esc(r.phone)}</a>${r.area ? ` · ${esc(r.area)}` : ''}</p>
          ${r.message ? `<p class="small">${esc(r.message)}</p>` : ''}
        </div>`).join('') : '<p class="empty">Chưa có đăng ký nào.</p>'}</div>`;
  }

  /* Lưu dữ liệu */
  function collect(form, s) {
    const out = {};
    for (const [k, , type] of s.fields) {
      const el = form.elements[k];
      if (type === 'bool') out[k] = el.checked;
      else if (type === 'number') out[k] = el.value === '' ? (k === 'price' ? 0 : k === 'sort_order' ? 0 : null) : Math.round(Number(el.value));
      else out[k] = el.value.trim() || null;
    }
    return out;
  }

  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const s = SECTIONS[state.tab], rows = state.rows[state.tab] || [];
    try {
      if (t.dataset.tab) { state.tab = t.dataset.tab; state.editing = null; await loadTab(); }
      else if (t.hasAttribute('data-new')) { state.editing = { is_active: true }; render(); }
      else if (t.dataset.edit) { state.editing = { ...rows.find((r) => r.id === t.dataset.edit) }; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      else if (t.hasAttribute('data-cancel')) { state.editing = null; render(); }
      else if (t.hasAttribute('data-reload')) await loadTab();
      else if (t.dataset.toggle) { const r = rows.find((x) => x.id === t.dataset.toggle); await db.update(s.table, r.id, { is_active: r.is_active === false }); await loadTab(); }
      else if (t.dataset.del) {
        const r = rows.find((x) => x.id === t.dataset.del);
        if (t.dataset.confirm !== '1') { t.dataset.confirm = '1'; t.textContent = 'Bấm lần nữa để xóa'; setTimeout(() => { if (t.isConnected) { t.dataset.confirm = ''; t.textContent = 'Xóa'; } }, 3000); return; }
        await db.remove(s.table, r.id); toast(`Đã xóa "${r.name}".`); await loadTab();
      }
    } catch (err) { toast(err.message, true); }
  });

  root.addEventListener('change', async (e) => {
    const t = e.target;
    try {
      if (t.dataset.ostatus) { await db.update('shop_orders', t.dataset.ostatus, { status: t.value }); toast('Đã cập nhật đơn hàng.'); await loadTab(); }
      else if (t.dataset.rstatus) { await db.update('partner_requests', t.dataset.rstatus, { status: t.value }); toast('Đã cập nhật.'); }
      else if (t.dataset.upload && t.files[0]) {
        const file = t.files[0];
        if (file.size > 5 * 1024 * 1024) return toast('Ảnh tối đa 5MB.', true);
        toast('Đang tải ảnh lên…');
        const url = await db.upload('shop-images', file);
        t.form.elements[t.dataset.upload].value = url;
        toast('Đã tải ảnh lên.');
      }
    } catch (err) { toast(err.message, true); }
  });

  root.addEventListener('submit', async (e) => {
    if (e.target.id !== 'editForm') return;
    e.preventDefault();
    const s = SECTIONS[state.tab], row = collect(e.target, s), btn = e.target.querySelector('[type=submit]');
    if (row.sale_price != null && row.sale_price >= row.price) return toast('Giá khuyến mãi phải thấp hơn giá gốc.', true);
    btn.disabled = true;
    try {
      if (state.tab === 'products') row.updated_at = new Date().toISOString();
      if (state.editing.id) await db.update(s.table, state.editing.id, row); else await db.insert(s.table, row);
      toast('Đã lưu.'); state.editing = null; await loadTab();
    } catch (err) { toast(err.message, true); btn.disabled = false; }
  });

  document.getElementById('logout').addEventListener('click', async () => { await signOut(); renderLogin(); });
  start();
})();
