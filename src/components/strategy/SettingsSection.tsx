import { useState } from "react";
import {
  useDashboard,
  useProviderModels,
  useStrategyConfig,
  useUpdateStrategyConfig,
} from "@/api/strategies";
import { MODEL_PRESETS } from "@/lib/models";

// Owner-only strategy settings: decision frequency, max leverage, LLM
// provider/model + api key, and the trade-notification channel (Discord /
// Slack / off). Read-only by default; the ✎ Edit button reveals the form.
// Saved edits hot-apply to the live strategy (no restart): cadence on the
// loop's next tick, model/key on the next LLM cycle, leverage immediately.
// Secret fields (LLM key, Slack token) are write-only — the server shows them
// masked; the Discord webhook is the owner's own channel URL and is shown.

// Decision-interval unit → seconds (mirrors the create page).
const INTERVAL_UNITS: Record<string, { label: string; seconds: number }> = {
  sec: { label: "Seconds", seconds: 1 },
  min: { label: "Minutes", seconds: 60 },
  hour: { label: "Hours", seconds: 3600 },
  day: { label: "Days", seconds: 86400 },
};
const UNIT_ORDER = ["day", "hour", "min", "sec"];

// Largest whole unit that divides the interval evenly (600s → 10 min, 3600s → 1 hour).
function secondsToParts(sec: number): { value: number; unit: string } {
  for (const unit of UNIT_ORDER) {
    const s = INTERVAL_UNITS[unit].seconds;
    if (sec % s === 0) return { value: sec / s, unit };
  }
  return { value: sec, unit: "sec" };
}

function humanInterval(sec: number | null): string {
  if (sec == null) return "5 minutes (default)";
  const { value, unit } = secondsToParts(sec);
  const base = { sec: "second", min: "minute", hour: "hour", day: "day" }[unit] ?? "second";
  return `${value} ${base}${value === 1 ? "" : "s"}`;
}

const inputCls =
  "bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm outline-none focus:border-blue-500";

export function SettingsSection({ id }: { id: string }) {
  const { data: dash } = useDashboard();
  const isOwner = dash?.strategies.some((s) => s.strategyId === id && s.isOwner) ?? false;
  const { data: cfg } = useStrategyConfig(id, isOwner);
  const update = useUpdateStrategyConfig();

  const [editing, setEditing] = useState(false);
  const [intervalNum, setIntervalNum] = useState("");
  const [intervalUnit, setIntervalUnit] = useState("min");
  const [leverage, setLeverage] = useState("");
  const [provider, setProvider] = useState("");
  const [model, setModel] = useState("");
  const [customModel, setCustomModel] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [notifChannel, setNotifChannel] = useState("");
  const [notifWebhook, setNotifWebhook] = useState("");
  const [notifToken, setNotifToken] = useState("");
  const [notifTarget, setNotifTarget] = useState("");
  const [autopilot, setAutopilot] = useState(false);
  const [autopilotRisk, setAutopilotRisk] = useState("1");
  const [error, setError] = useState("");

  // Model discovery for the provider currently selected in the form (hook must run
  // unconditionally, before the ownership early-return).
  const { data: fetched } = useProviderModels(provider);

  if (!isOwner || !cfg) return null;

  const models = fetched && fetched.length > 0 ? fetched : MODEL_PRESETS[provider] ?? [];
  const decideSeconds = Number(intervalNum) * (INTERVAL_UNITS[intervalUnit]?.seconds ?? 1);
  const notif = cfg.notification;

  const startEdit = () => {
    const parts =
      cfg.decideIntervalSeconds != null ? secondsToParts(cfg.decideIntervalSeconds) : { value: 5, unit: "min" };
    setIntervalNum(String(parts.value));
    setIntervalUnit(parts.unit);
    setLeverage(cfg.maxLeverage != null ? String(cfg.maxLeverage) : "");
    setProvider(cfg.modelProvider ?? "deepseek");
    setModel(cfg.modelId ?? "");
    setCustomModel(false);
    setApiKey("");
    setNotifChannel(notif?.channel ?? "");
    setNotifWebhook(notif?.webhookUrl ?? "");
    setNotifToken("");
    setNotifTarget(notif?.target ?? "");
    setAutopilot(cfg.autopilotEnabled ?? false);
    setAutopilotRisk(String((cfg.autopilotRiskPct ?? 0.01) * 100));
    setError("");
    setEditing(true);
  };

  const save = () => {
    if (!(decideSeconds >= 60 && decideSeconds <= 86400)) {
      setError("Decision frequency must be between 1 minute and 1 day.");
      return;
    }
    const lev = Number(leverage);
    if (!(lev >= 1 && lev <= 20)) {
      setError("Max leverage must be between 1 and 20.");
      return;
    }
    if (!autopilot && !model.trim()) {
      setError("Model cannot be empty.");
      return;
    }
    const input: Parameters<typeof update.mutate>[0] = { id };
    if (decideSeconds !== cfg.decideIntervalSeconds) input.decide_interval_seconds = decideSeconds;
    if (lev !== cfg.maxLeverage) input.max_leverage = lev;
    if (provider !== cfg.modelProvider) input.model_provider = provider;
    if (model.trim() !== cfg.modelId) input.model_id = model.trim();
    // The LLM key is write-only: send it only when the owner typed a new one.
    if (apiKey.trim()) input.api_key = apiKey.trim();

    // Autopilot (deterministic, no-LLM) toggle + per-trade risk %.
    const apRisk = Number(autopilotRisk) / 100;
    if (autopilot !== (cfg.autopilotEnabled ?? false)) input.autopilot_enabled = autopilot;
    if (apRisk !== (cfg.autopilotRiskPct ?? 0.01)) {
      if (!(apRisk >= 0.001 && apRisk <= 0.2)) {
        setError("Autopilot risk must be between 0.1% and 20%.");
        return;
      }
      input.autopilot_risk_pct = apRisk;
    }

    // Notification block — sent only when something in it changed. The Slack
    // token stays server-side when left blank (backend keeps the stored one).
    const channelChanged = notifChannel !== (notif?.channel ?? "");
    const webhookChanged = notifChannel === "discord" && notifWebhook.trim() !== (notif?.webhookUrl ?? "");
    const slackChanged =
      notifChannel === "slack" && (notifToken.trim() !== "" || notifTarget.trim() !== (notif?.target ?? ""));
    if (channelChanged || webhookChanged || slackChanged) {
      input.notification = {
        channel: notifChannel,
        webhook_url: notifChannel === "discord" ? notifWebhook.trim() : undefined,
        api_key: notifChannel === "slack" && notifToken.trim() ? notifToken.trim() : undefined,
        target: notifChannel === "slack" ? notifTarget.trim() : undefined,
      };
    }
    if (Object.keys(input).length === 1) {
      setEditing(false); // nothing changed
      return;
    }
    update.mutate(input, {
      onSuccess: () => {
        setEditing(false);
        setError("");
      },
      onError: (e) => setError((e as Error).message),
    });
  };

  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900/60 p-4 mb-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-gray-200">Settings</h3>
        {!editing && (
          <button
            onClick={startEdit}
            className="text-xs text-gray-500 hover:text-gray-300 border border-gray-700 hover:border-gray-500 rounded-lg px-2 py-1 transition-colors"
          >
            ✎ Edit
          </button>
        )}
      </div>

      {!editing ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <ROStat label="Decision frequency" value={humanInterval(cfg.decideIntervalSeconds)} />
          <ROStat label="Max leverage" value={cfg.maxLeverage != null ? `${cfg.maxLeverage}x` : "-"} />
          <ROStat label="LLM provider" value={cfg.autopilotEnabled ? "— (unused)" : cfg.modelProvider || "-"} />
          <ROStat label="Model" value={cfg.autopilotEnabled ? "— (unused)" : cfg.modelId || "-"} />
          <ROStat label="LLM API key" value={cfg.autopilotEnabled ? "— (unused)" : cfg.llmApiKeyMasked || "not set"} />
          <ROStat
            label="Autopilot (no LLM)"
            value={
              cfg.autopilotEnabled
                ? `on · ${((cfg.autopilotRiskPct ?? 0.01) * 100).toFixed(1)}% risk/trade`
                : "off"
            }
          />
          <div>
            <div className="text-xs text-gray-500 mb-1">Notifications</div>
            {notif ? (
              <>
                <div className="text-sm font-medium text-gray-200 capitalize">
                  {notif.channel}
                  {notif.target ? ` · ${notif.target}` : ""}
                </div>
                {notif.webhookUrl && (
                  <div className="text-[11px] text-gray-500 break-all">{notif.webhookUrl}</div>
                )}
              </>
            ) : (
              <div className="text-sm font-medium text-gray-200">off</div>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs text-gray-500">Decision frequency</span>
              <div className="mt-1 flex gap-2">
                <input
                  type="number"
                  min={1}
                  value={intervalNum}
                  onChange={(e) => setIntervalNum(e.target.value)}
                  className={`w-24 ${inputCls}`}
                />
                <select
                  value={intervalUnit}
                  onChange={(e) => setIntervalUnit(e.target.value)}
                  className={inputCls}
                >
                  {UNIT_ORDER.map((u) => (
                    <option key={u} value={u}>
                      {INTERVAL_UNITS[u].label}
                    </option>
                  ))}
                </select>
              </div>
              <span className="text-[11px] text-gray-600 mt-1 block">
                = {decideSeconds ? decideSeconds.toLocaleString() : "?"}s per cycle
              </span>
            </label>

            <label className="block">
              <span className="text-xs text-gray-500">Max leverage (1–20)</span>
              <input
                type="number"
                min={1}
                max={20}
                step={0.5}
                value={leverage}
                onChange={(e) => setLeverage(e.target.value)}
                className={`mt-1 w-full ${inputCls}`}
              />
            </label>

            {!autopilot && (
              <>
                <label className="block">
                  <span className="text-xs text-gray-500">LLM provider</span>
                  <select
                    value={provider}
                    onChange={(e) => {
                      const prov = e.target.value;
                      setProvider(prov);
                      setCustomModel(false);
                      const defaults = MODEL_PRESETS[prov];
                      if (defaults?.[0]) setModel(defaults[0]);
                    }}
                    className={`mt-1 w-full ${inputCls}`}
                  >
                    <option value="deepseek">DeepSeek</option>
                    <option value="openrouter">OpenRouter</option>
                    <option value="openai">OpenAI</option>
                    <option value="google">Google</option>
                  </select>
                </label>

                <div className="block">
                  <label htmlFor={`settings-model-${id}`} className="text-xs text-gray-500">Model</label>
                  <select
                    id={`settings-model-${id}`}
                    value={customModel || !models.includes(model) ? "" : model}
                    onChange={(e) => {
                      const selected = e.target.value;
                      setCustomModel(selected === "");
                      if (selected) setModel(selected);
                    }}
                    className={`mt-1 w-full ${inputCls}`}
                  >
                    {models.map((m) => (
                      <option key={m} value={m}>
                        {provider === "deepseek" && m === "deepseek-flash"
                          ? "DeepSeek V4.1 Flash (deepseek-flash)"
                          : m}
                      </option>
                    ))}
                    <option value="">Custom model ID…</option>
                  </select>
                  {(customModel || !models.includes(model)) && (
                    <input
                      aria-label="Custom model ID"
                      value={model}
                      onChange={(e) => {
                        setCustomModel(true);
                        setModel(e.target.value);
                      }}
                      placeholder="Enter a model ID"
                      className={`mt-1 w-full ${inputCls}`}
                    />
                  )}
                  <span className="mt-1 block text-xs text-gray-500">
                    Choose a suggested model or enter a custom model ID.
                    {provider === "deepseek" && " DeepSeek V4.1 Flash uses deepseek-flash."}
                  </span>
                </div>
              </>
            )}

            <div className="block">
              <span className="text-xs text-gray-500">Autopilot (deterministic, no LLM)</span>
              <div className="mt-1 flex items-center gap-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autopilot}
                    onChange={(e) => setAutopilot(e.target.checked)}
                    className="accent-blue-500 w-4 h-4"
                  />
                  <span className="text-sm text-gray-200">Enabled</span>
                </label>
                {autopilot && (
                  <label className="flex items-center gap-1 text-sm text-gray-300">
                    risk
                    <input
                      type="number"
                      min={0.1}
                      max={20}
                      step={0.1}
                      value={autopilotRisk}
                      onChange={(e) => setAutopilotRisk(e.target.value)}
                      className={`w-20 ${inputCls}`}
                    />
                    %/trade
                  </label>
                )}
              </div>
              <span className="text-[11px] text-gray-600 mt-1 block">
                daily-trend entries with entry gates, engine-owned exits — the LLM is not called
              </span>
            </div>

            {!autopilot && (
              <label className="block">
                <span className="text-xs text-gray-500">LLM API key</span>
                <input
                  type="password"
                  autoComplete="off"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    cfg.llmApiKeyMasked ? `${cfg.llmApiKeyMasked} — type to replace` : "not set — type to configure"
                  }
                  className={`mt-1 w-full ${inputCls}`}
                />
                <span className="text-[11px] text-gray-600 mt-1 block">
                  write-only — the stored key is never shown in full
                </span>
              </label>
            )}

            {/* Trade notifications: explicit per-strategy channel. No channel = off. */}
            <div className="block md:col-span-2">
              <span className="text-xs text-gray-500">Trade notifications</span>
              <div className="mt-1 flex flex-wrap items-start gap-3">
                <select
                  value={notifChannel}
                  onChange={(e) => setNotifChannel(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Off</option>
                  <option value="discord">Discord</option>
                  <option value="slack">Slack</option>
                </select>

                {notifChannel === "discord" && (
                  <input
                    type="text"
                    autoComplete="off"
                    value={notifWebhook}
                    onChange={(e) => setNotifWebhook(e.target.value)}
                    placeholder="https://discord.com/api/webhooks/…"
                    className={`flex-1 min-w-64 ${inputCls}`}
                  />
                )}

                {notifChannel === "slack" && (
                  <>
                    <input
                      type="password"
                      autoComplete="off"
                      value={notifToken}
                      onChange={(e) => setNotifToken(e.target.value)}
                      placeholder={
                        notif?.apiKeyMasked ? `${notif.apiKeyMasked} — type to replace` : "Bot token (xoxb-…)"
                      }
                      className={`flex-1 min-w-48 ${inputCls}`}
                    />
                    <input
                      type="text"
                      autoComplete="off"
                      value={notifTarget}
                      onChange={(e) => setNotifTarget(e.target.value)}
                      placeholder="#channel"
                      className={`w-36 ${inputCls}`}
                    />
                  </>
                )}
              </div>
              <span className="text-[11px] text-gray-600 mt-1 block">
                {notifChannel === "discord" && "Posts trade executions to this Discord channel webhook."}
                {notifChannel === "slack" && "Posts trade executions via a Slack bot token (chat:write scope)."}
                {notifChannel === "" && "The strategy sends no trade notifications."}
              </span>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              onClick={save}
              disabled={update.isPending}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {update.isPending ? "Saving…" : "Save changes"}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setError("");
              }}
              className="text-sm text-gray-400 hover:text-gray-200 px-2 py-2"
            >
              Cancel
            </button>
            <span className="text-[11px] text-gray-500">applies to the live strategy — no restart</span>
          </div>
          {error && <p className="text-xs text-red-400 mt-2">{error}</p>}
        </>
      )}
    </div>
  );
}

// ROStat: a read-only label/value pair matching the page's Stat style.
function ROStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className="text-sm font-medium text-gray-200">{value}</div>
    </div>
  );
}
