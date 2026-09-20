import { defineConfig } from '@playwright/test';
import path from 'node:path';
export default defineConfig({
 testDir:'./tests/e2e', fullyParallel:false, workers:1, timeout:30000,
 use:{baseURL:'http://127.0.0.1:4173',headless:true,trace:'retain-on-failure',launchOptions:{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}},
 webServer:[
  {command:'go test ./internal/api/handler -run ^TestSymbolUIBrowserServer$ -v -count=1 -timeout 20m',cwd:process.env.SYMBOL_SERVICE_ROOT || path.resolve('../smart-trader-service'),env:{SYMBOL_UI_E2E:'1'},url:'http://127.0.0.1:18080/__test/reset',timeout:120000},
  {command:'npm run dev -- --config tests/e2e/vite.config.ts --host 127.0.0.1',url:'http://127.0.0.1:4173/tests/e2e/index.html',timeout:30000},
 ],
});
