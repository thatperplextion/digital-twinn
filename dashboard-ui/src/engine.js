// Predictive-maintenance twin engine. Pure functions, no React, so it is testable
// and can be swapped for live data from the dashboard API.

export const SENSORS = {
  vibration: { label: "Vibration", unit: "mm/s", base: 2.2, limit: 7.1 }, // ISO 10816 zone D
  temperature: { label: "Bearing temp", unit: "°C", base: 58, limit: 95 },
  current: { label: "Motor current", unit: "A", base: 41, limit: 60 },
  pressure: { label: "Discharge pressure", unit: "bar", base: 6.2, limit: 3.5, low: true },
};

const FAILURES = {
  vibration: { cause: "Bearing wear", fix: "Replace drive-end bearing", hours: 3, parts: 900 },
  temperature: { cause: "Lubrication breakdown", fix: "Re-grease and flush bearing housing", hours: 1, parts: 120 },
  current: { cause: "Winding insulation degrading", fix: "Megger test and rewind motor", hours: 6, parts: 2400 },
  pressure: { cause: "Impeller erosion / seal leak", fix: "Replace mechanical seal and inspect impeller", hours: 4, parts: 1300 },
};

const HISTORY = 120;

// Deterministic PRNG so the demo fleet looks the same on every load.
export function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export function createFleet(seed = 7) {
  const r = rng(seed);
  const specs = [
    ["P-101", "Cooling water pump", "Plant A · Line 1", 4200, null],
    ["P-102", "Boiler feed pump", "Plant A · Line 1", 9800, "vibration"],
    ["C-201", "Air compressor", "Plant A · Utilities", 6500, "temperature"],
    ["M-301", "Conveyor drive motor", "Plant B · Packing", 3100, null],
    ["P-401", "Slurry pump", "Plant B · Process", 12500, "pressure"],
    ["F-501", "ID fan motor", "Plant B · Boiler", 7400, "current"],
    ["P-103", "Condensate pump", "Plant A · Line 2", 2800, null],
    ["C-202", "Refrigeration compressor", "Plant C · Cold store", 8900, null],
  ];
  return specs.map(([id, name, site, downtimeCostPerHour, fault], i) => {
    const asset = {
      id, name, site, downtimeCostPerHour, fault,
      faultRate: fault ? 0.0015 + r() * 0.0015 : 0,
      wear: fault ? 0.25 + r() * 0.2 : r() * 0.1,
      load: 0.7 + r() * 0.2,
      sensors: SENSORS, stepHours: 1, simulated: true,
      history: Object.fromEntries(Object.keys(SENSORS).map((k) => [k, []])),
      seed: seed * 31 + i,
    };
    for (let t = 0; t < HISTORY; t++) tick(asset, r);
    return asset;
  });
}

// One time step (~1 hour of operation): wear grows, sensors respond, noise added.
export function tick(asset, r = Math.random) {
  if (asset.fault) asset.wear = Math.min(1.3, asset.wear + asset.faultRate * (0.5 + asset.load));
  if (!asset.simulated) return asset; // imported twins only change when new data arrives
  for (const [k, s] of Object.entries(asset.sensors)) {
    const drift = k === asset.fault ? asset.wear : asset.wear * 0.15;
    const span = s.limit - s.base;
    const noise = (r() - 0.5) * Math.abs(span) * 0.06;
    const v = s.base + span * drift * asset.load + noise;
    const h = asset.history[k];
    h.push(+v.toFixed(2));
    if (h.length > HISTORY) h.shift();
  }
  return asset;
}

// 0 = at limit, 1 = at baseline.
export function sensorHealth(s, value) {
  return Math.max(0, Math.min(1, (s.limit - value) / (s.limit - s.base)));
}

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const std = (a) => Math.sqrt(mean(a.map((x) => (x - mean(a)) ** 2))) || 1e-9;

// Least-squares slope of y over index.
export function slope(y) {
  const n = y.length, mx = (n - 1) / 2, my = mean(y);
  let num = 0, den = 0;
  y.forEach((v, i) => { num += (i - mx) * (v - my); den += (i - mx) ** 2; });
  return den ? num / den : 0;
}

export function analyze(asset) {
  const sensors = Object.entries(asset.sensors).map(([key, s]) => {
    const h = asset.history[key];
    const baseline = h.slice(0, Math.max(5, Math.floor(h.length / 4))), recent = h.slice(-10);
    const value = h[h.length - 1];
    const z = (mean(recent) - mean(baseline)) / std(baseline);
    // Hours until this sensor crosses its limit at the current trend.
    const sl = slope(h.slice(-48));
    const towardLimit = s.low ? -sl : sl;
    const gap = Math.max(0, s.low ? value - s.limit : s.limit - value);
    const hoursToLimit = towardLimit > 1e-6 ? (gap / towardLimit) * (asset.stepHours || 1) : Infinity;
    return { key, value, z, health: sensorHealth(s, value), hoursToLimit };
  });
  const health = Math.round(100 * Math.min(...sensors.map((s) => s.health)) ** 0.7);
  const driver = sensors.reduce((a, b) => (Math.abs(b.z) > Math.abs(a.z) ? b : a));
  const rulHours = Math.min(...sensors.map((s) => s.hoursToLimit));
  const anomalous = Math.abs(driver.z) > 3;
  const status = health < 40 || rulHours < 72 ? "critical" : health < 70 || anomalous ? "warning" : "healthy";
  const failure = anomalous
    ? FAILURES[driver.key] || { cause: `Abnormal ${asset.sensors[driver.key].label}`, fix: `Inspect ${asset.sensors[driver.key].label}`, hours: 2, parts: 500 }
    : null;
  const rec = failure && recommend(asset, failure, rulHours);
  const pct = Math.min(99, Math.round(100 / (1 + Math.exp((rulHours - 168) / 60))));
  return { sensors, health, driver, rulHours, anomalous, status, failure, rec, failureProbability7d: failure ? pct : 1 };
}

// Planned repair vs. letting it run to failure (unplanned is ~3x longer + collateral damage).
export function recommend(asset, failure, rulHours) {
  const labor = 85;
  const planned = failure.parts + failure.hours * labor + failure.hours * asset.downtimeCostPerHour * 0.25;
  const unplannedHours = failure.hours * 3 + 8;
  const unplanned = failure.parts * 2.5 + unplannedHours * labor + unplannedHours * asset.downtimeCostPerHour;
  const scheduleWithin = Number.isFinite(rulHours) ? Math.max(4, Math.floor(rulHours * 0.6)) : 336;
  return {
    action: failure.fix,
    why: failure.cause,
    planned: Math.round(planned),
    unplanned: Math.round(unplanned),
    savings: Math.round(unplanned - planned),
    scheduleWithin,
  };
}

// Executing a repair resets the fault's wear.
export function repair(asset) {
  asset.wear = 0.03;
  asset.fault = null;
  asset.faultRate = 0;
  return asset;
}

// What-if: project health forward at a different load without mutating the asset.
export function whatIf(asset, load, hours = 168) {
  const copy = structuredClone(asset);
  copy.load = load;
  const r = rng(copy.seed);
  const points = [];
  for (let t = 0; t <= hours; t += 4) {
    for (let i = 0; i < 4; i++) tick(copy, r);
    points.push({ t, health: analyze(copy).health });
  }
  return points;
}

export function fmtHours(h) {
  if (!Number.isFinite(h)) return "No failure trend";
  if (h < 48) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} days`;
}

export const money = (n) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US");

// ---- Customer data ----
// CSV columns: asset,sensor,timestamp,value[,limit][,unit]
// `limit` is the alarm/failure threshold. If it is missing, baseline mean + 6σ is used.
// A limit below the baseline marks a "low is bad" sensor (e.g. pressure).
export const CSV_HEADER = "asset,sensor,timestamp,value,limit,unit";
const MAX_POINTS = 500;

export function parseCSV(text) {
  const rows = text.trim().split(/\r?\n/).map((l) => l.split(",").map((c) => c.trim()));
  const head = rows.shift().map((h) => h.toLowerCase());
  const col = (n) => head.indexOf(n);
  for (const need of ["asset", "sensor", "timestamp", "value"])
    if (col(need) < 0) throw new Error(`Missing column "${need}". Expected: ${CSV_HEADER}`);
  const cell = (r, n) => (col(n) >= 0 ? r[col(n)] ?? "" : "");
  const byAsset = {};
  rows.forEach((r, i) => {
    const value = Number(cell(r, "value")), time = Date.parse(cell(r, "timestamp"));
    if (!cell(r, "asset") || !cell(r, "sensor") || cell(r, "value") === "" || !Number.isFinite(value) || Number.isNaN(time))
      throw new Error(`Row ${i + 2}: need asset, sensor, a valid timestamp and a numeric value`);
    const a = (byAsset[cell(r, "asset")] ??= {});
    const s = (a[cell(r, "sensor")] ??= { points: [], limit: NaN, unit: "" });
    s.points.push([time, value]);
    if (cell(r, "limit") !== "") s.limit = Number(cell(r, "limit"));
    if (cell(r, "unit")) s.unit = cell(r, "unit");
  });
  return Object.entries(byAsset).map(([id, sensorMap]) => {
    const sensors = {}, history = {};
    const steps = [];
    for (const [key, s] of Object.entries(sensorMap)) {
      const pts = s.points.sort((x, y) => x[0] - y[0]).slice(-MAX_POINTS);
      if (pts.length < 12) throw new Error(`${id}/${key}: need at least 12 readings, got ${pts.length}`);
      const vals = pts.map((p) => p[1]);
      const head = vals.slice(0, Math.max(5, Math.floor(vals.length / 4)));
      const base = mean(head);
      const limit = Number.isFinite(s.limit) ? s.limit : base + 6 * std(head);
      sensors[key] = { label: key, unit: s.unit, base, limit, low: limit < base };
      history[key] = vals;
      for (let i = 1; i < pts.length; i++) steps.push(pts[i][0] - pts[i - 1][0]);
    }
    steps.sort((x, y) => x - y);
    const stepHours = (steps[Math.floor(steps.length / 2)] || 3.6e6) / 3.6e6;
    return { id, name: id, site: "Imported", downtimeCostPerHour: 5000, sensors, history, stepHours, simulated: false };
  });
}

// Sample file a new customer can download, fill in and re-import.
export function sampleCSV() {
  const lines = [CSV_HEADER], start = Date.parse("2026-01-01T00:00:00Z"), r = rng(3);
  for (let h = 0; h < 96; h++) {
    const t = new Date(start + h * 3.6e6).toISOString();
    lines.push(`PUMP-7,vibration,${t},${(2 + (h > 50 ? (h - 50) * 0.08 : 0) + r() * 0.3).toFixed(2)},7.1,mm/s`);
    lines.push(`PUMP-7,temperature,${t},${(60 + r() * 2).toFixed(1)},95,°C`);
    lines.push(`FAN-2,current,${t},${(30 + r() * 1.5).toFixed(2)},45,A`);
  }
  return lines.join("\n");
}

// ---- Profit twin: link machines to the money they make ----
// CSV columns: product,machine,units_per_hour,price,material_cost,import_share
// import_share = fraction (0-1) of material cost that is imported and pays tariffs.
export const PRODUCTS_HEADER = "product,machine,units_per_hour,price,material_cost,import_share";

export function parseProducts(text) {
  const rows = text.trim().split(/\r?\n/).map((l) => l.split(",").map((c) => c.trim()));
  const head = rows.shift().map((h) => h.toLowerCase());
  for (const need of PRODUCTS_HEADER.split(","))
    if (!head.includes(need)) throw new Error(`Missing column "${need}". Expected: ${PRODUCTS_HEADER}`);
  return rows.map((r, i) => {
    const get = (n) => r[head.indexOf(n)];
    const num = (n) => {
      const v = Number(get(n));
      if (get(n) === "" || get(n) === undefined || !Number.isFinite(v) || v < 0) throw new Error(`Row ${i + 2}: "${n}" must be a number ≥ 0`);
      return v;
    };
    if (!get("product") || !get("machine")) throw new Error(`Row ${i + 2}: need product and machine`);
    const importShare = num("import_share");
    if (importShare > 1) throw new Error(`Row ${i + 2}: import_share must be between 0 and 1`);
    return { product: get("product"), machine: get("machine"), unitsPerHour: num("units_per_hour"), price: num("price"), materialCost: num("material_cost"), importShare };
  });
}

// Margin per product before and after a cost shock, and the price that keeps today's margin %.
// Each machine's downtime cost = margin per hour of the most valuable product it runs.
export function profit(products, { tariff = 0, material = 0 } = {}) {
  const rows = products.map((p) => {
    const after = p.materialCost * (1 + material) * (1 + p.importShare * tariff);
    const marginPct = p.price ? (p.price - p.materialCost) / p.price : 0;
    const newMargin = p.price - after;
    return {
      ...p,
      unitCostAfter: after,
      marginBefore: p.price - p.materialCost,
      marginAfter: newMargin,
      marginPctAfter: p.price ? newMargin / p.price : 0,
      perHourBefore: (p.price - p.materialCost) * p.unitsPerHour,
      perHourAfter: newMargin * p.unitsPerHour,
      priceToHoldMargin: marginPct < 1 ? after / (1 - marginPct) : after,
      losing: newMargin < 0,
    };
  });
  const machineCost = {};
  for (const r of rows) machineCost[r.machine] = Math.max(machineCost[r.machine] || 0, r.perHourAfter, 0);
  return { rows, machineCost };
}

export const DEMO_PRODUCTS = [
  ["Steam supply (per t)", "P-102", 12, 95, 38, 0.1],
  ["Process cooling (per MWh)", "P-101", 8, 140, 60, 0],
  ["Compressed air (per 1000 m³)", "C-201", 10, 60, 22, 0],
  ["Packed cartons", "M-301", 900, 4.2, 2.9, 0.6],
  ["Mineral slurry (per t)", "P-401", 40, 180, 120, 0.3],
  ["Boiler draft (per h)", "F-501", 1, 7400, 2100, 0],
  ["Frozen goods storage (pallet-day)", "C-202", 300, 18, 9.5, 0.2],
].map(([product, machine, unitsPerHour, price, materialCost, importShare]) => ({ product, machine, unitsPerHour, price, materialCost, importShare }));

export function sampleProductsCSV() {
  return [PRODUCTS_HEADER, "Valve body,PUMP-7,40,85,52,0.7", "Bracket,PUMP-7,120,12,7.5,0.5", "Fan housing,FAN-2,25,140,96,0.8"].join("\n");
}

const csvCell =(v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v);
export function workOrdersCSV(log) {
  return ["created,asset,action,avoided_cost_usd", ...log.map((l) => [l.at, l.id, l.action, l.saved].map(csvCell).join(","))].join("\n");
}
