// What the install page shows for each browser. Button names must be exact.
// `source` says how a step's wording was checked:
//   phone = seen on George's Android phone; code = read in the browser's own source code, not yet tried on a phone.
// `app` is only for the Android setup app (android/), which reads this same file: where its "Open" button goes, and
// `html` where the app can skip some of the taps. The web page ignores it.
(function (root) {
  const RAW = 'https://raw.githubusercontent.com/purdygeorgeedward-dev/claudes-drawing-hand/main/';
  // The .xpi link must stay on raw.githubusercontent.com, which sends it as a plain download. GitHub Pages sends it as
  // application/x-xpinstall, and Firefox for Android silently drops that from any site except addons.mozilla.org.
  const ZIP = RAW + 'packages/claude-drawing-hand.zip';
  const XPI = RAW + 'packages/claude-drawing-hand.xpi';

  const download = (file, url, extra) => ({
    app: { file },
    title: 'Download the extension',
    html: '<p>Tap the button. If your browser asks, choose to download the file.</p>' + (extra || ''),
    link: { label: 'Download ' + file, url },
    copyLink: url,
    source: 'phone',
  });

  const claudeSteps = [
    {
      app: { open: 'claude' },
      title: 'Teach Claude to draw',
      html: '<p>Copy this text. In <a href="https://claude.ai" target="_blank" rel="noopener">claude.ai</a>, go to <b>Settings</b> → <b>Profile</b> → <b>personal preferences</b>, paste it in and save.</p>',
      snippet: true,
      source: 'phone',
    },
    {
      app: { open: 'claude' },
      title: 'Ask for a picture',
      html: '<p>Reload any claude.ai tab that was already open, or nothing will show. Then send Claude this:</p>',
      copy: 'Draw me a red fox in the snow',
      after: '<p>A picture card should appear in the chat. If Perchance asks you to verify you are human, tap it inside the card.</p>',
      source: 'phone',
      done: true,
    },
  ];

  const firefoxFile = (about) => [
    {
      app: { open: 'browser' },
      title: 'Allow unsigned extensions',
      html: '<p>This extension is not signed by Mozilla, so the browser needs one setting changed. Open a new tab and go to:</p>',
      copy: 'about:config',
      after: '<p>Paste this into the <b>Search</b> box there:</p>',
      copy2: 'xpinstall.signatures.required',
      last: '<p>Tap the result, then <b>Toggle</b>, so that it says <b>false</b>.</p>' +
        '<p class="note">This lets any unsigned extension file be installed. You can switch it back later, but the browser may then turn this extension off.</p>',
      source: 'code',
    },
    {
      app: {
        open: 'settings',
        html: `<p>The button below opens the browser's <b>Settings</b> for you. There, scroll down and tap <b>${about}</b>.</p><p>Tap the logo 5 times, until it says <b>Debug menu enabled</b>.</p>`,
      },
      title: 'Turn on the hidden menu',
      html: `<p>Open the browser's menu ⋮ → <b>Settings</b> → <b>${about}</b>.</p><p>Tap the logo 5 times, until it says <b>Debug menu enabled</b>.</p>`,
      source: 'code',
    },
    {
      app: { open: 'browser' },
      title: 'Install the file',
      html: '<p>Go back once to <b>Settings</b> and tap <b>Install extension from file</b>.</p><p>Pick <b>claude-drawing-hand.xpi</b>, then tap <b>Add</b>.</p>' +
        `<p class="soft">Is the file greyed out? <a href="${ZIP}">Download the .zip</a> and pick that instead. It is the same extension.</p>` +
        '<p class="soft">Does it say the extension “has not been verified”? Go back to the <b>Allow unsigned extensions</b> step and check the setting says <b>false</b>.</p>',
      source: 'code',
    },
  ];

  const GUIDES = {
    quetta: {
      name: 'Quetta',
      steps: [
        download('claude-drawing-hand.zip', ZIP),
        {
          app: { open: 'browser' },
          title: 'Open Developer options',
          html: '<p>Open Quetta\'s menu ⋮ → <b>Extensions</b>. At the bottom of that page, tap <b>Developer options...</b></p>',
          img: ['docs/screenshots/12-quetta-manage-extensions.jpg', 'Quetta\'s Manage Extensions page, with Developer options at the bottom'],
          source: 'phone',
        },
        {
          app: { open: 'browser' },
          title: 'Install the file',
          html: '<p>Check that <b>Developer mode</b> is on. If you have an older version of this extension, tap <b>Remove</b> on it first.</p><p>Tap <b>(from .zip/.crx/.user.js)</b> and pick <b>claude-drawing-hand.zip</b>.</p>',
          img: ['docs/screenshots/13-quetta-developer-options.jpg', 'Quetta\'s Extensions page, with Developer mode on and the from .zip/.crx/.user.js button'],
          source: 'phone',
        },
        ...claudeSteps,
      ],
    },
    titanium: {
      name: 'Titanium',
      steps: [
        download('claude-drawing-hand.zip', ZIP),
        {
          app: { open: 'browser' },
          title: 'Open Titanium\'s own extension',
          html: '<p>Tap the grey <b>T</b> icon in the top bar, then <b>Options</b>.</p>',
          source: 'code',
        },
        {
          app: { open: 'browser' },
          title: 'Install the file',
          html: '<p>Find <b>Install from file</b> and tap <b>Set</b>. Pick <b>claude-drawing-hand.zip</b>.</p><p>The button now says <b>Go</b>. Tap it, then accept the prompt to add the extension.</p><p class="soft">Have an older copy? Remove it first. Titanium adds the new one beside it instead of replacing it.</p>',
          source: 'code',
        },
        {
          app: { open: 'browser' },
          title: 'Let Perchance load',
          html: '<p>Without this, pictures get stuck on “Starting... Verification in progress”.</p><p>Go to ⋮ → <b>Settings</b> → <b>Privacy and security</b> → <b>WebRTC IP handling policy</b>. If it says <b>Disable non-proxied UDP</b>, pick a different option.</p><p class="note">Other options can let websites see your real IP address, even behind a VPN.</p>',
          img: ['docs/screenshots/14-titanium-webrtc.jpg', 'Titanium\'s Privacy and security page, showing WebRTC IP handling policy'],
          source: 'phone',
        },
        ...claudeSteps,
      ],
    },
    nightly: {
      name: 'Firefox Nightly',
      steps: [download('claude-drawing-hand.xpi', XPI), ...firefoxFile('About Firefox Nightly'), ...claudeSteps],
    },
    iceraven: {
      name: 'Iceraven',
      warn: 'Iceraven may refuse this file even with the setting changed, because it is built on the regular Firefox engine. If it does, use Firefox Nightly instead.',
      steps: [download('claude-drawing-hand.xpi', XPI), ...firefoxFile('About Iceraven'), ...claudeSteps],
    },
  };

  // The browser family is certain. The exact browser often is not: Titanium looks like Chrome, and
  // Nightly and Iceraven look like Firefox, so the page asks unless the browser names itself.
  function detect(ua, brands) {
    const all = [ua, ...(brands || []).map((b) => b.brand)].join(' ');
    if (/iPhone|iPad|iPod/.test(ua)) return { family: 'ios' };
    for (const id of ['quetta', 'titanium', 'iceraven']) {
      if (new RegExp(id, 'i').test(all)) return { family: id === 'iceraven' ? 'firefox' : 'chromium', id };
    }
    if (/Firefox\//.test(ua)) return { family: 'firefox' };
    if (/Chrome\//.test(ua)) return { family: 'chromium' };
    return { family: 'unknown' };
  }

  const api = { GUIDES, detect };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Installer = api;
})(this);
