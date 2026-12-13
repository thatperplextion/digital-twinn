import { useEffect, useMemo, useState } from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { SENSORS, createFleet, tick, analyze, repair, whatIf, fmtHours, money } from "./engine";

const TONE = {
  healthy: "text-emerald-400 bg-emerald-400/10 border-emerald-400/30",
  warning: "text-amber-400 bg-amber-400/10 border-amber-400/30",
  critical: "text-red-400 bg-red-400/10 border-red-400/30",
};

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
  const [fleet, setFleet] = useState(() => createFleet());
  const [selected, setSelected] = useState("P-102");
  const [running, setRunning] = useState(true);
  const [log, setLog] = useState([]);
  const online = useBackendOnline();

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setFleet((f) => f.map((a) => tick(structuredClone(a)))), 1500);
    return () => clearInterval(id);
  }, [running]);

  const results = useMemo(() => Object.fromEntries(fleet.map((a) => [a.id, analyze(a)])), [fleet]);
  const ranked = [...fleet].sort((a, b) => results[a.id].rulHours - results[b.id].rulHours || results[a.id].health - results[b.id].health);
  const atRisk = ranked.filter((a) => results[a.id].rec);
  const exposure = atRisk.reduce((s, a) => s + results[a.id].rec.unplanned, 0);
  const savings = atRisk.reduce((s, a) => s + results[a.id].rec.savings, 0);
  const avgHealth = Math.round(fleet.reduce((s, a) => s + results[a.id].health, 0) / fleet.length);
  const asset = fleet.find((a) => a.id === selected);

  const fix = (id) => {
    const r = results[id].rec;
    setFleet((f) => f.map((a) => (a.id === id ? repair(structuredClone(a)) : a)));
    setLog((l) => [{ id, action: r.action, saved: r.savings, at: new Date().toLocaleTimeString() }, ...l]);
  };

  return (
    <div className="min-h-screen bg-[#0b0b0d] text-zinc-200">
      <header className="border-b border-white/5 px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-serif text-2xl text-white">Twin Copilot</h1>
          <p className="text-xs text-zinc-500">Predicts equipment failures before they happen and tells you what to do.</p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className={`px-2 py-1 rounded-full border ${online ? TONE.healthy : "text-zinc-400 border-white/10"}`}>
            {online ? "Backend live" : "Simulated plant"}
          </span>
          <button onClick={() => setRunning((r) => !r)} className="px-3 py-1.5 rounded-full bg-white text-black font-medium">
            {running ? "Pause" : "Resume"}
          </button>
        </div>
      </header>

      <main className="p-6 space-y-6 max-w-7xl mx-auto">
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label="Fleet health" value={`${avgHealth}%`} />
          <Kpi label="Assets needing action" value={atRisk.length} tone={atRisk.length ? "text-amber-400" : ""} />
          <Kpi label="Downtime cost at risk" value={money(exposure)} tone={exposure ? "text-red-400" : ""} />
          <Kpi label="Saved by acting now" value={money(savings + log.reduce((s, l) => s + l.saved, 0))} tone="text-emerald-400" />
        </section>

        {atRisk.length > 0 && (
          <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <h2 className="font-serif text-lg text-white mb-3">Do this next</h2>
            <ol className="space-y-2">
              {atRisk.map((a, i) => {
                const r = results[a.id];
                return (
                  <li key={a.id} className="flex items-center gap-4 flex-wrap text-sm">
                    <span className="text-zinc-500 w-4">{i + 1}</span>
                    <button onClick={() => setSelected(a.id)} className="font-mono text-white hover:underline">{a.id}</button>
                    <span className="flex-1 min-w-[220px]">
                      {r.rec.action} <span className="text-zinc-500">· {r.rec.why}, fails in ~{fmtHours(r.rulHours)}</span>
                    </span>
                    <span className="text-emerald-400 font-mono">saves {money(r.rec.savings)}</span>
                    <button onClick={() => fix(a.id)} className="px-3 py-1 rounded-full bg-white text-black text-xs font-medium">
                      Schedule repair
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        <div className="grid lg:grid-cols-[320px_1fr] gap-6">
          <section className="space-y-2">
            {ranked.map((a) => {
              const r = results[a.id];
              return (
                <button key={a.id} onClick={() => setSelected(a.id)}
                  className={`w-full text-left rounded-xl border p-3 transition ${selected === a.id ? "border-white/30 bg-white/5" : "border-white/5 hover:border-white/15"}`}>
                  <div className="flex justify-between items-center">
                    <span className="font-mono text-sm text-white">{a.id}</span>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border ${TONE[r.status]}`}>{r.health}%</span>
                  </div>
                  <div className="text-xs text-zinc-500 mt-1">{a.name} · {a.site}</div>
                </button>
              );
            })}
          </section>
          {asset && <Detail asset={asset} r={results[asset.id]} onFix={() => fix(asset.id)} />}
        </div>

        {log.length > 0 && (
          <section className="text-xs text-zinc-500 space-y-1">
            <h2 className="text-zinc-300 text-sm mb-1">Work orders</h2>
            {log.map((l, i) => <div key={i}>{l.at} · {l.id} · {l.action} · avoided {money(l.saved)}</div>)}
          </section>
        )}
      </main>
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

function Detail({ asset, r, onFix }) {
  const [load, setLoad] = useState(asset.load);
  useEffect(() => setLoad(asset.load), [asset.id]);
  const projection = useMemo(() => whatIf(asset, load), [asset.id, load]);
  const projected = projection.at(-1).health;

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-5">
      <div className="flex justify-between items-start gap-4 flex-wrap">
        <div>
          <h2 className="font-serif text-xl text-white">{asset.name} <span className="font-mono text-sm text-zinc-500">{asset.id}</span></h2>
          <p className="text-xs text-zinc-500">{asset.site} · downtime costs {money(asset.downtimeCostPerHour)}/h</p>
        </div>
        <div className="flex gap-6 text-right">
          <Stat label="Health" value={`${r.health}%`} />
          <Stat label="Time to failure" value={fmtHours(r.rulHours)} />
          <Stat label="Fail chance (7d)" value={`${r.failureProbability7d}%`} />
        </div>
      </div>

      <div className={`rounded-xl border p-4 text-sm ${TONE[r.status]}`}>
        {r.rec ? (
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <p>
              <b>Why:</b> {SENSORS[r.driver.key].label} is {r.driver.z.toFixed(1)}σ from its normal baseline, pointing to <b>{r.rec.why.toLowerCase()}</b>.
              {" "}Fix within {fmtHours(r.rec.scheduleWithin)}: {r.rec.action.toLowerCase()} for {money(r.rec.planned)} instead of a {money(r.rec.unplanned)} breakdown.
            </p>
            <button onClick={onFix} className="px-3 py-1.5 rounded-full bg-white text-black text-xs font-medium">Schedule repair</button>
          </div>
        ) : (
          <p>All signals within normal range. No action needed.</p>
        )}
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        {Object.entries(SENSORS).map(([k, s]) => {
          const data = asset.history[k].map((v, i) => ({ i, v }));
          const hot = r.driver.key === k && r.anomalous;
          return (
            <div key={k} className="rounded-xl border border-white/5 p-3">
              <div className="flex justify-between text-xs">
                <span className={hot ? "text-red-400" : "text-zinc-400"}>{s.label}</span>
                <span className="font-mono text-white">{asset.history[k].at(-1)} {s.unit}</span>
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

      <div className="rounded-xl border border-white/5 p-4">
        <div className="flex justify-between items-center flex-wrap gap-2 text-sm">
          <span className="text-white">What if I change the load?</span>
          <span className="text-zinc-400 text-xs">
            At {Math.round(load * 100)}% load, health in 7 days: <b className="text-white">{projected}%</b>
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
