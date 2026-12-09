import { useState } from "react";

export interface RunInstancePayload {
  strategyName: string;
  initialCapital: number;
  pinned: boolean;
}

// Dialog for running another owner's public strategy as one's own paper
// strategy. The strategy's prompt, rules and model stay with its owner: the
// caller chooses only a name, the paper capital, and whether to follow the
// owner's later changes.
export function RunInstanceModal({
  name,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  name: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (p: RunInstancePayload) => void;
}) {
  const [strategyName, setStrategyName] = useState(`${name} (mine)`);
  const [amount, setAmount] = useState("10000");
  const [pinned, setPinned] = useState(false);

  const capital = Number(amount);
  const valid =
    strategyName.trim() !== "" && amount.trim() !== "" && Number.isFinite(capital) && capital > 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <div
        className="bg-gray-900 border border-gray-800 rounded-xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-lg font-semibold text-white">Run {name}</h3>
        <p className="mt-1 text-sm text-gray-400">
          A strategy of your own that trades by this one, on paper. Its prompt, rules and
          model stay with its owner and are not shown to you. It counts as one of your
          strategies.
        </p>

        <label className="block mt-4 text-xs text-gray-500">Name</label>
        <input
          value={strategyName}
          onChange={(e) => setStrategyName(e.target.value)}
          className="mt-1 w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
        />

        <label className="block mt-4 text-xs text-gray-500">Paper capital</label>
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          className="mt-1 w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
        />

        <div className="mt-4 space-y-2">
          <label className="flex items-start gap-2 text-sm text-gray-300 cursor-pointer">
            <input
              type="radio"
              checked={!pinned}
              onChange={() => setPinned(false)}
              className="mt-1"
            />
            <span>
              Keep up to date
              <span className="block text-xs text-gray-500">
                When the owner changes the strategy, yours restarts on the change.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-gray-300 cursor-pointer">
            <input
              type="radio"
              checked={pinned}
              onChange={() => setPinned(true)}
              className="mt-1"
            />
            <span>
              Stay on the strategy as it is now
              <span className="block text-xs text-gray-500">
                The owner&apos;s later changes do not reach yours.
              </span>
            </span>
          </label>
        </div>

        {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

        <div className="mt-6 flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="text-sm px-4 py-2 rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700"
          >
            Cancel
          </button>
          <button
            disabled={!valid || busy}
            onClick={() =>
              onConfirm({ strategyName: strategyName.trim(), initialCapital: capital, pinned })
            }
            className="text-sm px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {busy ? "Starting…" : "Run on paper"}
          </button>
        </div>
      </div>
    </div>
  );
}
