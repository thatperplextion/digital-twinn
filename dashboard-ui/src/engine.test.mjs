// Run: node src/engine.test.mjs
import assert from "node:assert/strict";
import { createFleet, analyze, repair, slope, whatIf, tick, parseCSV, sampleCSV, workOrdersCSV, CSV_HEADER, parseProducts, sampleProductsCSV, profit, PRODUCTS_HEADER, money } from "./engine.js";

assert.equal(slope([1, 2, 3, 4]), 1);
const fleet = createFleet();
const byId = Object.fromEntries(fleet.map((a) => [a.id, analyze(a)]));
for (const a of fleet) {
  const r = byId[a.id];
  assert.ok(r.health >= 0 && r.health <= 100, a.id);
  if (a.fault) {
    assert.equal(r.driver.key, a.fault, `${a.id} root cause should be ${a.fault}`);
    assert.ok(r.rec && r.rec.savings > 0, `${a.id} planned repair must beat failure`);
  } else assert.equal(r.status, "healthy", `${a.id} should be healthy`);
}
const sick = fleet.find((a) => a.fault);
const before = analyze(sick).health;
repair(sick);
for (let i = 0; i < 120; i++) tick(sick);
assert.ok(analyze(sick).health > before, "repair restores health");
const p = createFleet().find((a) => a.id === "P-102");
assert.ok(whatIf(p, 1.0).at(-1).health <= whatIf(p, 0.5).at(-1).health, "higher load degrades faster");
// Customer CSV: drifting vibration on PUMP-7 must be caught, FAN-2 stays healthy.
const imported = Object.fromEntries(parseCSV(sampleCSV()).map((a) => [a.id, a]));
assert.equal(imported["PUMP-7"].stepHours, 1);
const pump = analyze(imported["PUMP-7"]);
assert.equal(pump.driver.key, "vibration");
assert.ok(pump.rec && Number.isFinite(pump.rulHours), "imported drift gets a repair and a finite RUL");
assert.equal(analyze(imported["FAN-2"]).status, "healthy");
assert.throws(() => parseCSV("asset,value\nx,1"), /Missing column "sensor"/);
assert.throws(() => parseCSV(`${CSV_HEADER}\nA,t,not-a-date,1,,`), /Row 2/);
assert.equal(workOrdersCSV([{ at: "1", id: "A", action: 'say "hi", ok', saved: 5 }]).split("\n")[1], '1,A,"say ""hi"", ok",5');
// Profit twin: tariff on imported material squeezes margin; price-to-hold restores the margin %.
const prods = parseProducts(sampleProductsCSV());
const base = profit(prods), shocked = profit(prods, { tariff: 0.5 });
const valve = (p) => p.rows.find((r) => r.product === "Valve body");
assert.equal(valve(base).marginBefore, 33);
assert.ok(Math.abs(valve(shocked).unitCostAfter - 52 * 1.35) < 1e-9);
const v = valve(shocked);
assert.ok(Math.abs((v.priceToHoldMargin - v.unitCostAfter) / v.priceToHoldMargin - 33 / 85) < 1e-9);
assert.equal(base.machineCost["PUMP-7"], 33 * 40, "machine cost = best product margin per hour");
assert.ok(profit(prods, { material: 1 }).rows.some((r) => r.losing), "doubling material makes something lose money");
assert.throws(() => parseProducts(`${PRODUCTS_HEADER}\nA,M,1,2,3,1.5`), /import_share/);
assert.equal(money(-3364.4), "-$3,364");
console.log("engine ok", Object.entries(byId).map(([k, v]) => `${k}:${v.health}/${v.status}`).join(" "));
