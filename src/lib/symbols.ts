import type { AssetClass } from "./brokers";

export type SymbolFormat = "pair" | "compact";
// How a broker names markets: Binance pairs (BASE/QUOTE), Hyperliquid native coins
// (BTC, HYPE), equity tickers (AAPL, BRK-B, 1211.HK). Symbols do not carry across
// regimes, so forms reset their list when the regime changes.
export type SymbolRegime = "pair" | "coin" | "equity";

// Binance's quote assets, longest first so compact input splits correctly. Mirrors
// domain.BinanceQuoteAssets in smart-trader-service (internal/domain/symbolguard.go)
// — change both together.
export const BINANCE_QUOTES = ["FDUSD", "USDT", "USDC", "TUSD", "USD1", "BTC", "ETH", "BNB", "EUR", "TRY", "BRL", "GBP", "AUD", "JPY"];
// Quotes other venues spell pairs in ("BTC-USD", "ETH-DAI"); detection only.
const OTHER_PAIR_QUOTES = ["USD", "BUSD", "DAI", "USDP", "USDE"];
// Dollar stablecoins a COMPACT spelling can end in unambiguously ("BTCUSDT").
// BTC/ETH/EUR suffixes are excluded on purpose: GBTC is a real US ticker.
const STABLE_QUOTE_SUFFIXES = ["USDT", "USDC", "FDUSD", "TUSD", "USD1", "BUSD", "USDP", "USDE"];

export function symbolRegime(assetClass: AssetClass, exchangeId: string): SymbolRegime {
  if (assetClass !== "crypto") return "equity";
  return exchangeId === "hyperliquid" ? "coin" : "pair";
}

// looksLikeCryptoPair mirrors domain.LooksLikeCryptoPair on the backend: any "/" or
// ":" spelling, a hyphen followed by a known crypto quote (BTC-USDT yes, BRK-B no —
// share classes are single letters), or a compact spelling ending in a dollar
// stablecoin (BTCUSDT). Used to reject pairs typed for an equity broker and for
// Hyperliquid (native coin names only).
export function looksLikeCryptoPair(symbol: string): boolean {
  const s = symbol.toUpperCase().replace(/\s/g, "");
  if (!s) return false;
  if (/[/:]/.test(s)) return true;
  const dash = s.lastIndexOf("-");
  if (dash > 0) {
    const suffix = s.slice(dash + 1);
    return BINANCE_QUOTES.includes(suffix) || OTHER_PAIR_QUOTES.includes(suffix);
  }
  if (/[.\-_]/.test(s)) return false; // venue suffixes, share classes, delivery futures
  return STABLE_QUOTE_SUFFIXES.some((q) => s.length >= q.length + 2 && s.endsWith(q));
}

// All Binance pair fields display BASE/QUOTE. Compact formatting is only for
// API payloads/internal keys. Equity tickers and Hyperliquid coin names keep
// their broker-native punctuation. Mirrors domain.MarketSymbol on the backend —
// change both together.
export function formatSymbol(
  value: string,
  assetClass: AssetClass,
  exchangeId: string,
  format: SymbolFormat = "pair",
): string {
  const trimmed = value.trim().toUpperCase();
  // Only a pair spelling can lose its internal whitespace ("ETH / USDT"). An
  // equity ticker's space is part of it — IBKR spells the Berkshire share class
  // "BRK B", and "BRKB" is not a security.
  if (symbolRegime(assetClass, exchangeId) !== "pair") return trimmed;
  const symbol = trimmed.replace(/\s/g, "");
  const pair = symbol.match(/^([^/:-]+)[/-]([^/:-]+)$/);
  if (pair) return format === "compact" ? pair[1] + pair[2] : `${pair[1]}/${pair[2]}`;
  // Leave unfamiliar symbols intact instead of guessing their quote currency.
  if (/^[A-Z0-9]+$/.test(symbol)) {
    const quote = BINANCE_QUOTES.find((q) => symbol.length > q.length && symbol.endsWith(q));
    if (quote && format === "pair") return `${symbol.slice(0, -quote.length)}/${quote}`;
  }
  return symbol;
}

export function formatSymbols(
  values: string[],
  assetClass: AssetClass,
  exchangeId: string,
  format: SymbolFormat = "pair",
): string[] {
  return [...new Set(values.map((value) => formatSymbol(value, assetClass, exchangeId, format)).filter(Boolean))];
}
