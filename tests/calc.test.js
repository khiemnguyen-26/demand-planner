const test = require("node:test");
const assert = require("node:assert");
const c = require("../calc.js");

const TAHOE = [8000, 13000, 23000, 34000, 10000, 18000, 23000, 38000, 12000, 13000, 32000, 41000];
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ra ${got}, đáp án ${want}`);

const model = (key, y, params) => {
  const r = c.MODELS[key].run(y, params, c.MODELS[key].init(y, 4)), ts = c.trackingSignal(y, r.F).filter((x) => x !== null);
  return { next: r.next(1), ...r.end, ...c.errors(y, r.F), tsMin: Math.min(...ts), tsMax: Math.max(...ts) };
};
const RUN = {
  ma: ({ y, ...p }) => model("ma", y, p),
  ses: ({ y, ...p }) => model("ses", y, p),
  holt: ({ y, ...p }) => model("holt", y, p),
  winterInit: ({ y, p }) => c.winterInit(y, p),
  sesStep: ({ L, d, a }) => ({ next: c.MODELS.ses.run([d], { a }, { L }).next(1) }),
  errors: ({ y, F }) => c.errors(y, F),
  policy: (i) => c.inventoryPolicy(i),
};

// Đáp án in trong sách. Sách làm tròn trung gian nên mỗi ca có sai số chấp nhận riêng.
for (const k of require("./cases.json")) {
  test(`đáp án: ${k.source}`, () => {
    const got = RUN[k.fn]({ ...k.input, ...(k.input.y === "tahoe" ? { y: TAHOE } : {}) });
    for (const [name, want] of Object.entries(k.expected)) near(got[name], want, Math.abs(want) < 10 ? 0.02 : k.tolerance, name);
  });
}

test("Tahoe Salt, Winter: lệch 0,1% so với sách", () => {
  const init = c.winterInit(TAHOE, 4), r = c.MODELS.winter.run(TAHOE, { a: 0.05, b: 0.1, g: 0.1 }, init);
  [0.47, 0.68, 1.17, 1.67].forEach((s, i) => near(init.S[i], s, 0.006, `S${i + 1}`));
  near(r.end.L, 24791, 30, "L12"); near(r.end.T, 532, 2, "T12"); near(c.errors(TAHOE, r.F).mad, 1469, 10, "MAD");
  [11902, 17581, 30873, 44955].forEach((f, i) => near(r.next(i + 1), f, f * 0.006, `F${13 + i}`));
});

test("fill rate và cycle service level, Chopra 12-2 và 12-4", () => {
  const sigma = 500 * Math.SQRT2;
  near(c.cdf(1000 / sigma), 0.92, 0.005, "CSL");
  near(sigma * c.loss(1000 / sigma), 25, 0.2, "ESC");
});

test("ABC: % tích lũy theo ví dụ của Arnold, chương 9", () => {
  const value = [2200, 24000, 400, 1300, 6000, 250, 200, 3000, 400, 500];
  const { rows } = c.abcXyz(value.map((v, i) => ({ name: `P${i + 1}`, cost: 1, demand: [v / 2, v / 2] })), { cutA: 80, cutB: 96 });
  [62.75, 78.43, 86.27, 92.03, 95.42, 96.73, 97.78, 98.82, 99.48, 100].forEach((x, i) => near(rows[i].cum, x, 0.01, `mã ${i + 1}`));
  assert.strictEqual(rows.map((r) => r.abc).join(""), "AABBBCCCCC");
});

test("mã đứng đầu luôn thuộc A, mã không bán thuộc CZ", () => {
  const { rows } = c.abcXyz([{ name: "to", cost: 1, demand: [99, 99] }, { name: "nhỏ", cost: 1, demand: [0, 0] }]);
  assert.deepStrictEqual(rows.map((r) => r.abc + r.xyz), ["AX", "CZ"]);
});

test("phần thử không ảnh hưởng tới hệ số đem đi chấm điểm", () => {
  const y = Array.from({ length: 30 }, (_, i) => 100 + 7 * i + (i % 3) * 20), z = [...y];
  z[29] = 9999;
  const F = (d) => { const f = c.fit("holt", d.slice(0, 23), 1); return c.MODELS.holt.run(d, f.params, f.init).F; };
  assert.deepStrictEqual(F(y).slice(0, 29), F(z).slice(0, 29));
  assert.strictEqual(c.compareModels(y, 3).K, 3);
});

test("chuỗi đường thẳng có mùa vụ thì Winter dự báo đúng", () => {
  const S = [0.5, 1, 1.5, 1], y = Array.from({ length: 24 }, (_, i) => (1000 + 0 * i) * S[i % 4]);
  const r = c.compareModels(y, 4), w = r.rows.find((x) => x.key === "winter");
  near(w.run.next(1), 500, 1e-6, "kỳ 25"); near(w.run.next(3), 1500, 1e-6, "kỳ 27");
});

test("dữ liệu ngắn, toàn số 0 ở giữa, đi xuống không làm hỏng phép tính", () => {
  for (const y of [[0, 0, 0, 0, 0, 0, 0, 5], [5, 0, 0, 0, 0, 0, 0, 0], [90, 80, 70, 60, 50, 40, 30, 20, 10, 0], Array(12).fill(7)])
    for (const p of [1, 2, 4, 12]) {
      const r = c.compareModels(y, p), row = r.rows.find((x) => x.key === r.best), out = c.project(row, p, 12, 1.28);
      for (const x of out.points) assert.ok(Number.isFinite(x.f) && x.lo >= 0 && x.lo <= x.f && x.f <= x.hi, JSON.stringify([y, p, r.best, x]));
    }
});

test("Croston-SBA với nhu cầu đều 10 mỗi 2 kỳ", () => {
  const r = c.MODELS.sba.run([0, 10, 0, 10, 0, 10], { a: 0.1 }, {});
  near(r.next(1), 0.95 * 5, 1e-9, "dự báo");
  assert.strictEqual(r.F[0], null);
});

test("nhu cầu ngắt quãng không bị chọn mô hình dự báo toàn 0", () => {
  const y = [0, 12, 0, 0, 10, 0, 0, 14, 0, 9, 0, 0, 0, 11, 0, 0, 13, 0, 0, 12, 0, 10, 0, 0], r = c.compareModels(y, 1), row = r.rows.find((x) => x.key === r.best);
  assert.strictEqual(r.metric, "RMSE");
  assert.ok(row.run.next(1) > 2, `${r.best} dự báo ${row.run.next(1)}`);
});

test("phương án rẻ nhất không đắt hơn các phương án quanh nó", () => {
  const base = { demand: 1000, sd: 200, lead: 1, leadSd: 0.2, periods: 12, orderCost: 1.5e6, hold: 24000, shortCost: 30000, target: 0.95 }, r = c.inventoryPolicy(base), b = c.bestPolicy({ ...base, ...r });
  assert.ok(b.total <= r.total);
  for (const [dq, dz] of [[1.02, 0], [0.98, 0], [1, 0.03], [1, -0.03]]) assert.ok(c.policyCost({ ...base, ...r, Q: b.Q * dq, z: b.z + dz }).total >= b.total - 1e-6);
});

test("mô phỏng không treo khi lượng đặt rất nhỏ so với nhu cầu", () => {
  const r = c.simulate({ demand: 1e12, sd: 1e11, lead: 1, leadSd: 0.2, Q: 1e4, rop: 1.5e12 }, 100, 1);
  assert.ok(r.stock.every(Number.isFinite) && r.fill > 0 && r.fill <= 1);
});

test("mô phỏng dài khớp công thức fill rate", () => {
  const base = { demand: 1000, sd: 200, lead: 1, leadSd: 0, periods: 12, orderCost: 1.5e6, hold: 24000, target: 0.85 }, r = c.inventoryPolicy(base);
  near(c.simulate({ ...base, Q: r.Q, rop: r.rop }, 20000, 3, 50).fill, r.fill, 0.004, "fill rate");
});

test("đọc số kiểu Việt Nam và báo lỗi ô nhập", () => {
  assert.strictEqual(c.parseNumber("60,5"), 60.5);
  for (const bad of ["", "abc", "-1", "0", "1.500", "9".repeat(400)]) assert.ok(c.fieldProblem(bad), bad);
  assert.strictEqual(c.fieldProblem("0", { zero: true }), "");
});
