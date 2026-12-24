// Công thức của Demand Planner. Ký hiệu và cách khởi tạo theo Chopra, Supply Chain Management, chương 7, 11, 12.
// Quy ước sai số: E = dự báo - thực tế. E dương nghĩa là dự báo cao hơn nhu cầu.

const sum = (a) => a.reduce((s, x) => s + x, 0);
const mean = (a) => sum(a) / a.length;

// ---- Dự báo ----

// Hồi quy tuyến tính theo thời gian t = 1, 2, ...; points là [t, giá trị].
function regress(points) {
  const mt = mean(points.map((p) => p[0])), my = mean(points.map((p) => p[1]));
  const T = sum(points.map(([t, y]) => (t - mt) * (y - my))) / sum(points.map(([t]) => (t - mt) ** 2));
  return { L: my - T * mt, T };
}

// Khởi tạo Winter: khử mùa vụ bằng trung bình trượt có tâm, hồi quy, rồi lấy trung bình hệ số mùa vụ.
function winterInit(y, p) {
  if (p < 2 || y.length < 2 * p) return null;
  const half = Math.floor(p / 2), points = [];
  for (let i = half; i + half < y.length; i++) {
    const w = y.slice(i - half, i + half + 1);
    points.push([i + 1, p % 2 ? mean(w) : (sum(w) - (w[0] + w[p]) / 2) / p]);
  }
  const { L, T } = regress(points), groups = Array.from({ length: p }, () => []);
  for (let i = 0; i < y.length; i++) {
    const base = L + T * (i + 1);
    if (base <= 0) return null;
    groups[i % p].push(y[i] / base);
  }
  return { L, T, S: groups.map(mean) };
}

// Mỗi mô hình: init(lịch sử, chu kỳ) trả về trạng thái đầu hoặc null; run trả về dự báo một bước F và hàm next(h).
const GRID = [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
const MODELS = {
  naive: {
    name: "Naive", grid: () => [{}], init: () => ({}),
    run: (y) => ({ F: y.map((_, i) => (i ? y[i - 1] : null)), next: () => y[y.length - 1] }),
    spread: (h) => h,
  },
  snaive: {
    name: "Seasonal naive", grid: () => [{}], init: (y, p) => (p > 1 && y.length >= p ? { p } : null),
    run: (y, _, { p }) => ({ F: y.map((_, i) => (i >= p ? y[i - p] : null)), next: (h) => y[y.length - p + ((h - 1) % p)] }),
    spread: (h, _, p) => Math.ceil(h / p),
  },
  ma: {
    name: "Moving average", grid: (n) => [2, 3, 4, 5, 6].filter((N) => N <= n / 2).map((N) => ({ N })), init: () => ({}),
    run: (y, { N }) => ({ F: y.map((_, i) => (i >= N ? mean(y.slice(i - N, i)) : null)), next: () => mean(y.slice(-N)) }),
    spread: (h, { N }) => 1 + 1 / N,
  },
  ses: {
    name: "Exponential smoothing", grid: () => GRID.map((a) => ({ a })), init: (y) => ({ L: mean(y) }),
    run(y, { a }, { L }) {
      const F = y.map((d) => { const f = L; L = a * d + (1 - a) * L; return f; });
      return { F, next: () => L, end: { L } };
    },
    spread: (h, { a }) => 1 + (h - 1) * a * a,
  },
  holt: {
    name: "Holt (xu hướng)", grid: () => GRID.flatMap((a) => GRID.map((b) => ({ a, b }))),
    init: (y) => regress(y.map((d, i) => [i + 1, d])),
    run(y, { a, b }, { L, T }) {
      const F = y.map((d) => {
        const f = L + T, L1 = a * d + (1 - a) * f;
        T = b * (L1 - L) + (1 - b) * T; L = L1;
        return f;
      });
      return { F, next: (h) => L + h * T, end: { L, T } };
    },
    spread(h, { a, b }) { let v = 1; for (let j = 1; j < h; j++) v += (a + a * b * j) ** 2; return v; },
  },
  winter: {
    name: "Winter (xu hướng + mùa vụ)", grid: () => GRID.flatMap((a) => GRID.flatMap((b) => GRID.map((g) => ({ a, b, g })))),
    init: winterInit,
    run(y, { a, b, g }, init) {
      let { L, T } = init;
      const S = [...init.S], p = S.length, F = [];
      for (let i = 0; i < y.length; i++) {
        const s = S[i];
        F.push((L + T) * s);
        const L1 = s > 0 ? a * (y[i] / s) + (1 - a) * (L + T) : L + T;
        T = b * (L1 - L) + (1 - b) * T; L = L1;
        S.push(L > 0 ? g * (y[i] / L) + (1 - g) * s : s);
      }
      return { F, next: (h) => (L + h * T) * S[y.length + ((h - 1) % p)], end: { L, T, S: S.slice(-p) } };
    },
    spread(h, { a, b, g }, p) { let v = 1; for (let j = 1; j < h; j++) v += (a + a * b * j + (j % p ? 0 : g * (1 - a))) ** 2; return v; },
  },
  sba: {
    name: "Croston-SBA (nhu cầu ngắt quãng)", grid: () => [0.05, 0.1, 0.15, 0.2, 0.3].map((a) => ({ a })), init: (y) => (adi(y) >= 1.32 && y.some((d) => d > 0) ? {} : null),
    run(y, { a }) {
      let z = null, gap = null, wait = 0;
      const f = () => (z === null ? null : (1 - a / 2) * z / gap);
      const F = y.map((d) => {
        const now = f();
        wait++;
        if (d > 0) { z = z === null ? d : a * d + (1 - a) * z; gap = gap === null ? wait : a * wait + (1 - a) * gap; wait = 0; }
        return now;
      });
      return { F, next: f };
    },
    spread: (h, { a }) => 1 + (h - 1) * a * a,
  },
};

// Khoảng cách trung bình giữa các kỳ có nhu cầu.
function adi(y) { return y.length / y.filter((d) => d > 0).length; }

// Phân loại Syntetos-Boylan: ngưỡng ADI 1,32 và CV² 0,49 (CV tính trên các kỳ có nhu cầu).
function demandPattern(y) {
  const pos = y.filter((d) => d > 0);
  if (!pos.length) return { adi: Infinity, cv2: 0, name: "Không có nhu cầu" };
  const m = mean(pos), cv2 = pos.length > 1 ? sum(pos.map((d) => (d - m) ** 2)) / (pos.length - 1) / m ** 2 : 0, a = adi(y);
  return { adi: a, cv2, name: a < 1.32 ? (cv2 < 0.49 ? "Smooth (đều)" : "Erratic (thất thường)") : cv2 < 0.49 ? "Intermittent (ngắt quãng)" : "Lumpy (ngắt quãng, lượng thất thường)" };
}

// Các thước đo sai số trên những kỳ có dự báo, từ vị trí from.
function errors(y, F, from = 0) {
  const e = [], d = [];
  for (let i = from; i < y.length; i++) if (F[i] !== null && F[i] !== undefined) { e.push(F[i] - y[i]); d.push(y[i]); }
  if (!e.length) return null;
  const abs = e.map(Math.abs), mad = mean(abs), total = sum(d);
  return {
    n: e.length, mad, mse: mean(e.map((x) => x * x)), bias: sum(e),
    mape: d.every((x) => x > 0) ? mean(abs.map((x, i) => x / d[i])) : null,
    wape: total > 0 ? sum(abs) / total : null,
    ts: mad > 0 ? sum(e) / mad : 0,
  };
}

// Tracking signal từng kỳ: tổng sai số tích lũy / MAD tính đến kỳ đó.
function trackingSignal(y, F) {
  let cum = 0, abs = 0, n = 0;
  return y.map((d, i) => {
    if (F[i] === null) return null;
    cum += F[i] - d; abs += Math.abs(F[i] - d); n++;
    return abs > 0 ? cum / (abs / n) : 0;
  });
}

// Chọn hệ số làm nhỏ nhất MSE một bước trên y.
function fit(key, y, p, fixed) {
  const m = MODELS[key], init = m.init(y, p);
  if (!init) return null;
  let best = null;
  for (const params of fixed ? [fixed] : m.grid(y.length)) {
    const e = errors(y, m.run(y, params, init).F);
    if (e && Number.isFinite(e.mse) && (!best || e.mse < best.mse)) best = { params, mse: e.mse };
  }
  return best && { params: best.params, init };
}

// So các mô hình bằng holdout: hệ số và trạng thái đầu chỉ lấy từ phần huấn luyện, rồi dự báo một bước qua phần thử.
function compareModels(y, p, manual = {}) {
  const K = Math.max(2, Math.min(p > 1 ? p : 6, Math.floor(y.length / 4))), cut = y.length - K, train = y.slice(0, cut);
  const rows = Object.entries(MODELS).map(([key, m]) => {
    const f = fit(key, train, p, manual[key]);
    const test = f && errors(y, m.run(y, f.params, f.init).F, cut);
    const full = fit(key, y, p, manual[key]);
    if (!full) return { key, name: m.name, skip: true };
    const r = m.run(y, full.params, full.init);
    return { key, name: m.name, test: test && test.n === K ? test : null, params: full.params, init: full.init, run: r, all: errors(y, r.F) };
  });
  // Nhu cầu ngắt quãng: MAD nhỏ nhất ở trung vị, tức là thưởng cho dự báo bằng 0; RMSE thì hướng về trung bình.
  const metric = adi(y) >= 1.32 ? "RMSE" : "MAD";
  for (const r of rows) if (r.test) r.score = metric === "MAD" ? r.test.mad : Math.sqrt(r.test.mse);
  const base = rows[0].score;
  for (const r of rows) if (r.test) r.fva = base > 0 ? 1 - r.score / base : null;
  // Khi ngắt quãng, Naive chỉ làm mốc so sánh vì kỳ trước thường bằng 0.
  const pool = rows.filter((r) => r.test && (metric === "MAD" || (r.key !== "naive" && r.key !== "snaive")));
  const best = pool.reduce((a, r) => (r.score < a.score - 1e-9 ? r : a));
  return { rows, best: best.key, K, metric };
}

// Sai số của mô hình mùa vụ thường lớn hơn ở mùa cao điểm. So likelihood chuẩn của hai giả định:
// sai số cùng cỡ mọi kỳ, hay sai số tỷ lệ với mức dự báo. Trả về sai số tương đối nếu giả định sau hợp hơn, nếu không thì null.
function relativeError(y, F) {
  const at = F.map((_, i) => i).filter((i) => F[i] !== null);
  if (!at.length || at.some((i) => F[i] <= 0)) return null;
  const abs = mean(at.map((i) => (y[i] - F[i]) ** 2)), rel = mean(at.map((i) => (y[i] / F[i] - 1) ** 2));
  return rel > 0 && Math.log(rel) / 2 + mean(at.map((i) => Math.log(F[i]))) < Math.log(abs) / 2 ? Math.sqrt(rel) : null;
}

// Dự báo H kỳ tới kèm khoảng dự báo xấp xỉ ±z·sigma·√(hệ số lan truyền sai số).
function project(row, p, H, z, y) {
  const sigma = Math.sqrt(Math.max(row.all.mse, row.test ? row.test.mse : 0)), m = MODELS[row.key];
  const rel = y && (row.key === "winter" || row.key === "snaive") ? relativeError(y, row.run.F) : null, grow = rel && sigma / Math.sqrt(row.all.mse);
  return {
    sigma,
    points: Array.from({ length: H }, (_, i) => {
      const f = Math.max(0, row.run.next(i + 1)), w = z * (rel && f > 0 ? rel * grow * f : sigma) * Math.sqrt(m.spread(i + 1, row.params, p));
      return { f, lo: Math.max(0, f - w), hi: f + w };
    }),
  };
}

// ---- Tồn kho ----

const pdf = (z) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);

// Hàm phân phối chuẩn tắc tích lũy: chuỗi quanh 0, liên phân số ở đuôi.
function cdf(z) {
  const x = Math.abs(z);
  let tail;
  if (x > 38) tail = 0;
  else if (x < 3) {
    let term = x, s = x;
    for (let k = 1; k < 60; k++) { term *= x * x / (2 * k + 1); s += term; }
    tail = 0.5 - pdf(x) * s;
  } else {
    let f = 0;
    for (let k = 60; k > 0; k--) f = k / (x + f);
    tail = pdf(x) / (x + f);
  }
  return z > 0 ? 1 - tail : tail;
}

// Tìm nghiệm của hàm giảm f(z) = 0 bằng chia đôi.
function bisect(f, lo, hi) {
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
const zOf = (csl) => bisect((z) => csl - cdf(z), -9, 9);

// Phần thiếu kỳ vọng chuẩn hóa: ESC = sigma · loss(z).
const loss = (z) => pdf(z) - z * (1 - cdf(z));

// demand, sd: nhu cầu và sigma mỗi kỳ; lead, leadSd: tính theo kỳ; periods: số kỳ mỗi năm;
// hold: chi phí giữ một đơn vị mỗi năm; target: tỷ lệ 0-1; basis: "csl" hoặc "fill".
function inventoryPolicy({ demand, sd, lead, leadSd = 0, periods, orderCost, hold, shortCost = 0, target, basis = "csl", q }) {
  const annual = demand * periods, eoq = Math.sqrt(2 * annual * orderCost / hold), Q = q || eoq;
  const mu = demand * lead, sigma = Math.sqrt(lead * sd * sd + (demand * leadSd) ** 2);
  const z = sigma === 0 ? 0 : basis === "csl" ? zOf(target) : bisect((x) => loss(x) - (1 - target) * Q / sigma, -Q / sigma - 9, 9);
  return { annual, eoq, Q, mu, sigma, z, ...policyCost({ annual, Q, mu, sigma, z, orderCost, hold, shortCost }) };
}

function policyCost({ annual, Q, mu, sigma, z, orderCost, hold, shortCost }) {
  const ss = z * sigma, esc = sigma * loss(z), orders = annual / Q;
  const ordering = orders * orderCost, holding = (Q / 2 + ss) * hold, shortage = orders * esc * shortCost;
  return { ss, rop: mu + ss, esc, csl: sigma ? cdf(z) : 1, fill: Math.max(0, 1 - esc / Q), orders, average: Q / 2 + ss, ordering, holding, shortage, total: ordering + holding + shortage };
}

// Cặp (Q, z) có tổng chi phí thấp nhất, lặp theo mô hình (Q, R) có backorder; null nếu không có chi phí thiếu hàng.
function bestPolicy(p) {
  if (!(p.shortCost > 0) || !(p.sigma > 0)) return null;
  let Q = p.eoq, z = 0;
  for (let i = 0; i < 200; i++) {
    const miss = Q * p.hold / (p.shortCost * p.annual);
    if (miss >= 1) return null;
    z = zOf(1 - miss);
    Q = Math.sqrt(2 * p.annual * (p.orderCost + p.shortCost * p.sigma * loss(z)) / p.hold);
  }
  return { Q, z, ...policyCost({ ...p, Q, z }) };
}

// Bộ sinh số ngẫu nhiên có hạt giống (mulberry32) để mỗi lần mô phỏng lặp lại được.
function random(seed) {
  const u = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { u, normal: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) };
}

// Mô phỏng chính sách (Q, ROP), mỗi kỳ chia thành steps bước, thiếu hàng thì nợ lại (backorder).
// Không cắt nhu cầu âm của từng bước về 0, vì làm vậy sẽ đội nhu cầu trung bình lên.
function simulate({ demand, sd, lead, leadSd = 0, Q, rop }, n, seed, steps = 20) {
  const r = random(seed), stock = [], pipeline = [];
  let on = Math.max(rop, 0) + Q / 2, asked = 0, short = 0, cycles = 0, bad = 0, lastArrival = 0, coming = 0;
  for (let t = 0; t < n * steps; t++) {
    while (pipeline.length && pipeline[0].at <= t) {
      const { orders } = pipeline.shift(), got = orders * Q;
      cycles += orders; if (on < 0) bad += Math.min(orders, Math.ceil(-on / Q));
      short += Math.max(0, -on) - Math.max(0, -on - got); on += got; coming -= got;
    }
    const d = demand / steps + sd / Math.sqrt(steps) * r.normal();
    asked += d;
    on -= d;
    if (on + coming <= rop) {
      // Q nhỏ hơn nhu cầu một bước thì gộp nhiều đơn vào một lần đặt.
      const orders = Math.floor((rop - on - coming) / Q) + 1;
      // Đơn đặt sau không về trước đơn đặt trước.
      lastArrival = Math.max(lastArrival, t + 1 + Math.max(0, lead + leadSd * r.normal()) * steps);
      pipeline.push({ at: lastArrival, orders }); coming += orders * Q;
    }
    stock.push(on);
  }
  return { stock, steps, fill: asked > 0 ? 1 - short / asked : 1, cycles, bad };
}

// ---- ABC-XYZ ----

// items: {name, cost, demand: [...]}; cutA, cutB là % giá trị tích lũy; cutX, cutY là ngưỡng CV.
// Mã nằm vắt qua ngưỡng thuộc nhóm chứa phần lớn hơn của nó (xét điểm giữa), để danh sách ngắn không xếp mã lớn vào C.
// Quy tắc này khớp ví dụ chương 9 và bài 9.17 của Arnold với ngưỡng 80/95.
function abcXyz(items, { cutA = 80, cutB = 95, cutX = 0.5, cutY = 1 } = {}) {
  const rows = items.map((it) => {
    const units = sum(it.demand), m = units / it.demand.length;
    const cv = m > 0 && it.demand.length > 1 ? Math.sqrt(sum(it.demand.map((d) => (d - m) ** 2)) / (it.demand.length - 1)) / m : null;
    return { name: it.name, units, value: units * it.cost, cv };
  }).sort((a, b) => b.value - a.value);
  const total = sum(rows.map((r) => r.value));
  let cum = 0;
  rows.forEach((r, i) => {
    const middle = total ? (cum + r.value / 2) / total * 100 : 0;
    cum += r.value;
    r.share = total ? r.value / total * 100 : 0;
    r.cum = total ? cum / total * 100 : 0;
    r.abc = r.value > 0 && (i === 0 || middle <= cutA + 1e-9) ? "A" : r.value > 0 && middle <= cutB + 1e-9 ? "B" : "C";
    r.xyz = r.cv === null ? "Z" : r.cv <= cutX ? "X" : r.cv <= cutY ? "Y" : "Z";
  });
  return { rows, total };
}

// ---- Phần dùng chung cho ô nhập, lấy từ logistics-calc. Thường không cần sửa. ----

// Nhận dấu phẩy hoặc chấm thập phân; từ chối kiểu dễ nhầm với hàng nghìn như 1.500.
function parseNumber(text, small = false) {
  const s = String(text).trim();
  if (!/^\d+([.,]\d+)?$/.test(s) || (!small && /^[1-9]\d{0,2}[.,]\d{3}$/.test(s))) return NaN;
  return Number(s.replace(",", "."));
}

function fieldProblem(text, { integer = false, zero = false, small = false } = {}) {
  const s = String(text).trim(), n = parseNumber(s, small);
  if (!s) return "chưa nhập";
  if (Number.isNaN(n) && /^[1-9]\d{0,2}([.,]\d{3})+$/.test(s)) return "không gõ dấu phân cách hàng nghìn";
  if (!Number.isFinite(n)) return "không phải số hợp lệ";
  if (n > 1e12) return "số quá lớn";
  if (n === 0 && !zero) return "phải lớn hơn 0";
  if (integer && !Number.isInteger(n)) return "phải là số nguyên";
  return "";
}

// Đọc lịch sử nhu cầu: một cột (mỗi dòng một số) hoặc một hàng (cách nhau bằng tab, chấm phẩy hay dấu cách).
// Ô trống và dòng nhiều số bị báo lỗi, vì tự bỏ qua sẽ làm lệch kỳ mà người dùng không biết.
function parseSeries(text) {
  const blank = text.match(/^\s*/)[0];
  const lines = text.slice(blank.lastIndexOf("\n") + 1).trimEnd().split(/\r?\n/), column = lines.length > 1;
  if (!column && lines[0].endsWith(";")) lines[0] = lines[0].slice(0, -1);
  const cells = column ? lines.map((s) => s.trim()) : lines[0].trim().split(/[\t;]/.test(lines[0]) ? /[\t;]/ : / +/).map((s) => s.trim());
  if (cells.length === 1 && !cells[0]) return { values: [] };
  const values = [];
  for (const [i, s] of cells.entries()) {
    const where = `${column ? "Dòng" : "Giá trị thứ"} ${i + 1}`, parts = s.split(/[\s;]+/).filter(Boolean);
    if (!s) return { error: `${where} đang trống: kỳ không bán thì ghi 0, kỳ thiếu số liệu thì điền ước lượng.` };
    if (parts.length > 1 && parts.every((x) => /^[\d.,]+$/.test(x))) return { error: `${where} ("${s.slice(0, 20)}") có ${parts.length} số: chỉ dán một cột số bán, và không để dấu cách trong số.` };
    const why = fieldProblem(s, { zero: true });
    if (why) return { error: `${where} ("${s.slice(0, 20)}"): ${why}.` };
    values.push(parseNumber(s));
  }
  return { values };
}

function checkInputs(inputs, rowName, options) {
  const problems = [];
  for (const input of inputs) {
    const why = fieldProblem(input.value, options[input.name]);
    input.setAttribute("aria-invalid", why ? "true" : "false");
    if (!why) continue;
    const tr = input.closest("tr"), label = input.getAttribute("aria-label") || input.labels[0].textContent.trim();
    problems.push(`${tr ? `${rowName} ${tr.sectionRowIndex + 1}, ` : ""}${label}: ${why}.`);
  }
  const more = problems.length - 3;
  return problems.slice(0, 3).join(" ") + (more > 0 ? ` Còn ${more} ô khác cần sửa.` : "");
}

function removeRow(tr) {
  const next = tr.nextElementSibling || tr.previousElementSibling;
  if (!next) return;
  tr.remove();
  next.querySelector("button").focus();
}

if (typeof module !== "undefined") module.exports = { MODELS, regress, winterInit, demandPattern, errors, trackingSignal, fit, compareModels, project, cdf, zOf, loss, inventoryPolicy, policyCost, bestPolicy, simulate, abcXyz, parseNumber, fieldProblem, parseSeries };
