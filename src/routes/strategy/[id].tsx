import { useParams, Link, useNavigate } from "react-router-dom";
import { useRef, useState, useEffect, useCallback } from "react";
import {
  useStrategyPerformance,
  useStrategyHoldings,
  usePortfolioSummary,
  useStrategyDetail,
  useEquityCurve,
  useClosePosition,
  useUpdatePrompt,
  usePushStatus,
  useStrategyStatus,
  useStrategies,
  useRenameStrategy,
  useDeleteStrategy,
} from "@/api/strategies";
import { assertStream, streamHeaders } from "@/api/client";
import { formatCurrency, formatPct, formatNumber, cn } from "@/lib/utils";
import { PromptSection, InlineDiff, SplitDiff } from "@/components/strategy/PromptSection";
import { BacktestSection } from "@/components/strategy/BacktestSection";
import { Markdown } from "@/components/ui/Markdown";
import { diffLines } from "diff";
import { useAuthGuard } from "@/hooks/useAuthGuard";
import { useAuthStore } from "@/stores/auth";
import { VisibilityToggle } from "@/components/strategy/VisibilityToggle";
import { CopyFeeSetting } from "@/components/strategy/CopyFeeSetting";
import { ReplicateModal } from "@/components/strategy/ReplicateModal";
import { SettingsSection } from "@/components/strategy/SettingsSection";
import { TradingRulesSection } from "@/components/strategy/TradingRulesSection";
import type { ComposeCycle } from "@/types/strategy";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

export function StrategyDetail() {
  const { id } = useParams<{ id: string }>();
  if (!id) return null;
  return <StrategyDetailBody id={id} />;
}

function StrategyDetailBody({ id }: { id: string }) {
  // An instance of another owner's strategy shows its results only: what it
  // runs by (prompt, settings, rules, chat about them, backtests) is not its
  // owner's to see, and the server refuses those reads.
  const instance = useIsInstance(id);

  return (
    <div className="space-y-6">
      <Link to="/" className="text-sm text-gray-500 hover:text-gray-300">
        &larr; Back to Dashboard
      </Link>
      <DetailHeader id={id} />
      {instance && <InstanceNotice id={id} />}
      <OverviewSection id={id} />
      <PerformanceSection id={id} />
      <HoldingsSection id={id} />
      {!instance && <PromptSectionWrapper id={id} />}
      {!instance && <BacktestSectionWrapper id={id} />}
      <TradeHistorySection id={id} />
      {!instance && <ChatSection id={id} />}
    </div>
  );
}

function useIsInstance(id: string) {
  const { data: perf } = useStrategyPerformance(id);
  return !!perf?.sourceStrategyId;
}

// Why the platform stopped a strategy that runs by another owner's, in words.
const INSTANCE_STOP_REASON: Record<string, string> = {
  fee_overdue:
    "It was stopped because a fee statement for this strategy is overdue. It can be run live again once the statement is paid.",
  account_unreadable:
    "It was stopped because its exchange keys stopped working for a day. Its billing has ended, and its last statement follows within a day; then delete it and run the strategy again with working keys.",
  billing_ended:
    "It has no billing running, so it cannot trade. Delete it and run the strategy again (while its last statement waits for the exchange, a day at most, it cannot be deleted).",
  source_deleted: "It was stopped because the strategy it runs by was deleted.",
};

function InstanceNotice({ id }: { id: string }) {
  const { data: perf } = useStrategyPerformance(id);
  const { data } = useStrategies();
  const stopReason = data?.strategies.find((s) => s.strategyId === id)?.stopReason ?? "";
  if (!perf?.sourceStrategyId) return null;
  return (
    <div className="bg-blue-500/5 border border-blue-500/20 rounded-xl px-4 py-3 text-sm text-gray-300">
      This strategy runs by{" "}
      <Link to={`/view/${perf.sourceStrategyId}`} className="text-blue-400 hover:text-blue-300">
        another owner&apos;s strategy
      </Link>
      {perf.tradingMode === "live" ? ", live in your own account, for a fee" : ", on paper"}.{" "}
      {perf.pinned
        ? "It stays on that strategy as it was when you started it."
        : "It restarts on every change its owner makes."}{" "}
      The prompt, rules and model are not shown here; your positions, trades and results
      are.
      {INSTANCE_STOP_REASON[stopReason] && (
        <p className="mt-2 text-amber-300">{INSTANCE_STOP_REASON[stopReason]}</p>
      )}
    </div>
  );
}

// ----- Header: strategy name + inline rename (owner, 30-day cooldown) -----

function DetailHeader({ id }: { id: string }) {
  const { data } = useStrategies();
  const strat = data?.strategies.find((s) => s.strategyId === id);
  const name = strat?.strategyName ?? "";
  const rename = useRenameStrategy();
  const del = useDeleteStrategy();
  const navigate = useNavigate();
  const instance = useIsInstance(id);
  const email = useAuthStore((s) => s.email);
  const isOwner = !!strat?.userId && strat.userId === email;

  const [editing, setEditing] = useState(false);
  const [replicating, setReplicating] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  // Same confirm-then-delete flow as the dashboard card; the hook invalidates
  // the strategies list on success, then we leave for the dashboard.
  const handleDelete = () => {
    if (!confirm("Delete this strategy?")) return;
    setError("");
    del.mutate(id, {
      onSuccess: () => navigate("/"),
      onError: (e) => setError((e as Error).message),
    });
  };

  const startEdit = () => {
    setValue(name);
    setError("");
    setEditing(true);
  };

  const cancel = () => {
    setEditing(false);
    setError("");
  };

  const save = () => {
    const next = value.trim();
    if (!next || next === name) {
      cancel();
      return;
    }
    setError("");
    rename.mutate(
      { id, name: next },
      {
        onSuccess: () => cancel(),
        onError: (e) => setError((e as Error).message),
      }
    );
  };

  return (
    <div>
      {editing ? (
        <div className="flex items-center gap-2 flex-wrap">
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") cancel();
            }}
            maxLength={100}
            className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-white text-2xl font-bold outline-none focus:border-blue-500 min-w-[260px]"
          />
          <button
            onClick={save}
            disabled={rename.isPending}
            className="text-sm px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-40"
          >
            {rename.isPending ? "Saving…" : "Save"}
          </button>
          <button
            onClick={cancel}
            className="text-sm px-3 py-1.5 rounded-lg bg-gray-700 text-gray-200 hover:bg-gray-600"
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-2xl font-bold text-white truncate">
            {name || id.slice(0, 20)}
          </h1>
          {strat && (
            <button
              onClick={startEdit}
              title="Rename (allowed once every 30 days)"
              className="text-xs text-gray-500 hover:text-gray-300 border border-gray-700 hover:border-gray-500 rounded-lg px-2 py-1 transition-colors"
            >
              ✎ Rename
            </button>
          )}
          {isOwner && !instance && (
            <button
              onClick={() => setReplicating(true)}
              title="Clone this strategy with a different name, model or trading mode"
              className="text-xs text-gray-500 hover:text-gray-300 border border-gray-700 hover:border-gray-500 rounded-lg px-2 py-1 transition-colors"
            >
              ⧉ Replicate
            </button>
          )}
          {isOwner && (
            <button
              onClick={handleDelete}
              disabled={del.isPending}
              title="Delete this strategy"
              className="text-xs text-red-400/70 hover:text-red-300 border border-red-900/50 hover:border-red-700 rounded-lg px-2 py-1 transition-colors disabled:opacity-40"
            >
              {del.isPending ? "Deleting…" : "Delete"}
            </button>
          )}
        </div>
      )}
      {replicating && (
        <ReplicateModal
          strategyId={id}
          strategyName={name || id.slice(0, 20)}
          onClose={() => setReplicating(false)}
        />
      )}
      {error && <p className="text-xs text-red-400 mt-1.5">{error}</p>}
      {editing && !error && (
        <p className="text-xs text-gray-500 mt-1.5">
          The name can be changed once every 30 days.
        </p>
      )}
    </div>
  );
}

// ----- Performance -----

type RangeKey = "1W" | "MTD" | "1M" | "3M" | "YTD" | "1Y" | "ALL";

const RANGES: RangeKey[] = ["1W", "MTD", "1M", "3M", "YTD", "1Y", "ALL"];

// Persist the user's selected performance-chart range across reloads. A single
// global key (last choice wins) — falls back to "ALL" on first-ever load or if
// the stored value is missing/invalid.
const RANGE_STORAGE_KEY = "smart-trader:perf-range";
function loadStoredRange(): RangeKey {
  try {
    const v = localStorage.getItem(RANGE_STORAGE_KEY);
    if (v && (RANGES as string[]).includes(v)) return v as RangeKey;
  } catch {
    /* localStorage unavailable — use default */
  }
  return "ALL";
}
function storeRange(r: RangeKey): void {
  try {
    localStorage.setItem(RANGE_STORAGE_KEY, r);
  } catch {
    /* ignore persistence failures */
  }
}

const DAY_MS = 86_400_000;

// Subtracts `n` months from `now` without the setMonth day-of-month overflow
// (e.g. May 31 minus 1 month must be Apr 30, not May 1). The day is clamped to
// the number of days in the target month.
function subMonths(now: Date, n: number): number {
  const targetMonth = now.getMonth() - n;
  // Last day of the target month: day 0 of the following month.
  const daysInTarget = new Date(now.getFullYear(), targetMonth + 1, 0).getDate();
  const d = new Date(now);
  d.setDate(1); // avoid overflow while shifting the month
  d.setMonth(targetMonth); // negative months roll the year back automatically
  d.setDate(Math.min(now.getDate(), daysInTarget));
  return d.getTime();
}

// Returns the earliest timestamp (ms) to include for the given range, measured
// from `now`. "ALL" returns -Infinity (no lower bound).
function rangeCutoff(key: RangeKey, now: Date): number {
  const d = new Date(now);
  switch (key) {
    case "1W":
      d.setDate(d.getDate() - 7);
      return d.getTime();
    case "MTD":
      // Month-to-date: strictly the 1st of the current month, in the viewer's
      // local calendar. Do NOT floor to a trailing window — that made the 1st of
      // the month resolve backwards into the previous month (e.g. Jul 1 -> Jun 24).
      // If the data starts later than the boundary, the plotted line simply
      // begins at the first available point (data-limited, which is acceptable).
      return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    case "1M":
      return subMonths(now, 1);
    case "3M":
      return subMonths(now, 3);
    case "YTD":
      // Year-to-date: strictly Jan 1 of the current year. Same rule as MTD — a
      // trailing-window floor would push early-January into the previous year.
      return new Date(now.getFullYear(), 0, 1).getTime();
    case "1Y":
      return subMonths(now, 12);
    case "ALL":
      return Number.NEGATIVE_INFINITY;
  }
}

function PerformanceSection({ id }: { id: string }) {
  const { data: points } = useEquityCurve(id);
  // Restore the last-selected range on load; persist every change.
  const [range, setRangeState] = useState<RangeKey>(loadStoredRange);
  const setRange = (r: RangeKey) => {
    setRangeState(r);
    storeRange(r);
  };

  if (!points || points.length < 2) return null;

  const cutoff = rangeCutoff(range, new Date());
  const view = points.filter((p) => p.ts >= cutoff);
  const enough = view.length >= 2;

  // Span of the visible window drives how dense the x-axis labels are.
  const spanMs = enough ? view[view.length - 1].ts - view[0].ts : 0;
  const fmtAxis = (ts: number) => {
    const dt = new Date(ts);
    if (spanMs <= 2 * DAY_MS)
      return dt.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
    if (spanMs <= 120 * DAY_MS)
      return dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return dt.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
  };
  const fmtFull = (ts: number) =>
    new Date(ts).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  const formatted = view.map((p) => ({ ts: p.ts, value: p.totalValue }));

  const values = formatted.map((p) => p.value);
  const minVal = values.length ? Math.min(...values) : 0;
  const maxVal = values.length ? Math.max(...values) : 0;
  const pad = (maxVal - minVal) * 0.05 || maxVal * 0.01; // 5% of range, or 1% of value if flat
  const yDomain: [number, number] = [minVal - pad, maxVal + pad];

  const first = formatted.length ? formatted[0].value : 0;
  const last = formatted.length ? formatted[formatted.length - 1].value : 0;
  const isUp = last >= first;
  const changePct = first !== 0 ? ((last - first) / Math.abs(first)) * 100 : 0;

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-6">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <h3 className="text-lg font-semibold text-white">Performance</h3>
          {enough && (
            <span
              className={cn(
                "text-xs font-medium px-2 py-0.5 rounded-full",
                isUp ? "bg-green-500/10 text-green-400" : "bg-red-500/10 text-red-400"
              )}
              title={`Change over the selected period (${range})`}
            >
              {changePct >= 0 ? "+" : ""}
              {changePct.toFixed(2)}%
            </span>
          )}
        </div>
        {/* Range selector — zoom the window in and out */}
        <div className="flex rounded-lg bg-gray-800/80 p-0.5 gap-0.5">
          {RANGES.map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={cn(
                "px-2.5 py-1 rounded text-xs font-medium transition-colors",
                range === r
                  ? "bg-gray-600 text-white"
                  : "text-gray-400 hover:text-gray-200"
              )}
            >
              {r}
            </button>
          ))}
        </div>
      </div>
      <div className="h-56">
        {enough ? (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={formatted} margin={{ top: 4, right: 8, bottom: 0, left: 8 }}>
              <defs>
                <linearGradient id="equity-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="5%"
                    stopColor={isUp ? "#22c55e" : "#ef4444"}
                    stopOpacity={0.3}
                  />
                  <stop
                    offset="95%"
                    stopColor={isUp ? "#22c55e" : "#ef4444"}
                    stopOpacity={0.02}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
              <XAxis
                dataKey="ts"
                type="number"
                scale="time"
                domain={["dataMin", "dataMax"]}
                tick={{ fill: "#6b7280", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
                tickFormatter={fmtAxis}
              />
              <YAxis
                domain={yDomain}
                tick={{ fill: "#6b7280", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v: number) => `$${v.toLocaleString()}`}
                width={72}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#111827",
                  border: "1px solid #374151",
                  borderRadius: "8px",
                  color: "#f9fafb",
                  fontSize: 12,
                }}
                labelFormatter={(label: number) => fmtFull(label)}
                formatter={(v: number) => [`$${v.toLocaleString()}`, "Value"]}
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke={isUp ? "#22c55e" : "#ef4444"}
                strokeWidth={2}
                fill="url(#equity-grad)"
                dot={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full flex items-center justify-center text-sm text-gray-500">
            Not enough data in this range — try a wider window.
          </div>
        )}
      </div>
    </div>
  );
}

// ----- Overview (Performance + Portfolio merged) -----

function OverviewSection({ id }: { id: string }) {
  const { data: perf } = useStrategyPerformance(id);
  const { data: port } = usePortfolioSummary(id);
  const pushStatus = usePushStatus(id);
  const status = useStrategyStatus(id);
  if (!perf) return null;
  const instance = !!perf.sourceStrategyId;

  const isRunning = status === "running";

  const roiColor =
    perf.returnRatePct != null
      ? perf.returnRatePct >= 0
        ? "text-green-400"
        : "text-red-400"
      : undefined;

  const uPnlColor =
    port?.unrealizedPnl != null
      ? port.unrealizedPnl >= 0
        ? "text-green-400"
        : "text-red-400"
      : undefined;

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-6">
      <div className="flex items-center gap-3 mb-4">
        <h3 className="text-lg font-semibold text-white">Overview</h3>
        {status && (
          <span
            className={cn(
              "flex items-center gap-1.5 text-xs px-2 py-0.5 rounded-full",
              isRunning
                ? "bg-green-500/10 text-green-400"
                : "bg-gray-700 text-gray-400"
            )}
          >
            <span
              className={cn(
                "w-1.5 h-1.5 rounded-full",
                isRunning ? "bg-green-500 animate-pulse" : "bg-gray-500"
              )}
            />
            {status}
          </span>
        )}
        {pushStatus === "empowered" && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400">
            empowered
          </span>
        )}
        {pushStatus === "degraded" && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-orange-500/10 text-orange-400">
            degraded
          </span>
        )}
        {!instance && (
          <div className="ml-auto">
            <VisibilityToggle id={id} />
            <CopyFeeSetting id={id} />
          </div>
        )}
      </div>

      {!instance && <SettingsSection id={id} />}

      {!instance && <TradingRulesSection id={id} />}

      {/* Config row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
        <Stat label="Initial Capital" value={formatCurrency(perf.initialCapital)} />
        <Stat label="ROI" value={formatPct(perf.returnRatePct)} color={roiColor} />
        <Stat label="Exchange" value={perf.exchangeId || "-"} />
        <Stat label="Mode" value={perf.tradingMode || "-"} />
      </div>

      {perf.symbols && perf.symbols.length > 0 && (
        <div className="mb-4">
          <span className="text-sm text-gray-500">Symbols: </span>
          <span className="text-sm text-gray-300">{perf.symbols.join(", ")}</span>
        </div>
      )}

      {/* Live portfolio row — only shown when data is available */}
      {port && (
        <>
          <div className="border-t border-gray-800 my-3" />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Stat label="Total Value" value={formatCurrency(port.totalValue)} />
            <Stat label="Available Cash" value={formatCurrency(port.cash)} />
            <Stat
              label="Unrealized PnL"
              value={formatCurrency(port.unrealizedPnl)}
              color={uPnlColor}
            />
            <Stat
              label="Unrealized PnL %"
              value={formatPct(port.unrealizedPnlPct)}
              color={uPnlColor}
            />
          </div>
        </>
      )}
    </div>
  );
}

// ----- Prompt -----

function PromptSectionWrapper({ id }: { id: string }) {
  const { data } = useStrategyPerformance(id);
  return <PromptSection id={id} currentPrompt={data?.prompt ?? null} />;
}

function BacktestSectionWrapper({ id }: { id: string }) {
  const { data } = useStrategyPerformance(id);
  return <BacktestSection id={id} currentPrompt={data?.prompt ?? null} />;
}

// ----- Holdings -----

function HoldingsSection({ id }: { id: string }) {
  const { data: holdings } = useStrategyHoldings(id);
  const closeMutation = useClosePosition();
  const [closingSymbol, setClosingSymbol] = useState<string | null>(null);

  if (!holdings || holdings.length === 0) return null;

  const handleClose = (symbol: string) => {
    if (!window.confirm(`Close ${symbol} position at market price?`)) return;
    setClosingSymbol(symbol);
    closeMutation.mutate(
      { id, symbol },
      {
        // e.g. "not confirmed … it may still fill": the user must see it before acting.
        onError: (e) => window.alert((e as Error).message),
        onSettled: () => setClosingSymbol(null),
      }
    );
  };

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-6">
      <h3 className="text-lg font-semibold text-white mb-4">Open Positions</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-gray-500 border-b border-gray-800">
              <th className="text-left py-2 font-medium">Symbol</th>
              <th className="text-left py-2 font-medium">Side</th>
              <th className="text-right py-2 font-medium">Qty</th>
              <th className="text-right py-2 font-medium">Entry Price</th>
              <th className="text-right py-2 font-medium">Leverage</th>
              <th className="text-right py-2 font-medium">Unrealized PnL</th>
              <th className="text-right py-2 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {holdings.map((h) => (
              <tr key={h.symbol} className="border-b border-gray-800/50">
                <td className="py-2.5 text-white font-medium">{h.symbol}</td>
                <td className="py-2.5">
                  <span
                    className={cn(
                      "text-xs px-1.5 py-0.5 rounded",
                      h.type === "LONG"
                        ? "bg-green-500/10 text-green-400"
                        : "bg-red-500/10 text-red-400"
                    )}
                  >
                    {h.type}
                  </span>
                </td>
                <td className="py-2.5 text-right text-gray-300">
                  {formatNumber(h.quantity)}
                </td>
                <td className="py-2.5 text-right text-gray-300">
                  {formatCurrency(h.entryPrice)}
                </td>
                <td className="py-2.5 text-right text-gray-300">
                  {h.leverage ? `${h.leverage}x` : "-"}
                </td>
                <td
                  className={cn(
                    "py-2.5 text-right",
                    h.unrealizedPnl != null && h.unrealizedPnl >= 0
                      ? "text-green-400"
                      : "text-red-400"
                  )}
                >
                  {formatCurrency(h.unrealizedPnl)}
                  {h.unrealizedPnlPct != null && (
                    <span className="text-xs ml-1">
                      ({formatPct(h.unrealizedPnlPct)})
                    </span>
                  )}
                </td>
                <td className="py-2.5 text-right">
                  <button
                    onClick={() => handleClose(h.symbol)}
                    disabled={closingSymbol === h.symbol}
                    className="text-xs px-2.5 py-1 rounded bg-red-500/10 text-red-400 hover:bg-red-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    {closingSymbol === h.symbol ? "Closing…" : "Close"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ----- Trade History -----

function TradeHistorySection({ id }: { id: string }) {
  const { data: cycles } = useStrategyDetail(id);
  if (!cycles || cycles.length === 0) return null;

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-6">
      <h3 className="text-lg font-semibold text-white mb-4">Decision History</h3>
      <div className="space-y-4">
        {cycles.map((cycle) => (
          <div key={cycle.composeId} className="border border-gray-800 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-gray-400">
                Cycle #{cycle.cycleIndex}
              </span>
              <span className="text-xs text-gray-500">
                {new Date(cycle.createdAt).toLocaleString()}
              </span>
            </div>
            {cycle.rationale && (
              <Markdown content={cycle.rationale} className="mb-3 text-gray-400" />
            )}
            {cycle.actions.length > 0 && (
              <div className="space-y-1">
                {cycle.actions.map((a) => (
                  <div
                    key={a.instructionId}
                    className="flex items-center justify-between text-sm py-1"
                  >
                    {/* Left: action badge + symbol + qty */}
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "text-xs px-1.5 py-0.5 rounded font-mono",
                          a.action.includes("open")
                            ? "bg-blue-500/10 text-blue-400"
                            : "bg-orange-500/10 text-orange-400"
                        )}
                      >
                        {a.action.replace(/_/g, " ").toUpperCase()}
                      </span>
                      {/* Attribution: distinguish engine-initiated actions from LLM ones */}
                      {a.origin === "engine" && (
                        <span
                          className="text-xs px-1.5 py-0.5 rounded font-mono bg-purple-500/15 text-purple-300"
                          title={a.note ?? "engine-initiated"}
                        >
                          ENGINE
                        </span>
                      )}
                      <span className="text-white">{a.symbol}</span>
                      {a.quantity != null && (
                        <span className="text-gray-500">
                          qty={formatNumber(a.quantity)}
                        </span>
                      )}
                      {a.note && (
                        <span className="text-gray-500 italic truncate max-w-[16rem]">
                          {a.note}
                        </span>
                      )}
                      {a.orderId && (
                        <span
                          className="text-gray-600 font-mono"
                          title={
                            a.clientOrderId
                              ? `Exchange order ${a.orderId}, sent as ${a.clientOrderId}`
                              : `Exchange order ${a.orderId}`
                          }
                        >
                          #{a.orderId}
                        </span>
                      )}
                    </div>
                    {/* Right: price info + P&L */}
                    <div className="flex items-center gap-3 text-xs">
                      {/* For close actions show entry→exit, for opens just exec price */}
                      {a.action.includes("close") ? (
                        <span className="text-gray-500">
                          {a.entryPrice != null && (
                            <span>entry <span className="text-gray-400">@{formatNumber(a.entryPrice, 2)}</span> → </span>
                          )}
                          {a.avgExecPrice != null && (
                            <span>exit <span className="text-gray-400">@{formatNumber(a.avgExecPrice, 2)}</span></span>
                          )}
                        </span>
                      ) : (
                        a.avgExecPrice != null && (
                          <span className="text-gray-400">@{formatNumber(a.avgExecPrice, 2)}</span>
                        )
                      )}
                      {/* Cost (notional) */}
                      {a.notionalEntry != null && a.notionalEntry !== 0 && (
                        <span className="text-gray-500">
                          cost <span className="text-gray-400">{formatCurrency(a.notionalEntry)}</span>
                        </span>
                      )}
                      {/* P&L — show on all close actions */}
                      {a.action.includes("close") && a.realizedPnl != null && (
                        <span
                          className={cn(
                            "font-medium",
                            a.realizedPnl >= 0 ? "text-green-400" : "text-red-400"
                          )}
                        >
                          {formatCurrency(a.realizedPnl)}
                          {a.realizedPnlPct != null && (
                            <span className="opacity-75 ml-1">
                              ({formatPct(a.realizedPnlPct)})
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ----- AI Chat helpers -----

/** Parse mentions like "since cycle 500", "cycle 400-410", "cycle 500". */
function parseCycleRange(text: string): { from: number; to: number } | null {
  let m = text.match(/\bsince\s+cycles?\s+(\d+)\b/i);
  if (m) return { from: parseInt(m[1]), to: Infinity };
  m = text.match(/\bcycles?\s+(\d+)\s*(?:[-–]|to)\s*(\d+)\b/i);
  if (m) return { from: parseInt(m[1]), to: parseInt(m[2]) };
  m = text.match(/\bcycles?\s+(\d+)\b/i);
  if (m) { const n = parseInt(m[1]); return { from: n, to: n }; }
  return null;
}

function buildCycleContext(cycles: ComposeCycle[], range: { from: number; to: number }): string {
  const filtered = cycles.filter(
    (c) => c.cycleIndex >= range.from && c.cycleIndex <= range.to
  );
  if (!filtered.length) return "No cycles found in that range.";
  return filtered
    .map((c) => {
      const acts = c.actions
        .map(
          (a) =>
            `    ${a.action} ${a.symbol}` +
            (a.quantity != null ? ` qty=${a.quantity}` : "") +
            (a.avgExecPrice != null ? ` @${a.avgExecPrice.toFixed(2)}` : "") +
            (a.realizedPnl ? ` pnl=${a.realizedPnl.toFixed(2)}` : "")
        )
        .join("\n");
      return (
        `Cycle ${c.cycleIndex} (${new Date(c.createdAt).toLocaleString()}):\n` +
        `  Rationale: ${c.rationale ?? "N/A"}\n` +
        `  Actions:\n${acts || "    (none)"}`
      );
    })
    .join("\n\n");
}

// ----- AI Chat -----

interface Message {
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
}

const QUICK_PROMPTS = [
  "Why did you make these recent trades?",
  "Analyze the current risk exposure.",
  "Suggest improvements to the strategy prompt.",
  "Summarize the performance so far.",
];

function loadMsgs(key: string): Message[] {
  try {
    const parsed: Message[] = JSON.parse(localStorage.getItem(key) ?? "[]");
    return parsed.filter((m) => m.role !== "assistant" || m.content.trim().length > 0);
  } catch { return []; }
}

// Pure helper — scans a message string for a strategy/prompt code block and
// returns its content, or null if none is found.
// Shared between the streaming callback and the lazy proposedPrompt initializer
// so the diff banner survives page refreshes and collapse/expand cycles.
function extractPromptFromText(text: string): string | null {
  let m = text.match(/```strategy[^\n]*\n([\s\S]*?)```/i);
  if (!m) m = text.match(/```prompt[^\n]*\n([\s\S]*?)```/i);
  // Truncated response — no closing fence, grab everything after the opening tag
  if (!m) m = text.match(/```strategy[^\n]*\n([\s\S]+)$/i);
  if (!m) m = text.match(/```prompt[^\n]*\n([\s\S]+)$/i);
  return m ? m[1].trim() : null;
}

// Sentinel inserted into message content at the boundary between explanation
// and the proposed-prompt section.  Null byte never appears in LLM output and
// survives JSON / localStorage round-trips (\u0000).
const PROMPT_SENTINEL = "\x00";

// Returns true when the user message is asking to improve/modify the prompt.
function isImproveMessage(msg: string): boolean {
  const lower = msg.toLowerCase();
  return [
    "improve", "update", "modify", "change", "rewrite", "edit",
    "fix the prompt", "adjust the prompt", "tweak the prompt",
  ].some((kw) => lower.includes(kw));
}

// ChatSection: fixed bottom bar. The AI auto-detects intent — if the user
// asks for a prompt improvement it streams an explanation then a code block
// (diff banner); otherwise it answers as a general trading advisor.
// History persists in localStorage and survives deployments.
function ChatSection({ id }: { id: string }) {
  const chatKey = `smt_chat_${id}`;

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>(() => loadMsgs(chatKey));
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  // Tracks whether the user clicked "Dismiss" on the diff banner.
  // Does NOT clear proposedPrompt — dismiss is a temporary collapse, not a delete.
  // Resets to false whenever the chat panel is opened so the diff re-appears.
  const [isDiffDismissed, setIsDiffDismissed] = useState(false);
  // Lazily initialised from localStorage so the diff banner survives page
  // refreshes and collapse / expand cycles without extra effects.
  // Only restores the diff banner when the last message has BOTH a code block
  // AND non-empty explanation text — guards against code-block-only messages
  // that would produce an empty bubble.
  const [proposedPrompt, setProposedPrompt] = useState<string | null>(() => {
    const msgs = loadMsgs(chatKey);
    if (!msgs.length) return null;
    const last = msgs[msgs.length - 1];
    if (last.role !== "assistant" || !last.content) return null;
    // Sentinel case: backend emitted prompt_start event; content after sentinel is the prompt.
    const sentinelIdx = last.content.indexOf(PROMPT_SENTINEL);
    if (sentinelIdx >= 0) {
      const promptPart = last.content.slice(sentinelIdx + 1).trim();
      const final = extractPromptFromText(promptPart) ?? promptPart;
      if (final.length > 50) return final;
    }
    // Code-block case: AI wrapped the improved prompt in ```strategy...```
    const extracted = extractPromptFromText(last.content);
    if (extracted) {
      const nonCodeText = last.content
        .replace(/```strategy[\s\S]*?```/gi, "")
        .replace(/```prompt[\s\S]*?```/gi, "")
        .trim();
      return nonCodeText ? extracted : null;
    }
    // Direct case: AI output the improved prompt as raw markdown (no sentinel, no code block).
    // Restore the diff banner if the preceding user message was an improve request.
    const prevUser = msgs.length >= 2 ? msgs[msgs.length - 2] : null;
    if (prevUser?.role === "user" && isImproveMessage(prevUser.content) && last.content.trim().length > 100) {
      return last.content.trim();
    }
    return null;
  });

  const panelRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const msgContainerRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const { data: perf } = useStrategyPerformance(id);
  const { data: cycles } = useStrategyDetail(id);
  const updatePrompt = useUpdatePrompt();
  const { withAuth } = useAuthGuard();

  const currentPrompt = perf?.prompt ?? null;

  // Persist to localStorage (skip streaming placeholders)
  useEffect(() => {
    localStorage.setItem(chatKey, JSON.stringify(messages.filter((m) => !m.streaming)));
  }, [messages, chatKey]);

  // Smart scroll: only scroll the container, not the page
  useEffect(() => {
    const el = msgContainerRef.current;
    if (!el || !open) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (dist < 80) el.scrollTop = el.scrollHeight;
  }, [messages, open]);

  // Un-collapse the diff banner whenever the chat panel is opened.
  // Dismiss is a temporary hide — the diff comes back next time the panel opens.
  useEffect(() => {
    if (open) setIsDiffDismissed(false);
  }, [open]);

  // Collapse when clicking outside
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!isStreaming && panelRef.current && !panelRef.current.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // Focus textarea when opened
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => textareaRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
  }, [open]);

  const extractProposedPrompt = useCallback((text: string) => {
    const extracted = extractPromptFromText(text);
    if (!extracted) return;
    // Only show the diff banner when the response also contains explanation text.
    // If the entire response is just the code block (no preamble), the AI was
    // "primed" by history context — display it as raw text to avoid an empty bubble.
    const nonCodeText = text
      .replace(/```strategy[\s\S]*?```/gi, "")
      .replace(/```prompt[\s\S]*?```/gi, "")
      .trim();
    if (nonCodeText) setProposedPrompt(extracted);
  }, []);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || isStreaming) return;
      setInput("");
      setOpen(true);
      setProposedPrompt(null);
      setIsDiffDismissed(false);

      // Inject cycle data when user mentions specific cycles
      let messageWithCtx = trimmed;
      const cycleRange = parseCycleRange(trimmed);
      if (cycleRange && cycles?.length) {
        const ctx = buildCycleContext(cycles, cycleRange);
        messageWithCtx = `${trimmed}\n\n[Cycle context]\n${ctx}`;
      }

      // Strip strategy code blocks from assistant messages in history.
      // This prevents the AI from being "primed" to respond with code blocks
      // in subsequent turns, and reduces context token usage significantly
      // (improved prompts can be 500–1000 tokens each).
      const history = messages
        .filter((m) => !m.streaming)
        .map((m) => ({
          role: m.role,
          content:
            m.role === "assistant"
              ? m.content
                  .replace(/```strategy[\s\S]*?```/gi, "[strategy code block omitted]")
                  .replace(/```prompt[\s\S]*?```/gi, "[strategy code block omitted]")
                  .replaceAll(PROMPT_SENTINEL, "\n\n")
                  .trim()
              : m.content,
        }));

      setMessages((prev) => [
        ...prev,
        { role: "user", content: trimmed },   // show clean text in UI
        { role: "assistant", content: "", streaming: true },
      ]);
      setIsStreaming(true);

      const abort = new AbortController();
      abortRef.current = abort;

      try {
        const res = await fetch("/api/v1/strategies/chat", {
          method: "POST",
          headers: streamHeaders(),
          body: JSON.stringify({ id, message: messageWithCtx, history }),
          signal: abort.signal,
        });

        await assertStream(res);

        const reader = res.body!.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let fullContent = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            const payload = line.slice(6);
            if (payload === "[DONE]") break;
            try {
              const parsed: unknown = JSON.parse(payload);
              if (parsed && typeof parsed === "object" && "_type" in (parsed as object) &&
                  (parsed as { _type: string })._type === "prompt_start") {
                // Backend signals the boundary between explanation and proposed prompt.
                // Insert a sentinel so we can split them at render / restore time.
                fullContent += PROMPT_SENTINEL;
                setMessages((prev) => {
                  const copy = [...prev];
                  const last = copy[copy.length - 1];
                  if (last?.streaming)
                    copy[copy.length - 1] = { ...last, content: last.content + PROMPT_SENTINEL };
                  return copy;
                });
                continue;
              }
              let chunk: string;
              if (typeof parsed === "string") chunk = parsed;
              else if (parsed && typeof parsed === "object" && "error" in parsed)
                chunk = `⚠ ${(parsed as { error: string }).error}`;
              else continue;
              fullContent += chunk;
              setMessages((prev) => {
                const copy = [...prev];
                const last = copy[copy.length - 1];
                if (last?.streaming)
                  copy[copy.length - 1] = { ...last, content: last.content + chunk };
                return copy;
              });
            } catch { /* ignore */ }
          }
        }

        // Determine the proposed prompt in priority order:
        // 1. Sentinel (backend emitted prompt_start) → use content after sentinel.
        // 2. Code block (```strategy...```) → existing extraction logic.
        // 3. Improve-keyword fallback → use full response (no sentinel/code block).
        const sentinelIdx = fullContent.indexOf(PROMPT_SENTINEL);
        const codeExtracted = extractPromptFromText(fullContent);
        if (sentinelIdx >= 0) {
          const promptPart = fullContent.slice(sentinelIdx + 1).trim();
          // Strip code fences if the LLM wrapped the prompt in ```strategy...```
          const final = extractPromptFromText(promptPart) ?? promptPart;
          if (final.length > 50) setProposedPrompt(final);
        } else if (codeExtracted) {
          extractProposedPrompt(fullContent);
        } else if (isImproveMessage(trimmed) && fullContent.trim().length > 100) {
          setProposedPrompt(fullContent.trim());
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setMessages((prev) => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            if (last?.streaming)
              copy[copy.length - 1] = {
                ...last,
                content: last.content || "Error: " + (err as Error).message,
                streaming: false,
              };
            return copy;
          });
        }
      } finally {
        setMessages((prev) =>
          prev
            .map((m) => (m.streaming ? { ...m, streaming: false } : m))
            .filter((m) => m.role !== "assistant" || m.content.trim().length > 0)
        );
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [id, messages, isStreaming, cycles, extractProposedPrompt]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  };

  const handleApplyProposed = (text: string) => {
    if (!text.trim()) return;
    withAuth(() =>
      updatePrompt.mutate(
        { id, prompt: text.trim(), note: "AI improvement" },
        {
          onSuccess: () => setProposedPrompt(null),
          onError: (e) => window.alert((e as Error).message),
        }
      )
    );
  };

  const clearHistory = () => {
    localStorage.removeItem(chatKey); // wipe immediately so cleared turns never reach the AI
    setMessages([]);
    setProposedPrompt(null);
    setIsDiffDismissed(false);
  };

  return (
    <>
      <div
        ref={panelRef}
        className="fixed bottom-0 left-64 right-0 z-40 bg-gray-950 border-t border-gray-800 shadow-2xl"
      >
        {open && (
          <div className="border-b border-gray-800">
            {/* Header */}
            <div className="max-w-7xl mx-auto px-6 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold text-white">Ask AI</span>
                <span className="text-xs text-gray-500">AI auto-detects prompt improvements</span>
              </div>
              <div className="flex items-center gap-3">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={clearHistory}
                    className="text-xs text-gray-600 hover:text-gray-400 transition-colors"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="text-gray-500 hover:text-gray-300 text-xl leading-none transition-colors"
                  aria-label="Close chat"
                >
                  ×
                </button>
              </div>
            </div>

            {/* Messages — single scrollable area */}
            <div
              ref={msgContainerRef}
              className="max-w-7xl mx-auto px-6 pb-4 max-h-[50vh] overflow-y-auto"
            >
              {messages.length === 0 ? (
                <div className="flex flex-wrap gap-2">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => send(q)}
                      disabled={isStreaming}
                      className="text-xs px-3 py-1.5 rounded-lg bg-gray-800 border border-gray-700 text-gray-400 hover:border-blue-500 hover:text-blue-300 transition-colors disabled:opacity-40"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-3">
                  {messages.map((m, i) => {
                    // Never render a non-streaming assistant message with no content
                    if (m.role === "assistant" && !m.content && !m.streaming) return null;

                    // Pre-compute stripped text once so we can use it in both
                    // the embedDiff guard and the displayText calculation.
                    const strippedContent = m.content
                      .replace(/```strategy[\s\S]*?```/gi, "")
                      .replace(/```prompt[\s\S]*?```/gi, "")
                      .trim();
                    // Embed the diff banner when proposedPrompt is set, streaming
                    // is complete, and this is the last assistant message.
                    const hasStrategyBlock =
                      m.role === "assistant" &&
                      /```(strategy|prompt)/i.test(m.content);
                    const embedDiff =
                      !!proposedPrompt &&
                      !isDiffDismissed &&
                      !isStreaming &&
                      m.role === "assistant" &&
                      i === messages.length - 1;

                    // Compute display text:
                    // • embedDiff + code block  → strip the code fence, show explanation
                    // • embedDiff + sentinel     → show only the part before the sentinel
                    // • embedDiff + neither      → nothing above the banner (full content is prompt)
                    // • plain (no diff banner)   → full content, sentinel replaced with newline
                    const hasSentinel = m.content.includes(PROMPT_SENTINEL);
                    const displayText = embedDiff
                      ? hasStrategyBlock
                        ? strippedContent
                        : hasSentinel
                          ? m.content.split(PROMPT_SENTINEL)[0].trim()
                          : ""
                      : m.content.replaceAll(PROMPT_SENTINEL, "\n\n");

                    return (
                      <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                        <div
                          className={cn(
                            "rounded-xl px-4 py-2.5 text-sm",
                            embedDiff ? "w-full" : "max-w-[80%] whitespace-pre-wrap",
                            m.role === "user"
                              ? "bg-blue-600 text-white"
                              : "bg-gray-800 text-gray-200 border border-gray-700"
                          )}
                        >
                          {embedDiff ? (
                            <>
                              {/* Explanation text (bullets from step 2), above the diff */}
                              {displayText && (
                                <Markdown
                                  content={displayText}
                                  className="mb-3 text-gray-200"
                                />
                              )}
                              <PromptDiffBanner
                                currentPrompt={currentPrompt ?? ""}
                                proposedPrompt={proposedPrompt}
                                onApply={handleApplyProposed}
                                applying={updatePrompt.isPending}
                                onDismiss={() => setIsDiffDismissed(true)}
                              />
                            </>
                          ) : m.role === "assistant" && !m.streaming ? (
                            // Finished assistant turn: render markdown (tables,
                            // bullets, code). Streaming/user text stays raw so the
                            // inline typing indicator sits beside partial content.
                            <Markdown content={displayText} className="text-gray-200" />
                          ) : (
                            <>
                              {displayText}
                              {m.streaming && (
                                <span className="inline-flex gap-0.5 ml-1">
                                  <span className="animate-bounce" style={{ animationDelay: "0ms" }}>·</span>
                                  <span className="animate-bounce" style={{ animationDelay: "150ms" }}>·</span>
                                  <span className="animate-bounce" style={{ animationDelay: "300ms" }}>·</span>
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Input strip — always visible */}
        <div className="max-w-7xl mx-auto px-6 py-3 flex gap-2 items-center">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onFocus={() => setOpen(true)}
            onKeyDown={handleKeyDown}
            disabled={isStreaming}
            placeholder="Ask about your strategy or say 'improve the prompt'…  (Enter · Shift+Enter for newline)"
            rows={1}
            className="flex-1 bg-gray-900 border border-gray-700 rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-blue-500 resize-none disabled:opacity-50 placeholder-gray-600"
          />
          {isStreaming ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="px-4 py-2 rounded-lg bg-red-600/20 text-red-400 hover:bg-red-600/30 text-sm font-medium transition-colors whitespace-nowrap"
            >
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => send(input)}
              disabled={!input.trim()}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-medium transition-colors"
            >
              Send
            </button>
          )}
        </div>
      </div>

      {/* Spacer keeps the last section from being obscured by the fixed bar */}
      <div className="h-16" />
    </>
  );
}

// ----- Prompt diff banner -----

type DiffViewMode = "inline" | "split" | "full" | "edit";

function ViewBtn({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "px-2.5 py-1 rounded text-xs transition-colors",
        active ? "bg-gray-600 text-white" : "text-gray-400 hover:text-gray-200"
      )}
    >
      {children}
    </button>
  );
}

function PromptDiffBanner({
  currentPrompt,
  proposedPrompt,
  onApply,
  applying,
  onDismiss,
}: {
  currentPrompt: string;
  proposedPrompt: string;
  onApply: (text: string) => void;
  applying: boolean;
  onDismiss: () => void;
}) {
  // Default to "full" when there's no current prompt to diff against
  const [viewMode, setViewMode] = useState<DiffViewMode>(currentPrompt ? "inline" : "full");
  // editText tracks what will actually be applied — starts equal to proposedPrompt
  const [editText, setEditText] = useState(proposedPrompt);

  // Sync editText if the AI produces a new proposal
  useEffect(() => { setEditText(proposedPrompt); }, [proposedPrompt]);

  // Diff is always computed against the (possibly edited) text so the user
  // can see how their edits compare to the current prompt in real time.
  const changes = diffLines(currentPrompt, editText);
  const isDirty = editText !== proposedPrompt;

  return (
    <div className="bg-green-900/20 border border-green-700/40 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-green-700/30 flex-wrap gap-2">
        <span className="text-sm text-green-400 font-medium">
          ✦ AI proposed an improved prompt{isDirty && <span className="text-yellow-400 ml-1">(edited)</span>}
        </span>
        <div className="flex items-center gap-2 flex-wrap">
          {/* View mode toggle */}
          <div className="flex rounded bg-gray-800/80 p-0.5 gap-0.5">
            <ViewBtn active={viewMode === "inline"} onClick={() => setViewMode("inline")}>
              Inline diff
            </ViewBtn>
            <ViewBtn active={viewMode === "split"} onClick={() => setViewMode("split")}>
              Side by side
            </ViewBtn>
            <ViewBtn active={viewMode === "full"} onClick={() => setViewMode("full")}>
              Updated only
            </ViewBtn>
            <ViewBtn active={viewMode === "edit"} onClick={() => setViewMode("edit")}>
              ✎ Edit
            </ViewBtn>
          </div>
          <button
            onClick={onDismiss}
            className="text-xs text-gray-500 hover:text-gray-300 px-2 py-1 transition-colors"
          >
            Dismiss
          </button>
          <button
            onClick={() => onApply(editText)}
            disabled={applying || !editText.trim()}
            className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-medium hover:bg-green-500 disabled:opacity-40 transition-colors"
          >
            {applying ? "Applying…" : "Apply Prompt"}
          </button>
        </div>
      </div>

      {/* Body */}
      <div className={cn("text-xs font-mono", viewMode !== "edit" && "max-h-72 overflow-y-auto")}>
        {viewMode === "inline" && <InlineDiff changes={changes} />}
        {viewMode === "split" && <SplitDiff changes={changes} />}
        {viewMode === "full" && (
          <pre className="px-4 py-3 text-gray-200 whitespace-pre-wrap leading-5">
            {editText}
          </pre>
        )}
        {viewMode === "edit" && (
          <textarea
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            rows={16}
            className="w-full bg-gray-950 px-4 py-3 text-gray-200 outline-none focus:ring-1 focus:ring-green-600 resize-y leading-5"
            spellCheck={false}
          />
        )}
      </div>

      {/* Stats row — hidden in edit mode */}
      {viewMode !== "full" && viewMode !== "edit" && (() => {
        const added = changes.filter((c) => c.added).reduce((n, c) => n + c.value.split("\n").length - 1, 0);
        const removed = changes.filter((c) => c.removed).reduce((n, c) => n + c.value.split("\n").length - 1, 0);
        return (
          <div className="px-4 py-1.5 border-t border-green-700/20 flex gap-4 text-xs">
            <span className="text-green-400">+{added} added</span>
            <span className="text-red-400">−{removed} removed</span>
          </div>
        );
      })()}
    </div>
  );
}

// ----- Shared -----

function Stat({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color?: string;
}) {
  return (
    <div>
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className={cn("text-sm font-medium", color || "text-gray-200")}>
        {value}
      </div>
    </div>
  );
}
