/* VitalFit: trải nghiệm cuộn.
   1. Gắn bộ máy scroll-craft (scrollcraft/scrollcraft.js) vào trang.
   2. Dấu ấn riêng của trang: đường nhịp tim chạy theo tốc độ cuộn. Cuộn nhanh thì
      nhịp tăng và sóng cao lên, dừng tay thì nhịp chậm dần về mức nghỉ. */
(function () {
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var REST = 64, MAX = 168;

  /* ---------- 1. Bộ máy cuộn ---------- */
  var sc = window.ScrollCraft ? window.ScrollCraft.mount(document.body) : null;
  var ptAct = null;
  if (sc) sc.acts.forEach(function (a) { if (a.el.id === 'pt') ptAct = a; });

  // Nội dung (phòng tập, PT, sản phẩm) tải sau, nên đo lại vị trí các đoạn khi trang đổi chiều cao.
  var relayoutQueued = false;
  function relayout() {
    if (!sc || relayoutQueued) return;
    relayoutQueued = true;
    requestAnimationFrame(function () {
      relayoutQueued = false;
      if (ptAct && ptAct.rail) {
        // Độ dài đoạn PT theo đúng phần dải thẻ còn tràn ra ngoài màn hình.
        var travel = Math.max(0, ptAct.rail.scrollWidth - innerWidth);
        ptAct.span = Math.max(1.3, Math.min(4.5, 1 + (travel / innerHeight) * 1.25));
      }
      sc.layout();
    });
  }
  if (sc && 'ResizeObserver' in window) new ResizeObserver(relayout).observe(document.querySelector('main'));
  addEventListener('vf:rendered', relayout);
  addEventListener('resize', relayout, { passive: true });
  addEventListener('load', relayout);

  /* ---------- 2. Nhịp tim theo cú cuộn ---------- */
  var bpm = REST, target = REST, lastY = scrollY, lastT = performance.now(), vel = 0;
  var readouts = document.querySelectorAll('[data-bpm]');
  var root = document.documentElement;

  function beatShape(t) {
    // t: 0..1 trong một nhịp. Dạng P, QRS, T đơn giản hóa.
    function g(c, w, h) { var d = (t - c) / w; return h * Math.exp(-d * d); }
    return g(0.18, 0.035, 0.12) - g(0.30, 0.012, 0.16) + g(0.33, 0.014, 1) - g(0.36, 0.014, 0.28) + g(0.58, 0.06, 0.22);
  }

  var traces = [];
  Array.prototype.forEach.call(document.querySelectorAll('canvas[data-pulse]'), function (cv) {
    var tr = { cv: cv, ctx: cv.getContext('2d'), w: 0, h: 0, dpr: 1, buf: null, head: 0, phase: 0, visible: true, kind: cv.getAttribute('data-pulse') };
    traces.push(tr);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { tr.visible = es[0].isIntersecting; }, { rootMargin: '100px' }).observe(cv);
    }
  });

  function size(tr) {
    var r = tr.cv.getBoundingClientRect();
    var dpr = Math.min(devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (w === tr.w && h === tr.h) return;
    tr.w = w; tr.h = h; tr.dpr = dpr;
    tr.cv.width = w * dpr; tr.cv.height = h * dpr;
    tr.buf = new Float32Array(w);
    tr.head = 0;
    if (reduce) { for (var x = 0; x < w; x++) tr.buf[x] = beatShape(((x / 240) % 1)); tr.head = w - 1; }
  }

  function draw(tr) {
    var c = tr.ctx, w = tr.w, h = tr.h, mid = h * 0.62, amp = h * 0.5;
    c.setTransform(tr.dpr, 0, 0, tr.dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    c.lineWidth = tr.kind === 'argue' ? 3 : 2;
    c.lineJoin = 'round';
    // Vẽ từng đoạn, đoạn càng xa đầu quét càng mờ (như màn hình máy đo nhịp tim).
    var seg = 24;
    for (var s = 0; s < w; s += seg) {
      var age = (tr.head - s + w) % w;            // 0 = vừa vẽ
      var a = reduce ? 0.9 : Math.max(0, 1 - age / (w * 0.92));
      if (a <= 0.02) continue;
      c.strokeStyle = 'rgba(54,245,140,' + a.toFixed(3) + ')';
      c.beginPath();
      for (var x = s; x <= Math.min(w - 1, s + seg); x++) {
        if (!reduce && x === tr.head + 1) break;    // khoảng trống ngay trước đầu quét
        var y = mid - tr.buf[x] * amp;
        if (x === s) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }
    if (!reduce) {
      var hy = mid - tr.buf[tr.head] * amp;
      c.fillStyle = '#c8ffe0';
      c.beginPath(); c.arc(tr.head, hy, 3.5, 0, Math.PI * 2); c.fill();
    }
  }

  function setReadout(v) {
    var n = Math.round(v);
    for (var i = 0; i < readouts.length; i++) if (readouts[i].textContent !== String(n)) readouts[i].textContent = n;
    root.style.setProperty('--beat', (60 / v).toFixed(3) + 's');
  }

  if (reduce) {
    traces.forEach(function (tr) { size(tr); draw(tr); });
    addEventListener('resize', function () { traces.forEach(function (tr) { size(tr); draw(tr); }); });
    setReadout(REST);
    return;
  }

  var SPEED = 150; // px mỗi giây, tốc độ quét ngang
  function frame(now) {
    var dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    var y = scrollY, dy = Math.abs(y - lastY); lastY = y;
    var inst = dt > 0 ? dy / dt : 0;
    vel += (inst - vel) * Math.min(1, dt * 6);                  // làm mượt vận tốc cuộn
    target = Math.min(MAX, REST + vel / 22);
    // Tim lên nhịp nhanh, hạ nhịp chậm.
    var k = target > bpm ? 1.6 : 0.35;
    bpm += (target - bpm) * Math.min(1, dt * k);
    setReadout(bpm);

    var effort = (bpm - REST) / (MAX - REST);                 // 0..1
    for (var i = 0; i < traces.length; i++) {
      var tr = traces[i];
      if (!tr.visible || document.hidden) continue;
      size(tr);
      var step = SPEED * dt;
      var n = Math.max(1, Math.round(step));
      for (var j = 0; j < n; j++) {
        tr.phase += (bpm / 60) * (dt / n);
        tr.phase %= 1;
        tr.head = (tr.head + 1) % tr.w;
        tr.buf[tr.head] = beatShape(tr.phase) * (0.72 + effort * 0.55);
      }
      draw(tr);
    }
    requestAnimationFrame(frame);
  }
  traces.forEach(size);
  requestAnimationFrame(frame);
})();
