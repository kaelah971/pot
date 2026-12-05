// Vessel Agent Vault sign-in — real third-party site: Hacker News.
// The agent never sees the username or password; the vault injects them.
import { chromium, tokensForUrl } from '@agentvault/playwright';
import fs from 'fs';

const result = { site: 'news.ycombinator.com', startedAt: new Date().toISOString(), log: [] };
const log = (s) => { result.log.push(s); console.log(s); };

let browser;
try {
  browser = await chromium.launch({ tunnel: false });
  const page = await browser.newPage();
  const nav = await page.goto('https://news.ycombinator.com/login', { waitUntil: 'domcontentloaded' });
  result.loginUrl = nav.url;
  log('opened ' + nav.url);
  await page.screenshot({ path: '../web/public/screens/agentvault-hn-login.png', fullPage: true });
  log('pre-fill screenshot captured');

  const { logins } = await tokensForUrl(nav.url);
  const login = logins[0];
  if (!login) throw new Error('no login registered for news.ycombinator.com');
  log('login ' + login.label + ' website ' + login.website + ' tokens ' + Object.keys(login.tokens).join(','));

  await page.fill('input[name=acct]', login.tokens.username);
  await page.fill('input[name=pw]', login.tokens.password);
  log('vault filled both fields (agent holds no values)');
  await page.click('input[type=submit]');
  await page.waitForLoadState('domcontentloaded');

  const nav2 = await page.goto('https://news.ycombinator.com/', { waitUntil: 'domcontentloaded' });
  result.url = nav2.url;
  result.observe = await page.observe();
  log('landed ' + result.url);
  log('observe ' + JSON.stringify(result.observe));

  try {
    await page.waitForSelector('a[href*="logout"]', { timeout: 15000 });
    result.logoutLink = true;
    log('logout control present → signed in');
  } catch (e) {
    result.logoutLink = false;
    log('no logout control: ' + (e.code || e.message));
  }

  const signedIn = result.logoutLink === true;
  result.signedIn = signedIn;
  if (signedIn) {
    result.outcome = await page.recordOutcome({ note: 'Signed in to news.ycombinator.com through Agent Vault; header shows the account control and no sign-in prompt.' });
    log('outcome recorded ' + JSON.stringify(result.outcome));
  }

  const shot = await page.screenshot({ path: '../web/public/screens/agentvault-hn-after-fill.png', fullPage: true });
  result.afterFillScreenshot = { redaction: shot.redaction, reason: shot.reason };
  log('post-fill screenshot redaction=' + shot.redaction + ' reason=' + shot.reason);

  result.login = { label: login.label, website: login.website, tokens: Object.keys(login.tokens) };
  result.confirmed = signedIn;
} catch (e) {
  result.error = { message: e.message, code: e.code };
  log('ERROR ' + JSON.stringify(result.error));
} finally {
  try { if (browser) await browser.close(); } catch {}
}

result.finishedAt = new Date().toISOString();
fs.mkdirSync('../deployments', { recursive: true });
fs.writeFileSync('../deployments/agentVault-hn.json', JSON.stringify(result, null, 2));
console.log('WROTE deployments/agentVault-hn.json');
