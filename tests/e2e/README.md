# Symbol end-to-end regression checks

From `smart-trader-website`, with the sibling `smart-trader-service` checkout containing `internal/api/handler/symbol_ui_e2e_test.go`:

```sh
npm ci
npx playwright install chromium
npm run test:e2e
```

`SYMBOL_SERVICE_ROOT` can select an isolated backend checkout. `PLAYWRIGHT_CHROMIUM_EXECUTABLE` can select an already installed test Chromium. Ports 4173 and 18080 must be free. Playwright starts and stops both local servers.

The browser renders the production React components with their real API client and query hooks. The opt-in Go fixture uses the production config/search handlers, configuration manager and an isolated SQLite database. The strategy is stopped. Authentication and the exchange's instrument reference data are fixtures; no credentials or live strategy are used.

The primary test clicks suggestions, uses keyboard selection and manual input, saves, checks the actual request and persisted configuration, reloads, then feeds that exact saved configuration into `strategy.Runner.Execute` with the production paper gateway and synthetic prices. It verifies per-symbol/combined risk caps and stop-loss closes. Creation/replication tests capture their outbound requests rather than start strategies. Equity/Hyperliquid tests verify picker behavior, not broker execution.

Other checks cover mixed legacy aliases, duplicates, preset toggling, removal, different quote currencies, cancellation, unchanged saves, cross-group collision detection, search outages, unfinished queries and stale keyboard highlights.

Both tradable and volatility-group fields display `BASE/QUOTE`, including suggestions, saved tags, duplicate notices and group-conflict errors. The risk-group API payload still uses compact keys; the browser suite checks this boundary and verifies the same slash display after reloading persisted compact values.

Run the frontend unit/build checks with `npm test` and `npm run build`. Backend regression coverage also includes `TestRiskGroupsMatchEverySymbolAlias`, `TestExecuteTradesAndStopsOneMarketAcrossAliases`, `TestStopAliasesShareRatchetAndClearOnClose`, `TestStopsFollowNativePositionKeys`, and `TestSetViewRestoresAliasedStopKeys`.
