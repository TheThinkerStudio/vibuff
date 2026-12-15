/* VitalFit trang chủ: tiện ích dùng chung cho trang chủ và trang quản lý. */
(function () {
  const CFG = window.VITALFIT_CONFIG || {};
  const BASE = (CFG.supabaseUrl || '').replace(/\/$/, '');
  const KEY = CFG.supabaseAnonKey || '';
  const SESSION_KEY = 'vitalfit-home-session';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => (Number(n) || 0).toLocaleString('vi-VN') + 'đ';
  const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '');

  class ApiError extends Error {
    constructor(msg, status, code) { super(msg); this.status = status; this.code = code; }
  }

  async function request(path, method = 'GET', body = null, token = null, prefer = null, raw = false) {
    const headers = { apikey: KEY, Authorization: `Bearer ${token || KEY}` };
    if (body && !raw) headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
    const res = await fetch(BASE + path, { method, headers, body: body ? (raw ? body : JSON.stringify(body)) : undefined });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!res.ok) {
      const msg = (data && (data.message || data.msg || data.error_description || data.error)) || `Lỗi ${res.status}`;
      throw new ApiError(msg, res.status, data && data.code);
    }
    return data;
  }

  // Bảng chưa được tạo trên Supabase thì trả về lỗi PGRST205 / 404.
  const isMissingTable = (e) => e && (e.code === 'PGRST205' || e.code === '42P01' || e.status === 404);

  /* Phiên đăng nhập của quản trị viên */
  const session = {
    read() { try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; } },
    write(s) { s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY); },
  };
  async function signIn(email, password) {
    const d = await request('/auth/v1/token?grant_type=password', 'POST', { email, password });
    session.write({ access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + d.expires_in * 1000, email: d.user && d.user.email });
    return d;
  }
  async function token() {
    const s = session.read();
    if (!s) return null;
    if (Date.now() < s.expires_at - 60000) return s.access_token;
    try {
      const d = await request('/auth/v1/token?grant_type=refresh_token', 'POST', { refresh_token: s.refresh_token });
      session.write({ ...s, access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + d.expires_in * 1000 });
      return d.access_token;
    } catch { session.write(null); return null; }
  }
  // Gửi email đặt lại mật khẩu, link quay về trang hiện tại (cần có trong Redirect URLs của Supabase Auth).
  async function sendReset(email) {
    const back = location.origin + location.pathname;
    return request(`/auth/v1/recover?redirect_to=${encodeURIComponent(back)}`, 'POST', { email });
  }
  // Link trong email trả về #access_token=...&type=recovery: lưu phiên và báo là đang khôi phục.
  function takeRecoveryFromUrl() {
    const f = new URLSearchParams(location.hash.slice(1));
    if (f.get('error_description')) { history.replaceState(null, '', location.pathname); return { error: f.get('error_description') }; }
    if (!f.get('access_token') || !f.get('refresh_token')) return null;
    session.write({ access_token: f.get('access_token'), refresh_token: f.get('refresh_token'), expires_at: Date.now() + Number(f.get('expires_in') || 3600) * 1000 });
    history.replaceState(null, '', location.pathname);
    return { recovery: f.get('type') === 'recovery' };
  }
  async function setPassword(password) { return request('/auth/v1/user', 'PUT', { password }, await token()); }
  async function signOut() {
    const t = await token();
    if (t) { try { await request('/auth/v1/logout', 'POST', {}, t); } catch { /* vẫn đăng xuất ở máy */ } }
    session.write(null);
  }

  const db = {
    async list(table, query = '') { return request(`/rest/v1/${table}?${query}`, 'GET', null, await token()); },
    async insert(table, row) { return request(`/rest/v1/${table}`, 'POST', row, await token(), 'return=representation'); },
    async update(table, id, row) { return request(`/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, 'PATCH', row, await token(), 'return=representation'); },
    async remove(table, id) { return request(`/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, 'DELETE', null, await token()); },
    async rpc(fn, args) { return request(`/rest/v1/rpc/${fn}`, 'POST', args, await token()); },
    async upload(bucket, file) {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
      const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const t = await token();
      const res = await fetch(`${BASE}/storage/v1/object/${bucket}/${path}`, {
        method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${t}`, 'Content-Type': file.type || 'image/jpeg', 'x-upsert': 'false' }, body: file,
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new ApiError(d.message || d.error || 'Tải ảnh thất bại', res.status); }
      return `${BASE}/storage/v1/object/public/${bucket}/${path}`;
    },
  };

  function toast(msg, isError = false) {
    const box = document.getElementById('toast');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast' + (isError ? ' error' : '');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  /* Dữ liệu mẫu, chỉ dùng khi bảng trên Supabase chưa được tạo. */
  const SAMPLE = {
    partner_gyms: [
      { id: 's-g1', name: 'Neon Fitness Center', area: 'Quận 7, TP.HCM', address: '12 Nguyễn Thị Thập', phone: '0900 000 001', perks: 'Giảm 10% thẻ tháng cho thành viên VitalFit', map_url: '', image_url: '' },
      { id: 's-g2', name: 'Iron House Gym', area: 'Bình Thạnh, TP.HCM', address: '88 Điện Biên Phủ', phone: '0900 000 002', perks: 'Tập thử miễn phí 3 buổi', map_url: '', image_url: '' },
      { id: 's-g3', name: 'Lotus Strength', area: 'Cầu Giấy, Hà Nội', address: '25 Trần Duy Hưng', phone: '0900 000 003', perks: 'Có khu tạ tự do và lớp HIIT', map_url: '', image_url: '' },
    ],
    partner_trainers: [
      { id: 's-t1', name: 'Minh Anh', specialty: 'Giảm mỡ, HIIT', experience_years: 5, bio: 'Chứng chỉ ACE, chuyên lộ trình giảm mỡ cho người mới.', contact_url: '', image_url: '' },
      { id: 's-t2', name: 'Hoàng Long', specialty: 'Tăng cơ, sức mạnh', experience_years: 7, bio: 'Powerlifting, kỹ thuật squat, bench, deadlift.', contact_url: '', image_url: '' },
      { id: 's-t3', name: 'Thu Trang', specialty: 'Yoga, phục hồi', experience_years: 4, bio: 'Yoga trị liệu, giãn cơ và phục hồi chấn thương nhẹ.', contact_url: '', image_url: '' },
      { id: 's-t4', name: 'Quang Huy', specialty: 'Dinh dưỡng thể hình', experience_years: 6, bio: 'Lên thực đơn theo mục tiêu, kèm theo dõi trong app.', contact_url: '', image_url: '' },
    ],
    shop_products: [
      { id: 's-p1', name: 'Whey Isolate 2lb', category: 'Dinh dưỡng', price: 1150000, sale_price: 990000, stock: 12, description: '25g protein mỗi muỗng, vị socola.', image_url: '' },
      { id: 's-p2', name: 'Găng tay tập tạ', category: 'Phụ kiện', price: 220000, sale_price: null, stock: 30, description: 'Đệm lòng bàn tay, quấn cổ tay.', image_url: '' },
      { id: 's-p3', name: 'Áo tank top VitalFit', category: 'Quần áo', price: 290000, sale_price: 249000, stock: 20, description: 'Vải thun lạnh, thoáng khí.', image_url: '' },
      { id: 's-p4', name: 'Bình lắc 700ml', category: 'Phụ kiện', price: 120000, sale_price: null, stock: 0, description: 'Có lưới đánh tan bột.', image_url: '' },
    ],
  };

  window.VF = { BASE, request, db, isMissingTable, session, signIn, signOut, sendReset, takeRecoveryFromUrl, setPassword, token, esc, money, safeUrl, toast, SAMPLE, ApiError };
})();
