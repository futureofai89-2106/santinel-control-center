'use strict';
// Builds a single-file Sentinel Control Center that runs without a Node server:
// the real request handler from src/ runs in the browser behind a fetch() bridge.
//   node scripts/build-standalone.js            -> dist/index.html (full document)
//   node scripts/build-standalone.js --fragment -> dist/standalone-fragment.html (body only, for embedding)
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const BUILTINS = { 'node:crypto': 'crypto', 'node:fs': 'fs', 'node:path': 'path', 'node:http': 'http' };
const MODULES = ['src/access.js', 'src/audit.js', 'src/firm.js', 'src/kpi.js', 'src/scenarios.js', 'src/security.js', 'src/server.js', 'public/firm-data.js', 'scripts/standalone/shims.js', 'scripts/standalone/fetch-bridge.js'];

function bundle() {
  const defs = MODULES.map((file) => {
    return `${JSON.stringify(`/${file}`)}: function (module, exports, require, __dirname, process, Buffer) {\n${read(file)}\n}`;
  }).join(',\n');
  return `(function () {
'use strict';
const defs = {${defs}};
const cache = {};
const BufferShim = { byteLength: (s) => new TextEncoder().encode(String(s)).length };
const BUILTINS = ${JSON.stringify(BUILTINS)};
const norm = (p) => { const out = []; for (const s of p.split('/')) { if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s); } return '/' + out.join('/'); };
function load(id) {
  if (cache[id]) return cache[id].exports;
  if (!defs[id]) throw new Error('Module not bundled: ' + id);
  const module = { exports: {} };
  cache[id] = module;
  const dir = id.replace(/\\/[^/]*$/, '');
  const req = (spec) => {
    if (BUILTINS[spec]) return load('/scripts/standalone/shims.js')[BUILTINS[spec]];
    let target = norm(dir + '/' + spec);
    if (!defs[target] && defs[target + '.js']) target += '.js';
    return load(target);
  };
  defs[id].call(module.exports, module, module.exports, req, dir, { env: {} }, BufferShim);
  return module.exports;
}
load('/scripts/standalone/fetch-bridge.js');
})();`;
}

const safe = (js) => js.replace(/<\/script/gi, '<\\/script');
function build({ fragment }) {
  const index = read('public/index.html');
  const body = index.slice(index.indexOf('<body>') + 6, index.indexOf('</body>')).replace(/\s*<script[^>]*><\/script>/g, '');
  const css = `${read('public/styles.css')}\n${read('public/firm.css')}`;
  // app.js and firm.js share one script so firm pages are registered before the first render.
  const scripts = [bundle(), ...(fragment ? [read('scripts/standalone/artifact-downloads.js')] : []), read('public/firm-data.js'), `${read('public/app.js')}\n;\n${read('public/firm.js')}`].map((js) => `<script>\n${safe(js)}\n</script>`).join('\n');
  const head = `<title>Sentinel Control Center</title>\n<style>\n${css}\n</style>`;
  if (fragment) return `${head}\n${body}\n${scripts}\n`;
  return `<!doctype html>\n<html lang="ro">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="color-scheme" content="light">\n${head}\n</head>\n<body>\n${body}\n${scripts}\n</body>\n</html>\n`;
}

if (require.main === module) {
  const fragment = process.argv.includes('--fragment');
  const out = path.join(ROOT, 'dist', fragment ? 'standalone-fragment.html' : 'index.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, build({ fragment }));
  console.log(`Wrote ${path.relative(ROOT, out)} (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
}

module.exports = { build, bundle };
