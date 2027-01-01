// Turns a browser's web guide (install/guides.js) into the app's steps. No page or phone code here, so node can test it.
(function (root) {
  const guides = typeof module !== 'undefined' ? require('../../../../../install/guides.js') : root.Installer;

  // Where to get each browser, shown when it isn't installed.
  const GET = {
    quetta: 'https://play.google.com/store/apps/details?id=net.quetta.browser',
    nightly: 'https://play.google.com/store/apps/details?id=org.mozilla.fenix',
    titanium: 'https://play.google.com/store/apps/details?id=io.github.jqssun.helium',
    iceraven: 'https://github.com/fork-maintainers/iceraven-browser/releases/latest',
  };

  // Iceraven takes the file straight from this app, so the long way round is only needed if that fails.
  const direct = {
    title: 'Send the file to Iceraven',
    html: '<p>Tap the button. Iceraven opens and should ask to add <b>Claude\'s Drawing Hand</b>. Tap <b>Add</b>, then come back here.</p>' +
      '<p class="note">Iceraven may refuse the file because Mozilla hasn\'t signed it. If it does, or nothing happens, there is another way to try.</p>',
    handOff: true,
    source: 'code',
  };

  function plan(id) {
    const guide = guides.GUIDES[id];
    const steps = guide.steps.map((s) => {
      if (s.app.file) {
        const ext = s.app.file.split('.').pop();
        return { title: 'Save the extension', save: ext, source: 'phone',
          html: `<p>${guide.name} needs the <b>.${ext}</b> file. This app gets the newest one and puts it in your <b>Downloads</b> folder.</p>` };
      }
      return { ...s, html: s.app.html || s.html, open: s.app.open };
    });
    if (id === 'iceraven') {
      const toClaude = steps.findIndex((s) => s.open === 'claude');
      steps.splice(1, 0, { ...direct, skipTo: toClaude + 2 }); // +1 for this step, +1 because steps count from 1
    }
    return { name: guide.name, steps };
  }

  const api = { GET, plan, order: ['quetta', 'nightly', 'titanium', 'iceraven'] };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Plan = api;
})(this);
