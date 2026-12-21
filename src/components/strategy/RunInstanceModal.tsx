import { useState } from "react";

export interface RunInstancePayload {
  strategyName: string;
  initialCapital: number;
  pinned: boolean;
  live: boolean;
  apiKey?: string;
  apiSecret?: string;
  maxLeverage?: number;
  expectedFeeRatePct?: number;
}

// Dialog for running another owner's public strategy as one's own strategy: on
// paper, or live in one's own exchange account for a share of what it makes. The
// strategy's prompt, rules and model stay with its owner either way.
export function RunInstanceModal({
  name,
  feeRatePct,
  liveAvailable,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  name: string;
  feeRatePct: number;
  // Live is offered for strategies that trade on Binance.
  liveAvailable: boolean;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (p: RunInstancePayload) => void;
}) {
  const [strategyName, setStrategyName] = useState(`${name} (mine)`);
  const [amount, setAmount] = useState("10000");
  const [pinned, setPinned] = useState(false);
  const [live, setLive] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [leverage, setLeverage] = useState("");

  const capital = Number(amount);
  const cap = leverage.trim() === "" ? 0 : Number(leverage);
  const paperValid = amount.trim() !== "" && Number.isFinite(capital) && capital > 0;
  const liveValid =
    apiKey.trim() !== "" && apiSecret.trim() !== "" && Number.isFinite(cap) && cap >= 0;
  const valid = strategyName.trim() !== "" && (live ? liveValid : paperValid);

  const input =
    "mt-1 w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500";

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
          A strategy of your own that trades by this one. Its prompt, rules and model stay
          with its owner and are not shown to you. It counts as one of your strategies.
        </p>

        {liveAvailable && (
          <div className="mt-4">
            <label className="block text-xs text-gray-500 mb-1">Mode</label>
            <div className="flex rounded-lg bg-gray-800/80 p-0.5 gap-0.5">
              {([false, true] as const).map((m) => (
                <button
                  key={String(m)}
                  type="button"
                  onClick={() => setLive(m)}
                  className={
                    "flex-1 px-3 py-1.5 rounded text-xs font-medium transition-colors " +
                    (live === m ? "bg-gray-600 text-white" : "text-gray-400 hover:text-gray-200")
                  }
                >
                  {m ? "Live (your Binance account)" : "Paper (simulated)"}
                </button>
              ))}
            </div>
          </div>
        )}

        <label className="block mt-4 text-xs text-gray-500">Name</label>
        <input value={strategyName} onChange={(e) => setStrategyName(e.target.value)} className={input} />

        {!live && (
          <>
            <label className="block mt-4 text-xs text-gray-500">Paper capital</label>
            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              className={input}
            />
          </>
        )}

        {live && (
          <>
            <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-200/90">
              Use a futures account or sub-account kept for this strategy alone, with no
              open positions: it is not started in an account that holds any, nor in one
              that already runs a strategy here. The strategy treats the whole account as
              its own, and the fee is on the whole account&apos;s result while it runs,
              trades you make there by hand included.
            </div>
            <label className="block mt-4 text-xs text-gray-500">Binance API key</label>
            <input
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              autoComplete="off"
              className={input}
            />
            <label className="block mt-4 text-xs text-gray-500">Binance API secret</label>
            <input
              value={apiSecret}
              onChange={(e) => setApiSecret(e.target.value)}
              type="password"
              autoComplete="off"
              className={input}
            />
            <p className="mt-1 text-xs text-gray-500">
              A key for futures trading with withdrawals off (one that can withdraw is
              refused). The keys are stored encrypted and never shown again. The
              account&apos;s balance is the strategy&apos;s capital.
            </p>
            <label className="block mt-4 text-xs text-gray-500">
              Your limit on leverage (optional)
            </label>
            <input
              value={leverage}
              onChange={(e) => setLeverage(e.target.value)}
              inputMode="decimal"
              placeholder="the strategy's own"
              className={input}
            />
            <p className="mt-1 text-xs text-gray-500">
              The lower of your limit and the strategy&apos;s applies, whatever its owner
              sets later.
            </p>
            <div className="mt-4 rounded-lg border border-gray-700 bg-gray-800/40 px-3 py-2 text-xs text-gray-300">
              <span className="font-medium text-white">Fee: {feeRatePct}%</span> of the
              account&apos;s realized profit while the strategy runs, as Binance records it,
              net of commissions and funding, only on profit above your previous high. A
              statement is issued every 30 days and when you delete the strategy; a
              position the account still holds then is settled at Binance&apos;s mark price.
              You pay the owner directly. A statement unpaid for 7 days stops the
              strategy, and you can run it live again once it is paid. If the keys stop
              working for a day, the strategy is ended as of the account&apos;s last read.
            </div>
          </>
        )}

        <div className="mt-4 space-y-2">
          <label className="flex items-start gap-2 text-sm text-gray-300 cursor-pointer">
            <input type="radio" checked={!pinned} onChange={() => setPinned(false)} className="mt-1" />
            <span>
              Keep up to date
              <span className="block text-xs text-gray-500">
                When the owner changes the strategy, yours restarts on the change.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-gray-300 cursor-pointer">
            <input type="radio" checked={pinned} onChange={() => setPinned(true)} className="mt-1" />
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
              onConfirm({
                strategyName: strategyName.trim(),
                initialCapital: live ? 0 : capital,
                pinned,
                live,
                apiKey: live ? apiKey.trim() : undefined,
                apiSecret: live ? apiSecret.trim() : undefined,
                maxLeverage: live && cap > 0 ? cap : undefined,
                expectedFeeRatePct: live ? feeRatePct : undefined,
              })
            }
            className={
              "text-sm px-4 py-2 rounded-lg text-white disabled:opacity-50 " +
              (live ? "bg-amber-600 hover:bg-amber-500" : "bg-blue-600 hover:bg-blue-500")
            }
          >
            {busy ? "Starting…" : live ? "Run live" : "Run on paper"}
          </button>
        </div>
      </div>
    </div>
  );
}
