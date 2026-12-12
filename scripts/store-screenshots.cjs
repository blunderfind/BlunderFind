// Takes the screenshots for the Microsoft Store listing (1920x1080 PNG), from a program started with
// --remote-debugging-port=9343 on a data folder that holds only the example games.
const fs = require('node:fs');
const OUT = 'D:/ManoaleChess/release/store/';
(async () => {
  const lista = await (await fetch('http://127.0.0.1:9343/json')).json();
  const ws = new WebSocket(lista.find((p) => p.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pend = new Map();
  ws.onmessage = (m) => { const j = JSON.parse(m.data); if (pend.has(j.id)) { pend.get(j.id)(j); pend.delete(j.id); } };
  const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => (await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.result?.value;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const click = async (sel, ms = 800) => { await ev(`document.querySelector('${sel}')?.click()`); await wait(ms); };
  const foto = async (nome) => { const s = await cmd('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(OUT + nome + '.png', Buffer.from(s.result.data, 'base64')); console.log('foto', nome); };
  fs.mkdirSync(OUT, { recursive: true });
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1536, height: 864, deviceScaleFactor: 1.25, mobile: false });
  await wait(4000);
  await click('[data-view=ajustes]');
  await click('#ajExemplos', 2500);
  await click('[data-view=partidas]');
  const n = await ev(`document.querySelectorAll('#listaPartidas .item').length`);
  for (let k = 0; k < n; k++) {
    await ev(`document.querySelectorAll('#listaPartidas .item')[${k}].click()`);
    await wait(600);
    if ((await ev(`document.querySelectorAll('#criticosPartida .evento').length`)) >= 3) break;
  }
  await click('#abaCriticos');
  await ev(`document.querySelector('#criticosPartida .evento')?.click()`);
  await wait(700);
  await foto('1-critical-moments');
  await click('#abaLances');
  await click('#perguntasLance .pergunta');
  await foto('2-questions');
  await click('#abaResumo');
  await foto('3-summary');
  await click('#btnCego');
  await click('#abaLances');
  await foto('4-annotate-first');
  await click('#btnCego');
  await click('[data-view=jogar]');
  await foto('5-play');
  ws.close();
})();
