import { useEffect, useMemo, useRef, useState } from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { createFleet, tick, analyze, repair, whatIf, fmtHours, money, parseCSV, sampleCSV, workOrdersCSV, CSV_HEADER, parseProducts, profit, DEMO_PRODUCTS, sampleProductsCSV, PRODUCTS_HEADER } from "./engine";

const TONE = {
  healthy: "text-emerald-400 bg-emerald-400/10 border-emerald-400/30",
  warning: "text-amber-400 bg-amber-400/10 border-amber-400/30",
  critical: "text-red-400 bg-red-400/10 border-red-400/30",
};
const STORE = "twin-copilot:v1";
const btn = "px-3 py-1.5 rounded-full text-xs font-medium";
const primary = `${btn} bg-white text-black`;
const ghost = `${btn} border border-white/15 text-zinc-200 hover:border-white/40`;

// Everything stays in this browser: no customer data leaves the machine.
function load() {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
}
function save(state) {
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* private mode or quota: app still works */ }
}
function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

function useBackendOnline() {
  const [online, setOnline] = useState(false);
  useEffect(() => {
    const check = () => fetch("/api/v1/health").then((r) => setOnline(r.ok)).catch(() => setOnline(false));
    check();
    const id = setInterval(check, 15000);
    return () => clearInterval(id);
  }, []);
  return online;
}

export default function App() {
  const saved = useMemo(load, []);
  const [mode, setMode] = useState(saved.mode || null); // null = onboarding, "demo", "mine"
  const [mine, setMine] = useState(saved.mine || []);
  const [demo, setDemo] = useState(() => createFleet());
  const [log, setLog] = useState(saved.log || []);
  const [selected, setSelected] = useState(null);
  const [running, setRunning] = useState(true);
  const [error, setError] = useState("");
  const [myProducts, setMyProducts] = useState(saved.products || []);
  const [shock, setShock] = useState({ tariff: 0, material: 0 });
  const fileRef = useRef();
  const productRef = useRef();
  const online = useBackendOnline();

  useEffect(() => save({ mode, mine, log, products: myProducts }), [mode, mine, log, myProducts]);
  useEffect(() => {
    if (mode !== "demo" || !running) return;
    const id = setInterval(() => setDemo((f) => f.map((a) => tick(structuredClone(a)))), 1500);
    return () => clearInterval(id);
  }, [mode, running]);

  const setFleet = mode === "mine" ? setMine : setDemo;
  const products = mode === "mine" ? myProducts : DEMO_PRODUCTS;
  const pm = useMemo(() => profit(products, shock), [products, shock]);
  // Downtime cost comes from real product margins when we have them, not from a guess.
  const fleet = useMemo(() => (mode === "mine" ? mine : demo).map((a) =>
    pm.machineCost[a.id] != null ? { ...a, downtimeCostPerHour: pm.machineCost[a.id], costFromMargins: true } : a), [mode, mine, demo, pm]);
  const results = useMemo(() => Object.fromEntries(fleet.map((a) => [a.id, analyze(a)])), [fleet]);

  const importProducts = async (file) => {
    if (!file) return;
    try {
      setMyProducts(parseProducts(await file.text()));
      setError("");
    } catch (e) {
      setError(e.message);
    }
    productRef.current.value = "";
  };

  const importFile = async (file) => {
    if (!file) return;
    try {
      const twins = parseCSV(await file.text());
      // Re-importing an asset replaces its data but keeps the cost the user set.
      setMine((cur) => {
        const keep = Object.fromEntries(cur.map((a) => [a.id, a]));
        const next = twins.map((t) => ({ ...t, downtimeCostPerHour: keep[t.id]?.downtimeCostPerHour ?? t.downtimeCostPerHour, name: keep[t.id]?.name ?? t.name, site: keep[t.id]?.site ?? t.site }));
        return [...cur.filter((a) => !next.some((n) => n.id === a.id)), ...next];
      });
      setMode("mine");
      setSelected(twins[0].id);
      setError("");
    } catch (e) {
      setError(e.message);
    }
    fileRef.current.value = "";
  };

  const fix = (id) => {
    const r = results[id].rec;
    setFleet((f) => f.map((a) => (a.id !== id ? a : a.simulated ? repair(structuredClone(a)) : { ...a, scheduled: r.action })));
    setLog((l) => [{ id, action: r.action, saved: r.savings, at: new Date().toLocaleString() }, ...l]);
  };
  const updateAsset = (id, patch) => setFleet((f) => f.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const removeAsset = (id) => { setMine((f) => f.filter((a) => a.id !== id)); setSelected(null); };

  const header = (
    <header className="border-b border-white/5 px-4 sm:px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
      <div>
        <h1 className="font-serif text-2xl text-white">Twin Copilot</h1>
        <p className="text-xs text-zinc-500">The profit twin for your plant: what to fix, what to reprice, and what each move is worth.</p>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => importFile(e.target.files[0])} />
        <input ref={productRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => importProducts(e.target.files[0])} />
        {mode && (
          <>
            {(online || mode === "mine") && (
              <span className={`${btn} border ${online ? TONE.healthy : "text-zinc-400 border-white/10"}`}>
                {online ? "Backend live" : "Stored on this device only"}
              </span>
            )}
            <div className="flex rounded-full border border-white/15 p-0.5">
              {["demo", "mine"].map((m) => (
                <button key={m} onClick={() => { setMode(m); setSelected(null); }}
                  className={`${btn} ${mode === m ? "bg-white text-black" : "text-zinc-300"}`}>{m === "demo" ? "Demo" : "My plant"}</button>
              ))}
            </div>
            {mode === "demo" && <button onClick={() => setRunning((r) => !r)} className={ghost}>{running ? "Pause" : "Resume"}</button>}
            {mode === "mine" && <button onClick={() => productRef.current.click()} className={ghost}>Import products</button>}
            <button onClick={() => fileRef.current.click()} className={primary}>Import sensors</button>
          </>
        )}
      </div>
    </header>
  );

  if (!mode || (mode === "mine" && !mine.length)) {
    return (
      <div className="min-h-screen bg-[#0b0b0d] text-zinc-200">
        {header}
        <main className="max-w-2xl mx-auto px-4 py-16 space-y-8">
          <div className="space-y-3">
            <h2 className="font-serif text-4xl text-white leading-tight">See what every machine and every cost change does to your profit.</h2>
            <p className="text-zinc-400">
              Twin Copilot is a profit twin for small and mid-size plants. It links each machine to the products it makes,
              so you know which breakdown costs the most, which products lose money when tariffs or material prices rise,
              and what to fix or reprice first. It runs on the sensor logs and product sheet you already have. No hardware, and your data never leaves this browser.
            </p>
          </div>
          {error && <ErrorBox error={error} />}
          <div className="grid sm:grid-cols-2 gap-3">
            <Step n="1" title="Export your readings" body={<>From your SCADA, historian or PLC logger, as CSV with columns <code className="text-zinc-300 break-all">{CSV_HEADER}</code>.</>} />
            <Step n="2" title="Add your products (optional)" body={<>One row per product: <code className="text-zinc-300 break-all">{PRODUCTS_HEADER}</code>. Turns guesses into real downtime cost and margin alerts.</>} />
          </div>
          <div className="flex gap-2 flex-wrap">
            <button onClick={() => fileRef.current.click()} className={primary}>Import my CSV</button>
            <button onClick={() => download("twin-copilot-sample.csv", sampleCSV())} className={ghost}>Sample sensor CSV</button>
            <button onClick={() => download("twin-copilot-products.csv", sampleProductsCSV())} className={ghost}>Sample products CSV</button>
            <button onClick={() => { setMode("demo"); setSelected("P-102"); }} className={ghost}>Explore the demo plant</button>
          </div>
        </main>
      </div>
    );
  }

  const ranked = [...fleet].sort((a, b) => results[a.id].rulHours - results[b.id].rulHours || results[a.id].health - results[b.id].health);
  const atRisk = ranked.filter((a) => results[a.id].rec && !a.scheduled);
  const exposure = atRisk.reduce((s, a) => s + results[a.id].rec.unplanned, 0);
  const savings = atRisk.reduce((s, a) => s + results[a.id].rec.savings, 0);
  const avgHealth = Math.round(fleet.reduce((s, a) => s + results[a.id].health, 0) / fleet.length);
  const asset = fleet.find((a) => a.id === selected) || ranked[0];

  return (
    <div className="min-h-screen bg-[#0b0b0d] text-zinc-200">
      {header}
      <main className="px-4 sm:px-6 py-6 space-y-6 max-w-7xl mx-auto">
        {error && <ErrorBox error={error} onClose={() => setError("")} />}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label="Fleet health" value={`${avgHealth}%`} />
          <Kpi label="Assets needing action" value={atRisk.length} tone={atRisk.length ? "text-amber-400" : ""} />
          <Kpi label="Breakdown cost at risk" value={money(exposure)} tone={exposure ? "text-red-400" : ""} />
          <Kpi label="Saved by acting now" value={money(savings)} tone="text-emerald-400" />
        </section>

        {atRisk.length > 0 && (
          <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <h2 className="font-serif text-lg text-white mb-3">Do this next</h2>
            <ol className="space-y-3">
              {atRisk.map((a, i) => {
                const r = results[a.id];
                return (
                  <li key={a.id} className="flex items-center gap-x-4 gap-y-1 flex-wrap text-sm">
                    <span className="text-zinc-500 w-4">{i + 1}</span>
                    <button onClick={() => setSelected(a.id)} className="font-mono text-white hover:underline">{a.id}</button>
                    <span className="flex-1 min-w-[220px]">
                      {r.rec.action} <span className="text-zinc-500">· {r.rec.why}, fails in ~{fmtHours(r.rulHours)}</span>
                    </span>
                    <span className="text-emerald-400 font-mono">saves {money(r.rec.savings)}</span>
                    <button onClick={() => fix(a.id)} className={primary}>Schedule repair</button>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {products.length > 0 ? (
          <MarginPanel pm={pm} shock={shock} setShock={setShock} />
        ) : (
          <section className="rounded-2xl border border-dashed border-white/15 p-5 text-sm text-zinc-400 flex items-center justify-between gap-4 flex-wrap">
            <span>Add your products to see real downtime cost per machine and which products lose money when costs rise.</span>
            <span className="flex gap-2">
              <button onClick={() => download("twin-copilot-products.csv", sampleProductsCSV())} className={ghost}>Sample products CSV</button>
              <button onClick={() => productRef.current.click()} className={primary}>Import products</button>
            </span>
          </section>
        )}

        <div className="grid lg:grid-cols-[320px_1fr] gap-6">
          <section className="space-y-2">
            {ranked.map((a) => {
              const r = results[a.id];
              return (
                <button key={a.id} onClick={() => setSelected(a.id)}
                  className={`w-full text-left rounded-xl border p-3 transition ${asset.id === a.id ? "border-white/30 bg-white/5" : "border-white/5 hover:border-white/15"}`}>
                  <div className="flex justify-between items-center gap-2">
                    <span className="font-mono text-sm text-white truncate">{a.id}</span>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border ${TONE[r.status]}`}>{a.scheduled ? "scheduled" : `${r.health}%`}</span>
                  </div>
                  <div className="text-xs text-zinc-500 mt-1 truncate">{a.name} · {a.site}</div>
                </button>
              );
            })}
          </section>
          <Detail key={asset.id} asset={asset} r={results[asset.id]} onFix={() => fix(asset.id)}
            onChange={(p) => updateAsset(asset.id, p)} onRemove={mode === "mine" ? () => removeAsset(asset.id) : null} />
        </div>

        <section className="text-xs text-zinc-500 space-y-1">
          <div className="flex items-center gap-3 mb-1">
            <h2 className="text-zinc-300 text-sm">Work orders</h2>
            {log.length > 0 && <button onClick={() => download("work-orders.csv", workOrdersCSV(log))} className={ghost}>Export CSV</button>}
            {log.length > 0 && <button onClick={() => confirm("Clear all work orders?") && setLog([])} className="text-zinc-500 hover:text-zinc-300">Clear</button>}
          </div>
          {log.length ? log.map((l, i) => <div key={i}>{l.at} · {l.id} · {l.action} · avoided {money(l.saved)}</div>) : <p>None yet. Scheduled repairs appear here and can be exported to your CMMS.</p>}
        </section>
      </main>
    </div>
  );
}

function MarginPanel({ pm, shock, setShock }) {
  const pct = (v) => `${Math.round(v * 100)}%`;
  const lostPerHour = pm.rows.reduce((s, r) => s + r.perHourBefore - r.perHourAfter, 0);
  const shocked = shock.tariff > 0 || shock.material > 0;
  const rows = [...pm.rows].sort((a, b) => a.marginPctAfter - b.marginPctAfter);
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
      <div className="flex justify-between items-baseline flex-wrap gap-2">
        <h2 className="font-serif text-lg text-white">Margin under cost shocks</h2>
        <span className={`text-sm ${lostPerHour > 0 ? "text-red-400" : "text-zinc-500"}`}>
          {shocked ? `Margin lost: ${money(lostPerHour)} per production hour` : "Move a slider to test a tariff or price rise"}
        </span>
      </div>
      <div className="grid sm:grid-cols-2 gap-4 text-xs text-zinc-400">
        {[["tariff", "Tariff on imported material", 1.5], ["material", "Material price change", 1]].map(([k, label, max]) => (
          <label key={k} className="space-y-1">
            <span className="flex justify-between"><span>{label}</span><b className="text-white">+{pct(shock[k])}</b></span>
            <input type="range" min="0" max={max} step="0.05" value={shock[k]} aria-label={label}
              onChange={(e) => setShock((s) => ({ ...s, [k]: +e.target.value }))} className="w-full accent-white" />
          </label>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[560px]">
          <thead className="text-xs text-zinc-500 text-left">
            <tr><th className="py-1 font-normal">Product</th><th className="font-normal">Machine</th><th className="font-normal text-right">Margin</th><th className="font-normal text-right">Per hour</th><th className="font-normal text-right">Price to keep margin</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.product + r.machine} className="border-t border-white/5">
                <td className="py-1.5 text-white">{r.product}{r.losing && <span className="ml-2 text-[11px] text-red-400">losing money</span>}</td>
                <td className="font-mono text-zinc-400">{r.machine}</td>
                <td className={`text-right font-mono ${r.losing ? "text-red-400" : r.marginPctAfter < 0.15 ? "text-amber-400" : "text-zinc-200"}`}>{pct(r.marginPctAfter)}</td>
                <td className="text-right font-mono text-zinc-200">{money(r.perHourAfter)}</td>
                <td className="text-right font-mono text-zinc-200">
                  {shocked && r.priceToHoldMargin > r.price + 0.005 ? <>${r.priceToHoldMargin.toFixed(2)} <span className="text-zinc-500">(was ${r.price.toFixed(2)})</span></> : `$${r.price.toFixed(2)}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ErrorBox({ error, onClose }) {
  return (
    <div role="alert" className={`rounded-xl border p-3 text-sm flex justify-between gap-3 ${TONE.critical}`}>
      <span>Import failed: {error}</span>
      {onClose && <button onClick={onClose} aria-label="Dismiss">×</button>}
    </div>
  );
}

function Step({ n, title, body }) {
  return (
    <div className="rounded-2xl border border-white/10 p-4">
      <div className="text-xs text-zinc-500">Step {n}</div>
      <div className="text-white mt-1">{title}</div>
      <p className="text-sm text-zinc-400 mt-1">{body}</p>
    </div>
  );
}

function Kpi({ label, value, tone = "text-white" }) {
  return (
    <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-4">
      <div className="text-xs text-zinc-500">{label}</div>
      <div className={`text-2xl font-semibold mt-1 ${tone}`}>{value}</div>
    </div>
  );
}

function Detail({ asset, r, onFix, onChange, onRemove }) {
  const [load, setLoad] = useState(asset.load ?? 1);
  const projection = useMemo(() => (asset.simulated ? whatIf(asset, load) : null), [asset.id, load]);

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-5 min-w-0">
      <div className="flex justify-between items-start gap-4 flex-wrap">
        <div>
          <h2 className="font-serif text-xl text-white">{asset.name} <span className="font-mono text-sm text-zinc-500">{asset.id}</span></h2>
          {asset.costFromMargins ? (
            <p className="text-xs text-zinc-500 mt-1">
              {asset.site} · {asset.downtimeCostPerHour > 0
                ? `downtime costs ${money(asset.downtimeCostPerHour)}/h in lost margin (from your products)`
                : <span className="text-red-400">every product on this machine sells below cost at these prices. Reprice before you spend on uptime.</span>}
            </p>
          ) : (
          <label className="text-xs text-zinc-500 flex items-center gap-1 mt-1">
            {asset.site} · downtime costs $
            <input type="number" min="0" step="100" value={asset.downtimeCostPerHour} aria-label="Downtime cost per hour"
              onChange={(e) => onChange({ downtimeCostPerHour: Math.max(0, +e.target.value || 0) })}
              className="w-20 bg-transparent border-b border-white/15 text-zinc-200 focus:outline-none focus:border-white" />/h
          </label>
          )}
        </div>
        <div className="flex gap-6 text-right">
          <Stat label="Health" value={`${r.health}%`} />
          <Stat label="Time to failure" value={fmtHours(r.rulHours)} />
          <Stat label="Fail chance (7d)" value={`${r.failureProbability7d}%`} />
        </div>
      </div>

      <div className={`rounded-xl border p-4 text-sm ${TONE[r.status]}`}>
        {asset.scheduled ? (
          <p>Repair scheduled: {asset.scheduled}. Re-import fresh readings after the work to confirm the fix.</p>
        ) : r.rec ? (
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <p>
              <b>Why:</b> {asset.sensors[r.driver.key].label} is {r.driver.z.toFixed(1)}σ from its normal baseline, pointing to <b>{r.rec.why.toLowerCase()}</b>.
              {" "}Fix within {fmtHours(r.rec.scheduleWithin)}: {r.rec.action.toLowerCase()} for {money(r.rec.planned)} instead of a {money(r.rec.unplanned)} breakdown.
            </p>
            <button onClick={onFix} className={primary}>Schedule repair</button>
          </div>
        ) : (
          <p>All signals within normal range. No action needed.</p>
        )}
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        {Object.entries(asset.sensors).map(([k, s]) => {
          const data = asset.history[k].map((v, i) => ({ i, v }));
          const hot = r.driver.key === k && r.anomalous;
          return (
            <div key={k} className="rounded-xl border border-white/5 p-3">
              <div className="flex justify-between text-xs">
                <span className={hot ? "text-red-400" : "text-zinc-400"}>{s.label}</span>
                <span className="font-mono text-white">{+asset.history[k].at(-1).toFixed(2)} {s.unit} <span className="text-zinc-500">/ limit {+s.limit.toFixed(2)}</span></span>
              </div>
              <ResponsiveContainer width="100%" height={90}>
                <LineChart data={data}>
                  <YAxis hide domain={["auto", "auto"]} />
                  <ReferenceLine y={s.limit} stroke="#ef4444" strokeDasharray="3 3" />
                  <Line dataKey="v" dot={false} stroke={hot ? "#f87171" : "#a1a1aa"} strokeWidth={1.5} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          );
        })}
      </div>

      {projection && (
        <div className="rounded-xl border border-white/5 p-4">
          <div className="flex justify-between items-center flex-wrap gap-2 text-sm">
            <span className="text-white">What if I change the load?</span>
            <span className="text-zinc-400 text-xs">
              At {Math.round(load * 100)}% load, health in 7 days: <b className="text-white">{projection.at(-1).health}%</b>
            </span>
          </div>
          <input type="range" min="0.3" max="1" step="0.05" value={load} onChange={(e) => setLoad(+e.target.value)}
            aria-label="Operating load" className="w-full mt-3 accent-white" />
          <ResponsiveContainer width="100%" height={120}>
            <LineChart data={projection}>
              <XAxis dataKey="t" interval={5} tick={{ fontSize: 10, fill: "#71717a" }} tickFormatter={(t) => `${Math.round(t / 24)}d`} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: "#71717a" }} width={28} />
              <Tooltip contentStyle={{ background: "#18181b", border: "none", fontSize: 12 }} labelFormatter={(t) => `+${t} h`} />
              <Line dataKey="health" dot={false} stroke="#fafafa" strokeWidth={1.5} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {onRemove && (
        <button onClick={() => confirm(`Remove ${asset.id} and its data from this device?`) && onRemove()} className="text-xs text-zinc-500 hover:text-red-400">
          Remove asset
        </button>
      )}
    </section>
  );
}

function Stat({ label, value }) {
  return (
    <div>
      <div className="text-[11px] text-zinc-500">{label}</div>
      <div className="text-lg text-white font-semibold">{value}</div>
    </div>
  );
}
