// Headless browser smoke test (no extra dependencies: drives Edge/Chrome over the DevTools protocol).
// Usage: node tests/e2e/smoke.mjs <output-dir> [baseUrl=http://localhost:4300] [adminEmail] [adminPassword]
// Needs a running UI + API (see README of the task) and Node 22+ (global WebSocket/fetch).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dir = '.', base = 'http://localhost:4300', adminEmail = 'admin@smoke.local', adminPassword = 'smoke-pass-123'] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const candidates = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
];
const browser = candidates.find(existsSync);
if (!browser) throw new Error('No Edge or Chrome install found');
const proc = spawn(browser, ['--headless=new', '--remote-debugging-port=9444', `--user-data-dir=${join(dir, 'profile')}`, '--window-size=1280,900', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, label, ms = 20000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) {
    try { const v = await fn(); if (v) return v; } catch { /* retry */ }
  }
  throw new Error('Timed out: ' + label);
}
const page = await until(async () => (await (await fetch('http://localhost:9444/json')).json()).find((t) => t.type === 'page'), 'browser');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
const problems = [];
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) return pending.get(m.id)?.(m);
  if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
};
const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
await send('Runtime.enable'); await send('Page.enable');
const run = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.result.value;
const go = (path) => send('Page.navigate', { url: base + path });
const text = (t) => until(() => run(`document.body.innerText.includes(${JSON.stringify(t)})`), 'text: ' + t);
const click = (selector, label) => until(() => run(`(() => { const els=[...document.querySelectorAll(${JSON.stringify(selector)})].filter(e=>!e.disabled && (${JSON.stringify(label ?? '')}==='' || e.textContent.trim().includes(${JSON.stringify(label ?? '')}))); if(!els.length) return false; els[0].click(); return true; })()`), `click ${selector} ${label ?? ''}`);
const fill = (selector, value) => until(() => run(`(() => { const e=document.querySelector(${JSON.stringify(selector)}); if(!e) return false; e.focus(); e.value=${JSON.stringify(value)}; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`), 'fill ' + selector);
const shot = async (name) => writeFileSync(join(dir, name), Buffer.from((await send('Page.captureScreenshot')).result.data, 'base64'));
const path = () => run('location.pathname + location.search');
const step = (s) => console.log('ok -', s);

async function combo(index, query, expected) {
  await fill(`ui-combobox:nth-of-type(${index}) input, .search-grid > ui-combobox:nth-child(${index === 1 ? 1 : 3}) input`, query);
  await until(() => run(`[...document.querySelectorAll('[role=option]')].some(o => o.textContent.includes(${JSON.stringify(expected)}))`), 'option ' + expected);
  await click('[role=option]', expected);
}

try {
  const email = `smoke${Date.now()}@test.local`;
  await go('/register');
  await fill('input[name=fullName]', 'Smoke Customer'); await fill('input[name=email]', email); await fill('input[name=password]', 'password123');
  await click('button', 'Register'); await until(async () => (await path()) === '/login', 'redirect to login'); step('register');
  await fill('input[name=email]', email); await fill('input[name=password]', 'password123');
  await click('button', 'Log in'); await text('Search trains'); await shot('01-search-empty.png'); step('login');

  const date = new Date(Date.now() + 5 * 864e5).toLocaleDateString('en-CA');
  await combo(1, 'Chennai', 'Chennai'); await combo(2, 'Madurai', 'Madurai');
  await fill('input[name=date]', date);
  await click('button.btn-primary', 'Search'); await until(async () => (await path()).includes('from='), 'url state');
  await until(() => run(`document.querySelectorAll('a.chip-link').length > 0`), 'results'); await shot('02-results.png'); step('search (url carries state)');

  await go(await path()); await until(() => run(`document.querySelectorAll('a.chip-link').length > 0`), 'results after refresh'); step('search survives refresh');
  await click('a.chip-link', ''); await text('Passengers');
  await fill('fieldset input:not([type])', 'Passenger One'); await fill('fieldset input[type=number]', '30');
  await until(() => run(`document.body.innerText.includes('Total')`), 'fare quote'); await shot('03-passengers.png'); step('fare quote shown');
  await click('button.btn-primary', 'Hold seats'); await until(async () => (await path()).includes('bookingId='), 'booking id in url');
  await text('Payment method'); await shot('04-payment.png'); step('hold seats');
  await go(await path()); await text('Payment method'); step('payment survives refresh');
  await click('button.btn-primary', 'Pay'); await text('Booking confirmed'); step('pay');
  await click('a.btn', 'Open ticket'); await text('PNR number'); await shot('05-ticket.png'); step('ticket');
  await click('button', 'Cancel booking'); await text('Cancel this booking?'); await click('.modal button.btn-danger', 'Cancel booking'); await text('CANCELLED'.charAt(0) + 'ancelled'); step('cancel with confirm dialog');
  await go('/bookings?tab=cancelled'); await text('Cancelled'); await shot('06-bookings.png'); step('bookings tab deep link');
  await click('button[aria-label^="Switch to"]', ''); const theme = await run(`document.documentElement.dataset.theme`); await shot('07-theme-toggled.png'); step('theme toggle -> ' + theme);
  await click('button[aria-label^="Notifications"]', ''); await text('Notifications'); step('notification bell');
  await go('/profile'); await text('Saved passengers'); step('profile');
  await run(`fetch('/api/auth/logout',{method:'POST',headers:{'X-XSRF-TOKEN':decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/)||[])[1]||'')}})`);

  await go('/login'); await fill('input[name=email]', adminEmail); await fill('input[name=password]', adminPassword);
  await click('button', 'Log in'); await text('OPERATIONS'); await shot('08-admin.png'); step('admin login (side nav)');
  for (const [p, t] of [['/manage/dashboard', 'Bookings per day'], ['/manage/stations', 'Add a station'], ['/manage/trains', 'New train'], ['/manage/fares', 'Fare rules'],
    ['/manage/runs', 'Train runs'], ['/manage/outbox', 'Failed events'], ['/manage/refunds', 'Refunds'], ['/manage/reports', 'Reports'], ['/manage/bookings', 'All bookings'],
    ['/manage/users', 'Users'], ['/manage/roles', 'Roles'], ['/manage/api-rules', 'API rules'], ['/manage/audit', 'Audit log']]) {
    await go(p); await text(t); await sleep(400); step('page ' + p);
  }
  await go('/manage/dashboard'); await text('Bookings per day'); await sleep(600); await shot('09-dashboard.png');
  await go('/manage/roles'); await click('button', 'Permissions'); await text('Search permissions'); await shot('10-roles.png'); step('permission matrix');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: true });
  await go('/manage/stations'); await text('Add a station'); await sleep(500); await shot('11-mobile-stations.png'); step('mobile layout');
} catch (e) {
  console.log('FAILED:', e.message);
  await shot('failure.png').catch(() => undefined);
  process.exitCode = 1;
}
const real = problems.filter((p) => !/Failed to load resource/.test(String(p)));
console.log(real.length ? 'Browser problems:\n' + real.join('\n') : 'No uncaught exceptions or console errors');
if (real.length) process.exitCode = 1;
proc.kill();
process.exit();
