// node test/install.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { GUIDES, detect } = require('../install/guides.js');
const root = path.join(__dirname, '..');

const chrome = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const firefox = 'Mozilla/5.0 (Android 15; Mobile; rv:148.0) Gecko/148.0 Firefox/148.0';
assert.deepStrictEqual(detect(chrome), { family: 'chromium' });
assert.deepStrictEqual(detect(chrome, [{ brand: 'Quetta' }]), { family: 'chromium', id: 'quetta' });
assert.deepStrictEqual(detect(chrome + ' Quetta/1.0'), { family: 'chromium', id: 'quetta' });
assert.deepStrictEqual(detect(firefox), { family: 'firefox' });
assert.deepStrictEqual(detect('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) CriOS/143.0'), { family: 'ios' });
assert.deepStrictEqual(detect('something'), { family: 'unknown' });

const wants = { quetta: 'zip', titanium: 'zip', nightly: 'xpi', iceraven: 'xpi' };
assert.deepStrictEqual(Object.keys(GUIDES).sort(), Object.keys(wants).sort());
for (const [id, ext] of Object.entries(wants)) {
  const { steps } = GUIDES[id];
  assert(steps[0].link.url.endsWith(`/main/packages/claude-drawing-hand.${ext}`), id);
  for (const s of steps) {
    assert(['phone', 'emulator', 'code'].includes(s.source), `${id}: ${s.title} has no source`);
    if (s.img) assert(fs.existsSync(path.join(root, s.img[0])), s.img[0]);
  }
  assert(steps.at(-1).done);
}
// Every download is a file in the repo, and the page can find the snippet it copies.
for (const ext of ['zip', 'xpi']) assert(fs.existsSync(path.join(root, `packages/claude-drawing-hand.${ext}`)));
const snippet = fs.readFileSync(path.join(root, 'CLAUDE_INSTRUCTIONS.md'), 'utf8').match(/```\n([\s\S]*?)\n```/)[1];
assert(snippet.includes('[[image: prompt]]'));
console.log('install tests passed');
