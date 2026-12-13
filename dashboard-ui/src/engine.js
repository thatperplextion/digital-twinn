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
  for (const [k, s] of Object.entries(SENSORS)) {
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
export function sensorHealth(key, value) {
  const s = SENSORS[key];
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
  const sensors = Object.keys(SENSORS).map((key) => {
    const h = asset.history[key];
    const baseline = h.slice(0, 30), recent = h.slice(-10);
    const value = h[h.length - 1];
    const z = (mean(recent) - mean(baseline)) / std(baseline);
    // Hours until this sensor crosses its limit at the current trend.
    const sl = slope(h.slice(-48));
    const towardLimit = SENSORS[key].low ? -sl : sl;
    const gap = Math.abs(SENSORS[key].limit - value);
    const hoursToLimit = towardLimit > 1e-6 ? gap / towardLimit : Infinity;
    return { key, value, z, health: sensorHealth(key, value), hoursToLimit };
  });
  const health = Math.round(100 * Math.min(...sensors.map((s) => s.health)) ** 0.7);
  const driver = sensors.reduce((a, b) => (Math.abs(b.z) > Math.abs(a.z) ? b : a));
  const rulHours = Math.min(...sensors.map((s) => s.hoursToLimit));
  const anomalous = Math.abs(driver.z) > 3;
  const status = health < 40 || rulHours < 72 ? "critical" : health < 70 || anomalous ? "warning" : "healthy";
  const failure = anomalous ? FAILURES[driver.key] : null;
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

export const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
