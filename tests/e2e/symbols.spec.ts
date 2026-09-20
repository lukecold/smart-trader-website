import { test, expect, type Page } from '@playwright/test';

const fixture = '/tests/e2e/index.html';
async function edit(page: Page) {
 await page.goto(fixture);
 await page.getByRole('button', {name:'✎ Edit'}).click();
}
async function pick(page: Page, field: string, base: string, keyboard = false) {
 const input = page.getByRole('textbox',{name:field,exact:true});
 // Mouse picks click the exact USDT row; keyboard picks query the full compact key so
 // the first (and only) row is the wanted market — result order is not guaranteed.
 await input.fill(keyboard ? `${base}USDT` : base);
 const suggestion = page.getByRole('button',{name:new RegExp(`^${base}/USDT`)});
 await expect(suggestion).toBeVisible();
 if (keyboard) { await input.press('ArrowDown'); await input.press('Enter'); }
 else { await suggestion.click(); }
 await expect(input).toHaveValue('');
}
async function typeSymbol(page: Page, field: string, value: string) {
 const input = page.getByRole('textbox',{name:field,exact:true});
 await input.fill(value); await input.press('Enter');
}

test.beforeEach(async ({request,page}) => {
 await request.get('/__test/reset');
 page.on('pageerror', error => { throw error; });
});

test('selection → real API → SQLite → reload → production risk caps and stop exits', async ({page,request}) => {
 await edit(page);
 await pick(page,'Tradable symbol','UNI');
 await pick(page,'Tradable symbol','HYPE',true);
 await typeSymbol(page,'Tradable symbol',' nearusdt ');
 await pick(page,'Volatility group symbol','UNI');
 await pick(page,'Volatility group symbol','HYPE',true);
 await typeSymbol(page,'Volatility group symbol','near/usdt');
 const sent = page.waitForRequest(r=>r.url().includes('/strategies/update-config') && r.method()==='POST');
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 const payload = (await sent).postDataJSON();
 expect(payload.symbols).toEqual(['SOL/USDT','UNI/USDT','HYPE/USDT','NEAR/USDT']);
 expect(payload.symbol_groups[0]).toEqual({name:'High Volatility',symbols:['SOLUSDT','UNIUSDT','HYPEUSDT','NEARUSDT'],per_symbol_cap:0.25,combined_cap:0.5});
 await expect(page.getByRole('button',{name:'✎ Edit'})).toBeVisible();
 // Both read-only sections use the same display form, even though the risk
 // payload uses compact keys. Check every selected symbol after server reload.
 for (const base of ['SOL','UNI','HYPE','NEAR']) {
  await expect(page.getByText(`${base}/USDT`,{exact:true})).toHaveCount(2);
  await expect(page.getByText(`${base}USDT`,{exact:true})).toHaveCount(0);
 }
 // The public config route is the persistence oracle (same shape as the payload).
 const stored = (await (await request.get('/api/v1/strategies/config?id=symbol-e2e')).json()).data;
 expect(stored.symbols).toEqual(payload.symbols);
 expect(stored.symbol_groups).toEqual(payload.symbol_groups);
 await page.reload();
 await page.getByRole('button',{name:'✎ Edit'}).click();
 await expect(page.getByRole('button',{name:'Remove UNI/USDT',exact:true})).toHaveCount(2);
 await expect(page.getByRole('button',{name:'Remove UNIUSDT',exact:true})).toHaveCount(0);
 const response = await request.post('/__test/exercise');
 expect(response.ok()).toBeTruthy();
 const probe = (await response.json()).data;
 expect(probe.symbols).toEqual(['SOLUSDT','UNIUSDT','HYPEUSDT','NEARUSDT']);
 expect(probe.opened.trades).toHaveLength(2);
 expect(probe.opened.trades.map((x:any)=>[x.symbol,x.quantity])).toEqual([['UNIUSDT',25],['HYPEUSDT',25]]);
 expect(probe.closed.trades).toHaveLength(2);
 expect(Object.keys(probe.closed.portfolio.positions)).toHaveLength(0);
});

test('duplicates and preset toggles recognize aliases; removal saves the intended list', async ({page,request}) => {
 await request.get('/__test/reset?legacy=1'); await edit(page);
 await expect(page.getByRole('button',{name:'Remove UNI/USDT',exact:true})).toHaveCount(1);
 await typeSymbol(page,'Tradable symbol','uniusdt');
 await expect(page.getByText('UNI/USDT is already in the list')).toBeVisible();
 await typeSymbol(page,'Volatility group symbol','SOL-USDT');
 await expect(page.getByText('SOL/USDT is already in the list')).toBeVisible();
 await page.getByRole('button',{name:'SOL/USDT',exact:true}).click();
 await expect(page.getByRole('button',{name:'Remove SOL/USDT',exact:true})).toHaveCount(1);
 await page.getByRole('button',{name:'SOL/USDT',exact:true}).click();
 await page.getByRole('button',{name:'Remove UNI/USDT',exact:true}).click();
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 await expect(page.getByRole('button',{name:'✎ Edit'})).toBeVisible();
 expect((await (await request.get('/api/v1/strategies/config?id=symbol-e2e')).json()).data.symbols).toEqual(['SOL/USDT']);
});

test('slash search queries return results; different quotes do not collapse', async ({page}) => {
 await edit(page);
 const input=page.getByRole('textbox',{name:'Tradable symbol',exact:true});
 const searched=page.waitForRequest(r=>r.url().includes('/instruments/search') && new URL(r.url()).searchParams.get('q')==='UNIUSDT');
 await input.fill('UNI/USDT'); await searched;
 await page.getByRole('button',{name:/^UNI\/USDT/}).click();
 await typeSymbol(page,'Tradable symbol','UNIUSDC');
 await expect(page.getByRole('button',{name:'Remove UNI/USDT',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Remove UNI/USDC',exact:true})).toBeVisible();
});

test('cancel and unchanged save do not mutate configuration', async ({page}) => {
 let writes=0; page.on('request',r=>{if(r.url().includes('/update-config'))writes++;});
 await edit(page); await typeSymbol(page,'Tradable symbol','UNI-USDT');
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await page.getByRole('button',{name:'✎ Edit'}).click();
 await expect(page.getByRole('button',{name:'Remove UNI/USDT',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 await expect(page.getByRole('button',{name:'✎ Edit'})).toBeVisible();
 expect(writes).toBe(0);
});

test('group collision is caught before sending a save', async ({page}) => {
 await edit(page); await page.getByRole('button',{name:'+ Add group',exact:true}).click();
 await page.getByPlaceholder('Group name (e.g. High volatility)').last().fill('Other');
 const input=page.getByRole('textbox',{name:'Volatility group symbol',exact:true}).last();
 await input.fill('sol/usdt'); await input.press('Enter');
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 await expect(page.getByText(/SOL\/USDT.*(both|more than|already|groups)/)).toBeVisible();
});

test('search failure preserves manual entry, blur does not add an unfinished query', async ({page}) => {
 await page.route('**/instruments/search?**',route=>route.fulfill({json:{code:503,msg:'fixture unavailable'}}));
 await page.goto(fixture+'?view=picker');
 const input=page.getByRole('textbox',{name:'Tradable symbol',exact:true});
 await input.fill('UNI'); await expect(page.getByText(/Ticker search unavailable/)).toBeVisible();
 await input.press('Tab'); await expect(page.getByTestId('symbols')).toHaveText('[]');
 await input.fill('uni-usdt'); await input.press('Enter');
 await expect(page.getByTestId('symbols')).toHaveText('["UNI/USDT"]');
});

for (const [broker,symbol] of [['ibkr','BRK-B'],['ibkr','BRK B'],['ibkr','1211.HK'],['hyperliquid','HYPE']]) {
 test(`${broker}: native symbol ${symbol} survives manual entry`,async ({page})=>{
  await page.route('**/instruments/search?**',route=>route.fulfill({json:{code:0,data:{matches:[]}}}));
  await page.goto(fixture+`?view=picker&broker=${broker}`);
  await typeSymbol(page,'Tradable symbol',symbol);
  await expect(page.getByTestId('symbols')).toHaveText(JSON.stringify([symbol]));
 });
}

test('typing a new symbol cannot select the previous query’s highlighted result', async ({page}) => {
 await page.goto(fixture+'?view=picker');
 const input=page.getByRole('textbox',{name:'Tradable symbol',exact:true});
 await input.fill('UNI'); await expect(page.getByRole('button',{name:/^UNI\/USDT/})).toBeVisible();
 await input.press('ArrowDown');
 await input.fill('HYPEUSDT'); await input.press('Enter');
 await expect(page.getByTestId('symbols')).toHaveText('["HYPE/USDT"]');
});

test('hyperliquid rejects pair spellings — native coin names only',async ({page})=>{
 await page.route('**/instruments/search?**',route=>route.fulfill({json:{code:0,data:{matches:[]}}}));
 await page.goto(fixture+'?view=picker&broker=hyperliquid');
 await typeSymbol(page,'Tradable symbol','BTC/USDT');
 await expect(page.getByText(/native coin names/)).toBeVisible();
 await expect(page.getByTestId('symbols')).toHaveText('[]');
});

test('equity guard still rejects a crypto pair',async ({page})=>{
 await page.goto(fixture+'?view=picker&broker=ibkr');
 await typeSymbol(page,'Tradable symbol','UNI-USDT');
 await expect(page.getByText(/looks like a crypto pair/)).toBeVisible();
 await expect(page.getByTestId('symbols')).toHaveText('[]');
});

async function auxiliaryAPIs(page: Page) {
 await page.route('**/strategies/prompts/**',route=>route.fulfill({json:{code:0,data:[]}}));
 await page.route('**/strategies/models?**',route=>route.fulfill({json:{code:0,data:{provider:'deepseek',models:['deepseek-flash'],server_key_configured:true}}}));
}

test('replication submits normalized, deduplicated legacy symbols even without editing tickers',async ({page,request})=>{
 await request.get('/__test/reset?legacy=1'); await auxiliaryAPIs(page);
 let submitted:any;
 await page.route('**/strategies/replicate',async route=>{submitted=route.request().postDataJSON();await route.fulfill({json:{code:0,data:{strategy_id:'isolated-replica'}}});});
 await page.goto(fixture+'?view=replicate');
 await expect(page.getByRole('button',{name:'Remove UNI/USDT',exact:true})).toHaveCount(1);
 await page.getByRole('button',{name:'Create replica',exact:true}).click();
 await expect.poll(()=>submitted?.symbols).toEqual(['SOL/USDT','UNI/USDT']);
});

// A picker test cannot see this: the corruption happens when a SAVED list is
// re-formatted on submit, with no editing at all.
test('replicating an equity strategy submits its broker-native tickers unchanged',async ({page,request})=>{
 await request.get('/__test/reset?equity=1'); await auxiliaryAPIs(page);
 let submitted:any;
 await page.route('**/strategies/replicate',async route=>{submitted=route.request().postDataJSON();await route.fulfill({json:{code:0,data:{strategy_id:'isolated-equity-replica'}}});});
 await page.goto(fixture+'?view=replicate');
 await expect(page.getByRole('button',{name:'Remove BRK B',exact:true})).toHaveCount(1);
 await page.getByRole('button',{name:'Create replica',exact:true}).click();
 // Unchanged tickers must not be sent at all; if they are, they must be verbatim.
 await expect.poll(()=>submitted).toBeTruthy();
 if (submitted.symbols !== undefined) expect(submitted.symbols).toEqual(['BRK B','1211.HK']);
});

test('editing an equity strategy keeps the space in a share-class ticker',async ({page,request})=>{
 await request.get('/__test/reset?equity=1');
 await page.goto(fixture);
 await page.getByRole('button', {name:'✎ Edit'}).click();
 await expect(page.getByRole('button',{name:'Remove BRK B',exact:true})).toHaveCount(1);
 await typeSymbol(page,'Tradable symbol','AAPL');
 const sent = page.waitForRequest(r=>r.url().includes('/strategies/update-config') && r.method()==='POST');
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 expect((await sent).postDataJSON().symbols).toEqual(['BRK B','1211.HK','AAPL']);
});

test('creation submits the same symbol format as the settings editor',async ({page})=>{
 await auxiliaryAPIs(page); let submitted:any;
 await page.route('**/strategies/create',async route=>{submitted=route.request().postDataJSON();await route.fulfill({json:{code:0,data:{strategy_id:'isolated-create'}}});});
 await page.goto(fixture+'?view=create');
 await page.locator('input[required]').first().fill('Symbol format test');
 await typeSymbol(page,'Tradable symbol','uniusdt');
 await typeSymbol(page,'Tradable symbol','UNI-USDT');
 await page.getByRole('button',{name:'Launch →',exact:true}).click();
 await expect.poll(()=>submitted?.trading_config?.symbols).toEqual(['BTC/USDT','UNI/USDT']);
});
