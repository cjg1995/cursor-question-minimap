// Standalone browser regression using installed Edge/Chrome; no personal browser profile.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function resolveBrowserExecutable() {
  if (process.env.CQMN_BROWSER) return process.env.CQMN_BROWSER;
  const candidates = process.platform === 'win32'
    ? [
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
    ]
    : process.platform === 'darwin'
      ? [
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        '/Applications/Chromium.app/Contents/MacOS/Chromium',
      ]
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  const found = candidates.find(p => fs.existsSync(p));
  if (!found) throw new Error('No supported Chromium/Edge/Chrome executable found; set CQMN_BROWSER.');
  return found;
}

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cqmn-browser-'));
  const edge = resolveBrowserExecutable();
  const browser = spawn(edge, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--window-size=1280,900', '--user-data-dir=' + profile, 'about:blank'],
    { windowsHide: true, stdio: 'ignore' });
  const closed = new Promise(resolve => browser.once('close', resolve));
  let socket;
  let launchError;
  browser.on('error', error => { launchError = error; });
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !fs.existsSync(portFile) && !launchError; i++) await delay(100);
    if (launchError) throw launchError;
    const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
    const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let sequence = 0;
    const pending = new Map();
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      const resolve = pending.get(message.id);
      if (resolve) { pending.delete(message.id); resolve(message); }
    };
    const call = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++sequence;
      const timeout = setTimeout(() => { pending.delete(id); reject(new Error(method + ' timed out')); }, 10000);
      pending.set(id, result => { clearTimeout(timeout); result.error ? reject(new Error(JSON.stringify(result.error))) : resolve(result.result); });
      socket.send(JSON.stringify({ id, method, params }));
    });
    await call('Page.navigate', { url: pathToFileURL(path.join(__dirname, '..', 'backtest-browser.html')).href });
    let result;
    for (let i = 0; i < 180; i++) {
      await delay(250);
      const response = await call('Runtime.evaluate', { expression: 'JSON.stringify({title:document.title,log:document.getElementById("result")?.textContent || document.body.innerText})', returnByValue: true });
      result = JSON.parse(response.result.value);
      if (/^(PASS|FAIL)/.test(result.title)) break;
    }
    console.log(result.log);
    if (!result.title.startsWith('PASS')) throw new Error('Browser regression: ' + result.title);
    console.log('PASS browser regression (' + path.basename(edge) + ')');
    await call('Browser.close').catch(() => {});
  } finally {
    socket?.close();
    browser.kill();
    await closed;
    const dir = path.resolve(profile);
    if (path.dirname(dir) !== path.resolve(os.tmpdir()) || !path.basename(dir).startsWith('cqmn-browser-')) {
      throw new Error('Unexpected browser fixture directory: ' + dir);
    }
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
        break;
      } catch (cleanupError) {
        if (attempt === 5) break;
        await delay(250);
      }
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
