import React, { useEffect, useState } from "react";
import {
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { TrendingUp, BarChart3, Zap, AlertTriangle } from "lucide-react";

// Ledger kinds as stored by the server -> label + colour
const KINDS = {
  electricity: { label: "Electricity", color: "#EAB308" },
  trip: { label: "Transport", color: "#3B82F6" },
  solar: { label: "Solar power", color: "#F97316" },
  plantation: { label: "Plantation", color: "#10B981" },
  purchase: { label: "Eco purchase", color: "#8B5CF6" },
};
const kindMeta = (k) => KINDS[k] || { label: k, color: "#94A3B8" };

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLabel = (ym) => {
  const [y, m] = String(ym).split("-");
  return `${MONTH_NAMES[Number(m) - 1] ?? m} ${String(y).slice(2)}`;
};

const tooltipStyle = { background: "#fff", border: "1px solid #f1f5f9", borderRadius: "1rem", boxShadow: "0 10px 25px rgba(0,0,0,0.05)" };

function Empty({ children }) {
  return <div className="h-[240px] flex items-center justify-center text-center text-sm text-slate-500 px-6">{children}</div>;
}

function BillDot({ cx, cy, payload }) {
  if (cx == null || cy == null) return null;
  const flagged = payload?.flagged;
  return <circle cx={cx} cy={cy} r={flagged ? 7 : 5} fill={flagged ? "#DC2626" : "#EAB308"} stroke="#fff" strokeWidth={2} />;
}

/** All numbers come from `data` (the stored dashboard). Nothing here is sample data. */
export default function GraphComponent({ data, loading, error }) {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const shell = (children) => (
    <div className="w-full bg-emerald-50/45 backdrop-blur-xl border border-emerald-500/20 p-6 sm:p-8 mt-8 rounded-[2rem] shadow-[0_15px_50px_rgba(27,94,32,0.04)] relative overflow-hidden group">
      <div className="absolute top-0 left-0 w-2 h-full bg-gradient-to-b from-teal-500 to-emerald-600" />
      <h3 className="text-2xl font-black mb-6 text-emerald-950 flex items-center gap-2 relative z-10">
        <BarChart3 className="w-6 h-6 text-emerald-600" />
        Activity & Token Analytics
      </h3>
      {children}
    </div>
  );

  if (loading) return shell(<div className="h-40 animate-pulse rounded-2xl bg-emerald-100/60" aria-label="Loading analytics" />);
  if (error || !data) {
    return shell(
      <div role="alert" className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-900 text-sm">
        Your analytics could not be loaded{error ? `: ${error}` : "."} No numbers are shown rather than estimated ones.
      </div>
    );
  }

  const monthly = (data.monthlyTokens || []).map((m) => ({ ...m, label: monthLabel(m.month) }));
  const thisMonth = monthly[monthly.length - 1];
  const lastMonth = monthly[monthly.length - 2];
  const pie = (data.tokensByActivity || []).filter((a) => a.tokens > 0)
    .map((a) => ({ name: kindMeta(a.kind).label, value: a.tokens, color: kindMeta(a.kind).color }));
  const pieTotal = pie.reduce((s, p) => s + p.value, 0);
  const hasTokens = monthly.some((m) => m.tokens > 0);

  const bills = (data.electricity?.bills || []).map((b) => ({
    month: b.billingMonth, label: monthLabel(b.billingMonth),
    kwh: b.netKwh ?? b.unitsUsed, flagged: !!b.anomaly?.flagged, anomaly: b.anomaly,
    p10: b.benchmark?.p10, p50: b.benchmark?.p50, p90: b.benchmark?.p90,
    verification: b.verification,
  }));
  const flaggedBills = bills.filter((b) => b.flagged);

  return shell(
    <>
      {/* Stats row, all from stored records */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-8 relative z-10">
        <div className="bg-gradient-to-br from-emerald-50/50 to-teal-50/10 border border-emerald-100/60 p-5 rounded-2xl shadow-sm">
          <h4 className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Total tokens earned</h4>
          <p className="text-3xl font-black text-emerald-800 mt-2">{(data.totals?.tokensEarned ?? 0).toLocaleString()}</p>
        </div>
        <div className="bg-gradient-to-br from-green-50/50 to-emerald-50/10 border border-green-100/60 p-5 rounded-2xl shadow-sm">
          <h4 className="text-xs font-bold text-green-800 uppercase tracking-wider">Last month{lastMonth ? ` (${lastMonth.label})` : ""}</h4>
          <p className="text-3xl font-black text-green-800 mt-2">{(lastMonth?.tokens ?? 0).toLocaleString()}</p>
        </div>
        <div className="bg-gradient-to-br from-lime-50/50 to-lime-50/10 border border-lime-100/60 p-5 rounded-2xl shadow-sm">
          <h4 className="text-xs font-bold text-lime-800 uppercase tracking-wider">This month{thisMonth ? ` (${thisMonth.label})` : ""}</h4>
          <p className="text-3xl font-black text-lime-800 mt-2">{(thisMonth?.tokens ?? 0).toLocaleString()}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 relative z-10">
        {/* Monthly tokens */}
        <div className="bg-white/95 border border-slate-100/80 p-6 rounded-3xl shadow-[0_8px_30px_rgba(0,0,0,0.02)]">
          <h4 className="text-base font-bold mb-6 text-emerald-950 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-emerald-600" />
            Tokens earned per month (last 12 months)
          </h4>
          {hasTokens ? (
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={monthly}>
                <Line type="monotone" dataKey="tokens" name="Tokens" stroke="#10B981" strokeWidth={3} dot={{ r: 4, fill: "#10B981", strokeWidth: 2, stroke: "#fff" }} activeDot={{ r: 6 }} />
                <CartesianGrid stroke="#f1f5f9" strokeDasharray="5 5" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#64748b", fontSize: 11 }} interval={isMobile ? 2 : 0} />
                <YAxis tickLine={false} axisLine={false} tick={{ fill: "#64748b", fontSize: 12 }} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <Empty>No tokens earned yet. Log an electricity bill, a trip or a plantation and it will appear here.</Empty>
          )}
        </div>

        {/* Breakdown by activity */}
        <div className="bg-white/95 border border-slate-100/80 p-6 rounded-3xl shadow-[0_8px_30px_rgba(0,0,0,0.02)] flex flex-col justify-between">
          <div>
            <h4 className="text-base font-bold mb-6 text-emerald-950 flex items-center gap-2">
              <span className="w-2.5 h-2.5 bg-emerald-500 rounded-full" />
              Tokens earned by activity
            </h4>
            {pieTotal > 0 ? (
              <ResponsiveContainer width="100%" height={isMobile ? 240 : 260}>
                <PieChart>
                  <Pie data={pie} cx="50%" cy="50%" outerRadius={isMobile ? 70 : 90} innerRadius={isMobile ? 45 : 55} paddingAngle={3} dataKey="value" nameKey="name">
                    {pie.map((e) => <Cell key={e.name} fill={e.color} />)}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [`${v} tokens (${Math.round((v / pieTotal) * 100)}%)`, n]} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <Empty>Nothing to break down yet.</Empty>
            )}
          </div>
          {pieTotal > 0 && (
            <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 mt-4 px-2 pb-2 border-t border-slate-100 pt-4">
              {pie.map((e) => (
                <div key={e.name} className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-emerald-950">
                  <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: e.color }} />
                  <span>{e.name}</span>
                  <span className="text-emerald-700/70 font-medium">{e.value} ({Math.round((e.value / pieTotal) * 100)}%)</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Electricity history with anomaly markers */}
        <div className="md:col-span-2 bg-white/95 border border-slate-100/80 p-6 rounded-3xl shadow-[0_8px_30px_rgba(0,0,0,0.02)]">
          <h4 className="text-base font-bold mb-2 text-emerald-950 flex items-center gap-2">
            <Zap className="w-5 h-5 text-yellow-600" />
            Your grid electricity use by bill (kWh)
          </h4>
          {bills.length === 0 ? (
            <Empty>No electricity bills yet. Your saved bills will be charted here, and unusual months are flagged after you have three.</Empty>
          ) : (
            <>
              <p className="text-xs text-slate-500 mb-4">
                Red points are bills flagged as unusual compared with your own earlier bills. A flag is a prompt to double-check the number,
                not a diagnosis.
              </p>
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={bills}>
                  <CartesianGrid stroke="#f1f5f9" strokeDasharray="5 5" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#64748b", fontSize: 11 }} />
                  <YAxis tickLine={false} axisLine={false} tick={{ fill: "#64748b", fontSize: 12 }} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(v) => [`${v} kWh`, "Net use"]}
                    labelFormatter={(l, items) => {
                      const p = items?.[0]?.payload;
                      return p ? `${l}${p.verification === "self_reported" ? " (self-reported)" : ""}${p.flagged ? " - flagged" : ""}` : l;
                    }}
                  />
                  <Line type="monotone" dataKey="kwh" stroke="#CA8A04" strokeWidth={2.5} dot={<BillDot />} activeDot={{ r: 8 }} />
                </LineChart>
              </ResponsiveContainer>
              {flaggedBills.length > 0 && (
                <div className="mt-3 space-y-2">
                  {flaggedBills.map((b) => (
                    <div key={b.month} className="p-3 rounded-xl border border-orange-300 bg-orange-50 text-orange-900 text-sm flex gap-2">
                      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                      <span><strong>{b.label}:</strong> {b.anomaly?.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
