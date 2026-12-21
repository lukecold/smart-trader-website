import { useFeeStatements, useMarkStatementPaid, type FeeStatement } from "@/api/strategies";
import { useAuthStore } from "@/stores/auth";
import { formatCurrency, cn } from "@/lib/utils";

const STATUS_STYLE: Record<FeeStatement["status"], string> = {
  settled: "bg-gray-700 text-gray-300",
  issued: "bg-amber-500/20 text-amber-300",
  overdue: "bg-red-500/20 text-red-300",
  paid: "bg-green-500/20 text-green-300",
};

const STATUS_LABEL: Record<FeeStatement["status"], string> = {
  settled: "Nothing due",
  issued: "Due",
  overdue: "Overdue",
  paid: "Paid",
};

function day(ms: number | null): string {
  return ms == null ? "-" : new Date(ms).toLocaleDateString();
}

// Copy-trade fee statements: what the signed-in user owes the owners of strategies
// they copy-trade live, and what copy-traders owe them for their own strategies.
// The platform moves no money: the two settle directly and the owner marks a
// statement paid.
export function Billing() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const { data, isLoading, error } = useFeeStatements();
  const markPaid = useMarkStatementPaid();

  if (!isAuthenticated) {
    return <p className="text-gray-400">Sign in to see your copy-trade fee statements.</p>;
  }
  if (isLoading) return <p className="text-gray-400">Loading…</p>;
  if (error) return <p className="text-red-400">{(error as Error).message}</p>;

  const owed = data?.owed ?? [];
  const earned = data?.earned ?? [];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white">Billing</h1>
        <p className="mt-1 text-sm text-gray-400">
          A strategy&apos;s owner charges a share of the realized profit that copy-trading it
          live, or running it live in your own account, makes you, net of trading fees. A
          statement is issued every 30 days from the start and when it ends, only on profit
          above your previous high. It is settled between the two directly; one left unpaid
          for 7 days stops the copy-trade or the strategy. A{" "}
          <span className="text-green-400">✓</span> next to a fee means every order on record
          behind it was checked against the exchange&apos;s own trades; a{" "}
          <span className="text-amber-400">~</span> means some
          could not be. Hover the mark for what a statement rests on.
        </p>
      </div>

      <section>
        <h2 className="text-lg font-semibold text-white mb-3">What you owe</h2>
        <StatementTable rows={owed} empty="You have no fee statements as a copy-trader." />
      </section>

      <section>
        <h2 className="text-lg font-semibold text-white mb-3">What you are owed</h2>
        <StatementTable
          rows={earned}
          owner
          empty="No fee statements have been issued for your strategies."
          onPaid={(id) => {
            // There is no undo: a paid statement stays paid.
            if (window.confirm("Mark this statement as paid? This cannot be undone.")) {
              markPaid.mutate(id, { onError: (err) => alert((err as Error).message) });
            }
          }}
          busy={markPaid.isPending}
        />
      </section>
    </div>
  );
}

// reconciledNote says what a statement's result rests on: orders checked against
// the exchange or left as recorded, and positions settled without an order.
function reconciledNote(st: FeeStatement): string {
  const orders = st.reconciled
    ? "Every order on record for this copy-trade up to the end of the period was checked against the exchange's own trades."
    : "At least one order could not be confirmed with the exchange, or its fee could not be taken from it: it is billed as recorded.";
  if (!st.settledPnl) return orders;
  return `${orders} ${formatCurrency(st.settledPnl)} of the result is no order: positions still open when the copy-trade ended, settled at the strategy's price.`;
}

function StatementTable({
  rows,
  empty,
  owner = false,
  onPaid,
  busy = false,
}: {
  rows: FeeStatement[];
  empty: string;
  owner?: boolean;
  onPaid?: (id: number) => void;
  busy?: boolean;
}) {
  if (rows.length === 0) return <p className="text-sm text-gray-500">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-800">
      <table className="w-full text-sm">
        <thead className="text-xs text-gray-500 bg-gray-900/60">
          <tr>
            <th className="text-left px-3 py-2 font-medium">Strategy</th>
            <th className="text-left px-3 py-2 font-medium">{owner ? "Copy-trader" : "Pay to"}</th>
            <th className="text-left px-3 py-2 font-medium">Period</th>
            <th className="text-right px-3 py-2 font-medium">Net result</th>
            <th className="text-right px-3 py-2 font-medium">Billable profit</th>
            <th className="text-right px-3 py-2 font-medium">Rate</th>
            <th className="text-right px-3 py-2 font-medium">Fee</th>
            {owner && <th className="text-right px-3 py-2 font-medium">Platform share</th>}
            <th className="text-left px-3 py-2 font-medium">Status</th>
            {owner && <th className="px-3 py-2" />}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-800">
          {rows.map((st) => (
            <tr key={st.id} className="text-gray-300">
              <td className="px-3 py-2">
                {st.strategyName || st.strategyId.slice(0, 20)}
                <span className="ml-1.5 text-xs text-gray-500">
                  {st.kind === "instance" ? "run live" : "copy-trade"}
                </span>
              </td>
              <td className="px-3 py-2">{(owner ? st.followerEmail : st.ownerEmail) || "-"}</td>
              <td className="px-3 py-2 whitespace-nowrap">
                {day(st.periodStart)} – {day(st.periodEnd)}
              </td>
              <td className="px-3 py-2 text-right">
                {formatCurrency(st.realizedPnl - st.tradingFees)}
              </td>
              <td className="px-3 py-2 text-right">{formatCurrency(st.billableProfit)}</td>
              <td className="px-3 py-2 text-right">{st.feeRatePct}%</td>
              <td className="px-3 py-2 text-right font-semibold text-white whitespace-nowrap">
                {formatCurrency(st.feeDue)}
                <span
                  className={cn("ml-1.5 text-xs font-normal", st.reconciled ? "text-green-400" : "text-amber-400")}
                  title={reconciledNote(st)}
                >
                  {st.reconciled ? "✓" : "~"}
                </span>
              </td>
              {owner && (
                <td className="px-3 py-2 text-right">{formatCurrency(st.platformShare ?? 0)}</td>
              )}
              <td className="px-3 py-2 whitespace-nowrap">
                <span className={cn("text-xs px-2 py-0.5 rounded-full", STATUS_STYLE[st.status])}>
                  {STATUS_LABEL[st.status]}
                </span>
                {st.status === "issued" && (
                  <span className="ml-2 text-xs text-gray-500">by {day(st.dueAt)}</span>
                )}
              </td>
              {owner && (
                <td className="px-3 py-2 text-right">
                  {(st.status === "issued" || st.status === "overdue") && onPaid && (
                    <button
                      onClick={() => onPaid(st.id)}
                      disabled={busy}
                      className="text-xs px-3 py-1 rounded-lg bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
                    >
                      Mark paid
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
