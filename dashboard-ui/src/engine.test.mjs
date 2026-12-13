// Run: node src/engine.test.mjs
import assert from "node:assert/strict";
import { createFleet, analyze, repair, slope, whatIf, tick } from "./engine.js";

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
console.log("engine ok", Object.entries(byId).map(([k, v]) => `${k}:${v.health}/${v.status}`).join(" "));
