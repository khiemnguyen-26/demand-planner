// Biểu đồ SVG và mặt 3D trên canvas, không dùng thư viện ngoài.
const fmt = (n, d = 0) => (Number.isFinite(n) ? n.toLocaleString("vi-VN", { maximumFractionDigits: d }).replace(/^-0$/, "0") : "–");
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const INK = "#191919", INK2 = "#666666", GRID_COLOR = "#e7e7e7", AXIS = "#c2c2c2";

// Các mốc tròn trên trục.
function ticks(lo, hi, n = 5) {
  if (!(hi > lo)) hi = lo + 1;
  const raw = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find((s) => s * mag >= raw * 0.999) * mag, out = [];
  for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-6; k++) out.push(k * step || 0);
  return out;
}
const tickText = (v, max) => (max >= 1e4 ? new Intl.NumberFormat("vi-VN", { notation: "compact", maximumFractionDigits: 1 }).format(v) : fmt(v, max < 10 ? 2 : 0));

function showTip(box, html, x, y) {
  let tip = box.querySelector(".tip");
  if (!tip) { tip = document.createElement("div"); tip.className = "tip"; box.append(tip); }
  tip.hidden = !html;
  if (!html) return;
  tip.innerHTML = html;
  tip.style.left = `${Math.max(0, Math.min(x + 14, box.clientWidth - tip.offsetWidth))}px`;
  tip.style.top = `${Math.max(0, y - tip.offsetHeight - 10)}px`;
}

// series: {name, color, values (null là trống), dots}; bands: {lo, hi, color, name}; refs: {y, name}.
// xLabels: nhãn từng điểm; xTicks: chỉ số cần ghi nhãn (mặc định tự chọn).
function lineChart(box, { series, bands = [], refs = [], xLabels, xTicks, xTitle, yTitle, height = 280, digits = 0, zero = true }) {
  const W = Math.max(320, box.clientWidth), H = height, m = { l: 60, r: refs.length ? 16 + 6.5 * Math.max(...refs.map((r) => r.name.length)) : 16, t: 24, b: 44 }, n = xLabels.length;
  const all = [...series.flatMap((s) => s.values), ...bands.flatMap((b) => [...b.lo, ...b.hi]), ...refs.map((r) => r.y)].filter((v) => v !== null && Number.isFinite(v));
  const yt = ticks(Math.min(zero ? 0 : Infinity, ...all), Math.max(zero ? 0 : -Infinity, ...all));
  const step = yt[1] - yt[0] || 1, lo = Math.min(yt[0], ...all), hi = Math.max(...all) > yt[yt.length - 1] ? yt[yt.length - 1] + step : yt[yt.length - 1];
  if (hi > yt[yt.length - 1]) yt.push(hi);
  const X = (i) => m.l + (n > 1 ? i / (n - 1) : 0.5) * (W - m.l - m.r), Y = (v) => H - m.b - (v - lo) / (hi - lo || 1) * (H - m.t - m.b);
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - 80) / 70)))), shown = xTicks || xLabels.map((_, i) => i).filter((i) => i % every === 0);
  const path = (v) => { let d = "", pen = false; v.forEach((y, i) => { if (y === null) { pen = false; return; } d += `${pen ? "L" : "M"}${X(i).toFixed(1)},${Y(y).toFixed(1)}`; pen = true; }); return d; };
  const area = (b) => { const idx = b.lo.map((_, i) => i).filter((i) => b.lo[i] !== null); return idx.length ? `M${idx.map((i) => `${X(i)},${Y(b.hi[i])}`).join("L")}L${idx.reverse().map((i) => `${X(i)},${Y(b.lo[i])}`).join("L")}Z` : ""; };
  // Nhãn đường tham chiếu nằm ở lề phải, cách nhau ít nhất 14 px.
  const named = refs.map((r) => ({ ...r, at: Y(r.y) + 4 })).sort((a, b) => a.at - b.at);
  named.forEach((r, i) => { if (i) r.at = Math.max(r.at, named[i - 1].at + 14); });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${escapeHtml(yTitle)} theo ${escapeHtml(xTitle)}">
    ${yt.map((v) => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="${Math.abs(v) < step * 1e-6 ? AXIS : GRID_COLOR}"/><text x="${m.l - 8}" y="${Y(v) + 4}" text-anchor="end">${tickText(v, Math.max(Math.abs(hi), Math.abs(lo)))}</text>`).join("")}
    ${shown.map((i) => `<text class="xt" x="${X(i)}" y="${H - m.b + 18}" text-anchor="${i === n - 1 && n > 1 ? "end" : "middle"}">${escapeHtml(xLabels[i])}</text>`).join("")}
    <text x="${(m.l + W - m.r) / 2}" y="${H - 6}" text-anchor="middle">${escapeHtml(xTitle)}</text><text x="4" y="12">${escapeHtml(yTitle)}</text>
    ${bands.map((b) => `<path d="${area(b)}" fill="${b.color}" opacity=".14"/>`).join("")}
    ${named.map((r) => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(r.y)}" y2="${Y(r.y)}" stroke="${INK2}" stroke-width="1.5" stroke-dasharray="6 4"/><text x="${W - m.r + 6}" y="${r.at}">${escapeHtml(r.name)}</text>`).join("")}
    ${series.map((s) => `<path d="${path(s.values)}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${s.values.map((v, i) => (v !== null && (s.dots || (s.mark || []).includes(i)) ? `<circle cx="${X(i)}" cy="${Y(v)}" r="4" fill="${s.color}" stroke="#fff" stroke-width="2"/>` : "")).join("")}`).join("")}
    <line class="cross" y1="${m.t}" y2="${H - m.b}" stroke="${INK2}" visibility="hidden"/></svg>`;
  const svg = box.firstChild, cross = svg.querySelector(".cross");
  // Bỏ nhãn trục x đè lên nhãn bên phải nó, nên nhãn cuối luôn còn.
  let edge = Infinity;
  for (const t of [...svg.querySelectorAll(".xt")].reverse()) { const b = t.getBBox(); if (b.x + b.width > edge - 6) t.remove(); else edge = b.x; }
  svg.onpointermove = (e) => {
    const r = svg.getBoundingClientRect(), k = W / r.width, i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) * k - m.l) / (W - m.l - m.r) * (n - 1))));
    const lines = [...series.filter((s) => s.values[i] !== null).map((s) => `${escapeHtml(s.name)}: <b>${fmt(s.values[i], digits)}</b>`), ...bands.filter((b) => b.lo[i] !== null).map((b) => `${escapeHtml(b.name)}: ${fmt(b.lo[i], digits)} – ${fmt(b.hi[i], digits)}`)];
    cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("visibility", "visible");
    showTip(box, [escapeHtml(xLabels[i]), ...lines].join("<br>"), X(i) / k, (e.clientY - r.top));
  };
  svg.onpointerleave = () => { cross.setAttribute("visibility", "hidden"); showTip(box, ""); };
}

function legend(box, items) {
  box.className = "legend";
  box.innerHTML = items.map((i) => `<span><i class="${i.shape || ""}" style="background:${i.color}"></i>${escapeHtml(i.name)}</span>`).join("");
}

const RAMP = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
function rampColor(t) {
  const x = Math.max(0, Math.min(1, t)) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(x));
  return `rgb(${RAMP[i].map((c, k) => Math.round(c + (RAMP[i + 1][k] - c) * (x - i))).join(",")})`;
}

// Mặt 3D: z[i][j] tại xs[i], ys[j]. axis: {title, text(v)}. marks: {i, j, name, color}.
// Giá trị vượt cap bị cắt phẳng để vùng thấp vẫn đọc được. Kéo chuột hoặc dùng phím mũi tên để xoay.
function surface3d(box, { xs, ys, z, x, y, zAxis, marks = [], cap = Infinity, height = 420 }) {
  const view = box.view || (box.view = { yaw: -0.7, pitch: 0.5 });
  box.innerHTML = "";
  const canvas = document.createElement("canvas");
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `Mặt 3D ${zAxis.title} theo ${x.title} và ${y.title}. Dùng phím mũi tên để xoay; số liệu có trong bảng bên dưới.`);
  box.append(canvas);
  const W = Math.max(320, box.clientWidth), H = height, dpr = window.devicePixelRatio || 1, g = canvas.getContext("2d");
  canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.height = `${H}px`;
  const flat = z.flat().filter(Number.isFinite), lo = Math.min(...flat), hi = Math.max(lo + 1e-9, Math.min(cap, Math.max(...flat)));
  const nx = xs.length, ny = ys.length, scale = Math.min(W / 1.75, H / 1.45);
  const level = (v) => (Math.min(v, hi) - lo) / (hi - lo);
  // Không gian: đáy là hình vuông cạnh 1 quanh gốc, chiều cao 0,65.
  const project = (u, v, h) => {
    const c = Math.cos(view.yaw), s = Math.sin(view.yaw), a = (u - 0.5) * c - (v - 0.5) * s, b = (u - 0.5) * s + (v - 0.5) * c, up = h * 0.65 - 0.3;
    return { x: W / 2 + a * scale, y: H / 2 - (up * Math.cos(view.pitch) - b * Math.sin(view.pitch)) * scale, depth: b * Math.cos(view.pitch) + up * Math.sin(view.pitch) };
  };
  const at = (i, j) => project(i / (nx - 1), j / (ny - 1), level(z[i][j]));
  const line = (p, q, color, w = 1) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); };
  const text = (s, p, align = "center", color = INK2) => { g.font = "12px system-ui, sans-serif"; g.textAlign = align; g.textBaseline = "middle"; g.lineWidth = 3; g.strokeStyle = "#fff"; g.strokeText(s, p.x, p.y); g.fillStyle = color; g.fillText(s, p.x, p.y); };
  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    // Cạnh đáy gần người xem mang trục x và y; hai vách xa mang lưới chiều cao.
    const nearV = project(0.5, 0, 0).depth > project(0.5, 1, 0).depth ? 0 : 1, nearU = project(0, 0.5, 0).depth > project(1, 0.5, 0).depth ? 0 : 1, farU = 1 - nearU, farV = 1 - nearV;
    for (const v of ticks(lo, hi, 4)) {
      const h = level(v);
      line(project(0, farV, h), project(1, farV, h), GRID_COLOR); line(project(farU, 0, h), project(farU, 1, h), GRID_COLOR);
    }
    for (const [p, q] of [[[0, 0], [1, 0]], [[1, 0], [1, 1]], [[1, 1], [0, 1]], [[0, 1], [0, 0]]]) line(project(...p, 0), project(...q, 0), AXIS);
    const cells = [];
    for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) {
      const p = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      cells.push({ p, depth: (p[0].depth + p[1].depth + p[2].depth + p[3].depth) / 4, t: (level(z[i][j]) + level(z[i + 1][j]) + level(z[i + 1][j + 1]) + level(z[i][j + 1])) / 4 });
    }
    cells.sort((a, b) => a.depth - b.depth);
    for (const c of cells) {
      g.beginPath(); c.p.forEach((q, k) => (k ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y))); g.closePath();
      g.fillStyle = rampColor(c.t); g.fill(); g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 0.75; g.stroke();
    }
    const out = (u, v) => { const p = project(u, v, 0), o = project(0.5, 0.5, 0), d = Math.hypot(p.x - o.x, p.y - o.y) || 1; return (k) => ({ x: p.x + (p.x - o.x) / d * k, y: p.y + (p.y - o.y) / d * k + 6 }); };
    const spots = (n) => [0, 1, 2, 3, 4].map((k) => Math.round(k * (n - 1) / 4));
    for (const i of spots(nx)) text(x.text(xs[i]), out(i / (nx - 1), nearV)(18));
    for (const j of spots(ny)) text(y.text(ys[j]), out(nearU, j / (ny - 1))(18));
    text(x.title, out(0.5, nearV)(48), "center", INK); text(y.title, out(nearU, 0.5)(48), "center", INK);
    // Trục cao đặt ở cạnh đứng nằm ngoài cùng bên trái.
    const corner = [[0, 0], [0, 1], [1, 0], [1, 1]].reduce((a, c) => (project(...c, 0).x < project(...a, 0).x ? c : a));
    line(project(...corner, 0), project(...corner, 1), AXIS);
    for (const v of ticks(lo, hi, 4)) { const p = project(...corner, level(v)); text(tickText(v, hi), { x: p.x - 8, y: p.y }, "right"); }
    const top = project(...corner, 1); text(zAxis.title, { x: Math.max(4, top.x - 40), y: Math.max(10, top.y - 20) }, "left", INK);
    for (const k of marks) {
      const p = at(k.i, k.j);
      g.beginPath(); g.arc(p.x, p.y, 5, 0, 7); g.fillStyle = k.color; g.fill(); g.lineWidth = 2; g.strokeStyle = "#fff"; g.stroke();
      text(k.name, { x: p.x + (k.left ? -10 : 10), y: p.y }, k.left ? "right" : "left", INK);
    }
  }
  let drag = null;
  const turn = (dx, dy) => { view.yaw += dx; view.pitch = Math.max(0.15, Math.min(1.35, view.pitch + dy)); draw(); };
  canvas.onpointerdown = (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); showTip(box, ""); };
  canvas.onpointerup = canvas.onpointercancel = () => { drag = null; };
  canvas.onpointermove = (e) => {
    if (drag) { turn((drag[0] - e.clientX) * 0.01, (e.clientY - drag[1]) * 0.01); drag = [e.clientX, e.clientY]; return; }
    const r = canvas.getBoundingClientRect(), mx = (e.clientX - r.left) * W / r.width, my = (e.clientY - r.top) * H / r.height;
    let near = null, depth = -Infinity;
    // Trong bán kính 14 px, ưu tiên điểm gần người xem nhất.
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const p = at(i, j); if (Math.hypot(p.x - mx, p.y - my) < 14 && p.depth > depth) { near = [i, j]; depth = p.depth; } }
    showTip(box, near ? `${escapeHtml(x.title)}: ${x.text(xs[near[0]])}<br>${escapeHtml(y.title)}: ${y.text(ys[near[1]])}<br>${escapeHtml(zAxis.title)}: <b>${zAxis.text(z[near[0]][near[1]])}</b>` : "", mx, my);
  };
  canvas.onpointerleave = () => showTip(box, "");
  canvas.onkeydown = (e) => {
    const k = { ArrowLeft: [0.1, 0], ArrowRight: [-0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
    if (k) { e.preventDefault(); turn(...k); }
  };
  draw();
}

// Bảng số thay cho mặt 3D, lấy tối đa 7 mốc mỗi chiều.
function surfaceTable({ xs, ys, z, x, y, zAxis }) {
  const pick = (n) => [...new Set(Array.from({ length: Math.min(7, n) }, (_, k) => Math.round(k * (n - 1) / (Math.min(7, n) - 1))))], I = pick(xs.length), J = pick(ys.length);
  return `<p class="note">Hàng: ${escapeHtml(x.title)}. Cột: ${escapeHtml(y.title)}. Ô: ${escapeHtml(zAxis.title)}.</p><div class="wrap"><table><tr><th></th>${J.map((j) => `<th>${y.text(ys[j])}</th>`).join("")}</tr>${I.map((i) => `<tr><td>${x.text(xs[i])}</td>${J.map((j) => `<td>${zAxis.text(z[i][j])}</td>`).join("")}</tr>`).join("")}</table></div>`;
}

// Giữ nội dung các ô trong tab này khi chuyển trang hoặc tải lại; đóng tab là mất. Trả về true nếu có dữ liệu cũ.
function remember(key, fields) {
  const id = (f) => f.id || f.name;
  let found = false;
  try {
    const old = JSON.parse(sessionStorage.getItem(key));
    if (old) { for (const f of fields) if (typeof old[id(f)] === "string") f.value = old[id(f)]; found = true; }
  } catch { /* không dùng được bộ nhớ của trình duyệt thì thôi */ }
  window.addEventListener("pagehide", () => {
    try { sessionStorage.setItem(key, JSON.stringify(Object.fromEntries(fields.map((f) => [id(f), f.value])))); } catch { /* như trên */ }
  });
  return found;
}

// Vẽ lại sau khi ngừng gõ, khi đổi cỡ cửa sổ và khi bấm Back.
function keepFresh(render) {
  let timer;
  const later = () => { clearTimeout(timer); timer = setTimeout(render, 150); };
  document.addEventListener("input", later);
  window.addEventListener("resize", later);
  window.addEventListener("pageshow", render);
  render();
}
