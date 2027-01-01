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

  // Iceraven takes the file straight from this app, so it can skip the hidden menu and the file picker.
  const sendToIceraven = {
    title: 'Send the file to Iceraven',
    html: '<p>Tap the button. Iceraven opens and asks to add <b>Claude\'s Drawing Hand</b>. Tap <b>Add</b>, then come back here.</p>' +
      '<p class="soft">Does it say the extension “has not been verified”? Go back one step here and check that the setting says <b>false</b>.</p>',
    handOff: true,
    source: 'emulator',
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
      const from = steps.findIndex((s) => s.open === 'settings');
      steps.splice(from, steps.findIndex((s) => s.open === 'claude') - from, sendToIceraven);
    }
    return { name: guide.name, steps };
  }

  const api = { GET, plan, order: ['quetta', 'nightly', 'titanium', 'iceraven'] };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Plan = api;
})(this);
