'use strict';
const fs = require('node:fs');
const path = require('node:path');
const acorn = require('acorn');
const {checkES3} = require('./build');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const dest = path.join(root, 'build/takes');

// Link only the tested layer controller. No ScriptUI or external script at runtime.
function buildTakes() {
  const script = read('scriptui/TakeSwitcher.jsx');
  const body = acorn.parse(script, {ecmaVersion:3}).body[0].expression.callee.body.body;
  const shared = ['defaults','settings','engine','take','buildSlots','slotAtTime','scan','apply','openRender'].map(name => {
    const fn = body.find(n => n.type === 'FunctionDeclaration' && n.id.name === name);
    if (!fn) throw Error('Missing layer controller function: ' + name);
    return script.slice(fn.start, fn.end);
  });
  const host = read('takes/bridge.jsx').replace('/* controller */', () => shared.join('\n    '));
  checkES3(host, 'takes/host.jsx');
  fs.mkdirSync(path.join(dest,'CSXS'), {recursive:true});
  for (const file of ['CSXS/manifest.xml','index.html','ui.js','style.css']) {
    fs.copyFileSync(path.join(root,'takes',file),path.join(dest,file));
  }
  const glyphs = {};
  for (const name of ['arrow-up','arrow-down','arrow-left','arrow-right','arrow-left-right','audio-lines',
    'check','copy','folder-open','layers-2','rotate-cw','search','settings-2','star','volume-2','volume-x','x','circle']) {
    glyphs[name] = read('panel/icons/'+name+'.svg').trim();
  }
  fs.writeFileSync(path.join(dest,'icons.js'), 'window.takeIcons = '+JSON.stringify(glyphs)+';\n');
  fs.writeFileSync(path.join(dest,'LICENSE.txt'), ['LICENSE.txt','LICENSE-Lucide-0.555.txt'].map(n=>read('panel/icons/'+n)).join('\n'));
  fs.writeFileSync(path.join(dest,'host.jsx'), host);
  return dest;
}
module.exports = buildTakes;
if (require.main === module) console.log(buildTakes());
