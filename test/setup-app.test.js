// node test/setup-app.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { GUIDES } = require('../install/guides.js');
const { plan, order, GET } = require('../android/app/src/main/web/plan.js');
const main = path.join(__dirname, '../android/app/src/main');

assert.deepStrictEqual([...order].sort(), Object.keys(GUIDES).sort());
const wants = { quetta: 'zip', titanium: 'zip', nightly: 'xpi', iceraven: 'xpi' };
for (const id of order) {
  const { steps } = plan(id);
  assert.strictEqual(steps[0].save, wants[id]);
  assert(GET[id].startsWith('https://'));
  // After the file is saved, every step has a button that takes the user somewhere.
  for (const s of steps.slice(1)) assert(s.handOff || ['browser', 'settings', 'claude'].includes(s.open), `${id}: ${s.title}`);
  assert(steps.at(-1).done);
}
// Iceraven: save, allow unsigned files, send the file, then the two claude.ai steps.
assert.deepStrictEqual(plan('iceraven').steps.map((s) => s.save || s.open || 'send'), ['xpi', 'browser', 'send', 'claude', 'claude']);

// The app can only see browsers that the manifest lists.
const java = fs.readFileSync(path.join(main, 'java/io/github/purdygeorgeedward_dev/drawinghandsetup/Browsers.java'), 'utf8');
const inJava = [...java.matchAll(/PACKAGES\.put\("(\w+)", "([\w.]+)"\)/g)];
const inManifest = [...fs.readFileSync(path.join(main, 'AndroidManifest.xml'), 'utf8').matchAll(/<package android:name="([\w.]+)"/g)].map((m) => m[1]);
assert.deepStrictEqual(inJava.map((m) => m[1]).sort(), [...order].sort());
assert.deepStrictEqual(inJava.map((m) => m[2]).sort(), inManifest.sort());
console.log('setup app tests passed');
