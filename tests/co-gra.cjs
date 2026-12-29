/* Prawdziwe odtwarzanie na Windowsie: czy system widzi, co gra radio, i czy działają klawisze multimedialne.
   Użycie: electron co-gra.cjs <main.js programu> */
const { app, BrowserWindow } = require('electron'), { execFile } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const file = process.argv.slice(1).filter((a) => /\.js$/.test(a)).pop(), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (...a) => new Promise((r) => execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', ...a], { encoding: 'utf8' }, (e, o, x) => r((o || '').trim() + (x ? ' !' + x.slice(0, 300) : ''))));
const sessions = () => ps('-File', path.join(__dirname, 'co-gra.ps1'));
const key = () => ps('-Command', "(Add-Type -PassThru -Name K -Namespace W -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte a, byte b, uint c, UIntPtr d);')::keybd_event(0xB3,0,1,[UIntPtr]::Zero); [W.K]::keybd_event(0xB3,0,3,[UIntPtr]::Zero)");
const end = (code, t) => { console.log(t); app.exit(code); };
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'cogra-'))); setTimeout(() => end(1, 'Za długo'), 240000);
(async () => {
  require(path.resolve(file)); await app.whenReady(); let w;
  for (let i = 0; i < 100 && !(w && !w.webContents.isLoading()); i++) { await wait(300); w = BrowserWindow.getAllWindows()[0]; }
  const js = (s) => w.webContents.executeJavaScript(s, true), until = async (f, n) => { for (let i = 0; i < n; i++) { if (await f()) return true; await wait(1000); } return false; };
  const on = () => js('!!document.querySelector("#player .st8.on")');
  if (!await until(() => js('document.querySelectorAll("#grid .st").length > 3'), 40)) return end(0, 'Pominięte: brak listy stacji (sieć)');
  let ok = false; for (let i = 0; i < 6 && !ok; i++) { await js(`document.querySelectorAll("#grid .st")[${i}].click()`); ok = await until(on, 12); }
  if (!ok) return end(0, 'Pominięte: żadna stacja nie odpowiada (sieć)');
  const name = await js('document.querySelector("#player .now b").textContent'); await wait(4000);
  let list = ''; const seen = await until(async () => { list = await sessions(); return /\|4\|/.test(list); }, 6);
  console.log('gra:', name, '| Windows widzi:', list || '(nic)');
  await key(); const off = await until(async () => !(await on()), 10); console.log('klawisz zatrzymuje:', off);
  await wait(2000); await key(); const back = await until(on, 20); console.log('klawisz wznawia:', back);
  await wait(3000); const again = await until(async () => { list = await sessions(); return /\|4\|/.test(list); }, 6); console.log('po wznowieniu Windows widzi:', list || '(nic)');
  end(seen && off && back && again ? 0 : 1, seen && off && back && again ? 'Zgłaszanie odtwarzania: OK' : 'BŁĄD zgłaszania odtwarzania');
})().catch((e) => end(1, String(e && e.stack || e)));
