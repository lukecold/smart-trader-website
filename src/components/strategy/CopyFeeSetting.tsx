import { useDashboard, useSetCopyFee } from "@/api/strategies";
import { useAuthGuard } from "@/hooks/useAuthGuard";

const RATES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

// The share of a copy-trader's profit the owner charges — rendered only for the
// strategy's owner (ownership and the current rate come from the dashboard query,
// like VisibilityToggle). A change applies to copy-trades started from then on.
export function CopyFeeSetting({ id }: { id: string }) {
  const { data } = useDashboard();
  const setFee = useSetCopyFee();
  const { withAuth } = useAuthGuard();

  const item = data?.strategies.find((s) => s.strategyId === id);
  if (!item || !item.isOwner) return null;

  return (
    <label className="flex items-center gap-2" title="Applies to copy-trades started from now on">
      <span className="text-xs text-gray-500">Copy fee</span>
      <select
        value={item.copyFeeRatePct}
        disabled={setFee.isPending}
        onChange={(e) =>
          withAuth(() =>
            setFee.mutate(
              { id, ratePct: Number(e.target.value) },
              { onError: (err) => alert((err as Error).message) }
            )
          )
        }
        className="bg-gray-800 border border-gray-700 rounded-lg px-2 py-1 text-xs text-gray-200 outline-none focus:border-blue-500 disabled:opacity-60"
      >
        {!RATES.includes(item.copyFeeRatePct) && (
          <option value={item.copyFeeRatePct}>{item.copyFeeRatePct}%</option>
        )}
        {RATES.map((r) => (
          <option key={r} value={r}>
            {r}%
          </option>
        ))}
      </select>
    </label>
  );
}
