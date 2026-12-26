// Makes the pictures shown on devices without 3D: 24 angles of each bag in one sheet. Run after `npm run build`, then build again.
// node tools/fallback.cjs [bag ids]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'); const root = path.join(__dirname, '..');
const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' };
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, new URL(q.url, 'http://x').pathname.replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': type[path.extname(f)] ?? 'application/octet-stream' }); r.end(d); }); }); await new Promise(r => srv.listen(0, r));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  fs.mkdirSync(path.join(root, 'fallback'), { recursive: true });
  await Promise.all((process.argv[2] ?? 'plum,prairie,rouge,twilight,toffee').split(',').map(async id => {
    const p = await b.newPage({ viewport: { width: 760, height: 560 } }); await p.goto(`http://localhost:${srv.address().port}/?q=high#${id}`); await p.waitForFunction('window.ready');
    await p.addStyleTag({ content: 'body>*:not(#v){display:none!important}' }); await p.evaluate(() => dispatchEvent(new Event('resize')));
    await p.evaluate(() => { window.sheet = Object.assign(document.createElement('canvas'), { width: 3840, height: 2240 }); });
    for (let i = 0; i < 24; i++) { await p.evaluate(a => cosmo.view(Math.sin(a), .29, Math.cos(a)), i * Math.PI / 12); await p.waitForFunction('cosmo.info().still && cosmo.info().n >= 8 && cosmo.info().setKey', null, { timeout: 60000 }); await p.evaluate(i => sheet.getContext('2d').drawImage(document.querySelector('.still'), 60, 0, 640, 560, i % 6 * 640, Math.floor(i / 6) * 560, 640, 560), i); }
    const u = await p.evaluate(() => sheet.toDataURL('image/webp', .8)); fs.writeFileSync(path.join(root, 'fallback', id + '.webp'), Buffer.from(u.split(',')[1], 'base64')); console.log(id, (u.length * .75 / 1024).toFixed(0) + ' KB'); await p.close();
  })); await b.close(); srv.close();
})();
