import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { TradingRulesSection } from '../../src/components/strategy/TradingRulesSection';
import { SymbolTagInput } from '../../src/components/strategy/SymbolTagInput';
import { ReplicateModal } from '../../src/components/strategy/ReplicateModal';
import { CreateStrategy } from '../../src/routes/strategy/create';
import { useAuthStore } from '../../src/stores/auth';
import '../../src/index.css';
useAuthStore.getState().setAuth('symbol-test@example.test', 'isolated-test-session');
const params = new URLSearchParams(location.search);
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
function Picker() {
 const [symbols, setSymbols] = useState<string[]>([]);
 const broker = params.get('broker') || 'binance';
 return <><SymbolTagInput symbols={symbols} onChange={setSymbols} exchangeId={broker} assetClass={broker === 'ibkr' ? 'equity' : 'crypto'} marketType="swap" popularSymbols={[]} /><output data-testid="symbols">{JSON.stringify(symbols)}</output></>;
}
const view = params.get('view');
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={client}><BrowserRouter>
{view === 'picker' ? <Picker/> : view === 'create' ? <CreateStrategy/> : view === 'replicate' ? <ReplicateModal strategyId="symbol-e2e" strategyName="Symbol E2E" onClose={() => {}}/> : <TradingRulesSection id="symbol-e2e"/>}
</BrowserRouter></QueryClientProvider>);
