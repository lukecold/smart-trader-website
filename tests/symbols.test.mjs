import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

// Exercise the production TypeScript module without adding a test framework.
const source = await readFile(new URL("../src/lib/symbols.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2021 },
});
const { formatSymbol, formatSymbols, looksLikeCryptoPair, BINANCE_QUOTES } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);

for (const base of ["UNI", "HYPE", "NEAR"]) {
  test(`${base}: search, typed aliases, and saved risk groups identify the same market`, () => {
    const aliases = [`${base}-USDT`, `${base}/USDT`, `${base}USDT`, ` ${base.toLowerCase()} / usdt `];
    for (const input of aliases) {
      assert.equal(formatSymbol(input, "crypto", "binance"), `${base}/USDT`);
      assert.equal(formatSymbol(input, "crypto", "binance", "compact"), `${base}USDT`);
    }
    const saved = JSON.parse(JSON.stringify({
      symbols: formatSymbols(aliases, "crypto", "binance"),
      group: formatSymbols(aliases, "crypto", "binance", "compact"),
    }));
    assert.deepEqual(saved.symbols, [`${base}/USDT`]);
    assert.deepEqual(saved.group, [`${base}USDT`]);
    assert.deepEqual(formatSymbols(saved.symbols, "crypto", "binance", "compact"), saved.group);
    assert.deepEqual(formatSymbols(saved.group, "crypto", "binance"), saved.symbols);
  });
}

test("different quote currencies stay distinct; formatting is idempotent", () => {
  const pairs = BINANCE_QUOTES.map((quote) => `UNI/${quote}`);
  const raw = BINANCE_QUOTES.map((quote) => `UNI${quote}`);
  assert.deepEqual(formatSymbols(raw, "crypto", "binance"), pairs);
  assert.deepEqual(formatSymbols(pairs, "crypto", "binance"), pairs);
  assert.deepEqual(formatSymbols(pairs, "crypto", "binance", "compact"), raw);
  assert.deepEqual(formatSymbols(raw, "crypto", "binance", "compact"), raw);
});

test("legacy duplicates collapse in order without removing unrelated markets", () => {
  assert.deepEqual(formatSymbols(["UNI-USDT", "NEARUSDT", "UNI/USDT", "", " ", "HYPEUSDT", "UNIUSDC"], "crypto", "binance"),
    ["UNI/USDT", "NEAR/USDT", "HYPE/USDT", "UNI/USDC"]);
});

test("equity and Hyperliquid native symbols retain meaningful punctuation", () => {
  for (const format of ["pair", "compact"]) {
    for (const broker of ["ibkr", "alpaca"]) {
      // "BRK B" is IBKR's share-class spelling; collapsing the space yields "BRKB",
      // which is not a security (the backend's domain.MarketSymbol preserves it too).
      const symbols = ["BRK-B", "BRK.B", "BRK B", "1211.HK", "8058.TSEJ", "AAPL"];
      assert.deepEqual(formatSymbols(symbols, "equity", broker, format), symbols);
      assert.equal(formatSymbol("  brk b  ", "equity", broker, format), "BRK B");
    }
    const coins = ["BTC", "HYPE", "UBTC"];
    assert.deepEqual(formatSymbols(coins, "crypto", "hyperliquid", format), coins);
    assert.equal(formatSymbol("UNKNOWN", "crypto", "binance", format), "UNKNOWN");
    assert.equal(formatSymbol("BTCUSDT_260925", "crypto", "binance", format), "BTCUSDT_260925");
  }
});

test("crypto-pair detection mirrors the backend guard (domain.LooksLikeCryptoPair)", () => {
  const pairs = ["BTC/USDT", "btc-usdt", "UNI:USDT", "BTC-USD", "ETH-DAI", "BTCUSDT", "1000PEPEUSDC", " sol usdt "];
  const notPairs = ["BRK-B", "BRK.B", "1211.HK", "AAPL", "GBTC", "USDT", "BTCUSDT_260925", "HYPE", "kPEPE", ""];
  for (const s of pairs) assert.equal(looksLikeCryptoPair(s), true, s);
  for (const s of notPairs) assert.equal(looksLikeCryptoPair(s), false, s);
});

// Replicating or editing a saved strategy re-formats its whole symbol list, so a
// formatter that rewrites a ticker silently changes what the replica trades.
test("saved broker-native tickers survive a replicate/edit round trip unchanged", () => {
  for (const [saved, cls, broker] of [
    [["BRK B", "BRK.B", "1211.HK"], "equity", "ibkr"],
    [["BRK B", "AAPL"], "equity", "alpaca"],
    [["BTC", "HYPE"], "crypto", "hyperliquid"],
    [["BTC/USDT", "ETH/USDT"], "crypto", "binance"],
  ]) {
    const submitted = formatSymbols(saved, cls, broker);
    assert.deepEqual(submitted, saved, `${broker}: ${JSON.stringify(saved)} -> ${JSON.stringify(submitted)}`);
    // Idempotent: a second pass (edit, then save) must not drift either.
    assert.deepEqual(formatSymbols(submitted, cls, broker), saved);
  }
});
