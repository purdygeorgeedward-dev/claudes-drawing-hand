// The install page: detect the browser, then show one step at a time. The step lives in the address
// (#quetta-2), so the phone's Back button works and a reloaded tab keeps its place.
(function () {
  const { GUIDES, detect } = window.Installer;
  const README = 'https://github.com/purdygeorgeedward-dev/claudes-drawing-hand';
  const app = document.getElementById('app');
  const found = detect(navigator.userAgent, navigator.userAgentData && navigator.userAgentData.brands);

  // The snippet and version come from the project's own files, so they can't go out of date here.
  const snippet = fetch('CLAUDE_INSTRUCTIONS.md')
    .then((r) => (r.ok ? r.text() : Promise.reject(r.status)))
    .then((t) => t.match(/```\n([\s\S]*?)\n```/)[1])
    .catch(() => null);
  fetch('manifest.json').then((r) => r.json())
    .then((m) => { document.getElementById('version').textContent = 'v' + m.version; }).catch(() => {});

  function el(tag, props, ...kids) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids);
    return node;
  }
  const html = (s) => el('div', { innerHTML: s });
  const button = (label, onclick, main) => el('button', { type: 'button', className: 'btn' + (main ? ' main' : ''), onclick }, label);

  async function copyText(text, pre) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const range = document.createRange();
      range.selectNodeContents(pre);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      return document.execCommand('copy');
    }
  }

  function copyBox(text) {
    const pre = el('pre', { textContent: text });
    const btn = button('Copy', async () => {
      btn.textContent = (await copyText(text, pre)) ? 'Copied' : 'Hold the text above to copy it';
      setTimeout(() => { btn.textContent = 'Copy'; }, 2500);
    });
    return el('div', { className: 'copy' }, pre, btn);
  }

  function show(title, ...kids) {
    const h1 = el('h1', { textContent: title, tabIndex: -1 });
    app.replaceChildren(h1, ...kids);
    scrollTo(0, 0);
    h1.focus({ preventScroll: true });
  }

  const go = (id, n) => { location.hash = id ? `${id}-${n}` : ''; };

  function choice(id, note) {
    const btn = button(GUIDES[id].name, () => go(id, 1));
    if (note) btn.append(el('small', { textContent: note }));
    return btn;
  }

  function home() {
    if (found.family === 'ios') {
      return show('This needs an Android phone or a computer', html(`<p>iPhone and iPad browsers can't install this extension.</p><p><a href="${README}">See the project page</a></p>`));
    }
    if (found.id) {
      return show(`You're using ${GUIDES[found.id].name}`,
        html('<p>The right file is picked. Setup takes a few minutes, one step at a time.</p>'),
        button('Start', () => go(found.id, 1), true),
        button('I use a different browser', () => go('choose', 1)));
    }
    chooser();
  }

  function chooser() {
    const chromium = [choice('quetta'), choice('titanium')];
    const firefox = [choice('nightly'), choice('iceraven', 'May refuse the file')];
    const other = button('Something else', () => go('other', 1));
    const intro = {
      firefox: 'You\'re in a Firefox-type browser. Tap its name and I\'ll pick the right file.',
      chromium: 'You\'re in a Chrome-type browser. Tap its name and I\'ll pick the right file.',
    }[found.family] || 'Tap your browser\'s name and I\'ll pick the right file.';
    const groups = found.family === 'firefox' ? firefox : found.family === 'chromium' ? chromium : [...chromium, ...firefox];
    // After "I use a different browser", every option is offered.
    const list = found.id ? [...chromium, ...firefox] : groups;
    show('Which browser is this?', html(`<p>${intro}</p>`), el('div', { className: 'choices' }, ...list, other));
  }

  function other() {
    show('Other browsers', html(
      '<p>Regular Chrome on Android can\'t install extensions, and regular Firefox and Firefox Beta refuse this file because Mozilla hasn\'t signed it.</p>' +
      '<p>The easiest fix is to open this page in <b>Quetta</b> or <b>Firefox Nightly</b> on the same phone. Here is the link:</p>'),
      copyBox(location.href.split('#')[0]),
      html(`<p><a href="${README}#android-browsers">Lemur, Edge Canary and more</a> · <a href="${README}#try-it-no-perchance-account-needed">Computer steps</a></p>`),
      button('Back', () => go()));
  }

  async function step(id, n) {
    const guide = GUIDES[id];
    const s = guide.steps[n - 1];
    const total = guide.steps.length;
    const card = el('div', { className: 'card' });
    if (n === 1 && guide.warn) card.append(el('p', { className: 'note', textContent: guide.warn }));
    card.append(html(s.html));
    if (s.link) card.append(el('a', { className: 'btn main', href: s.link.url, textContent: s.link.label }));
    if (s.copyLink) card.append(html('<p class="soft">Or copy the link:</p>'), copyBox(s.copyLink));
    if (s.copy) card.append(copyBox(s.copy));
    if (s.snippet) {
      const text = await snippet;
      if (location.hash !== `#${id}-${n}`) return; // moved on while loading
      card.append(text ? copyBox(text) : html(`<p><a href="${README}/blob/main/CLAUDE_INSTRUCTIONS.md">Open the text to copy</a></p>`));
    }
    if (s.after) card.append(html(s.after));
    if (s.copy2) card.append(copyBox(s.copy2));
    if (s.last) card.append(html(s.last));
    if (s.img) card.append(el('img', { className: 'shot', src: s.img[0], alt: s.img[1] }));
    if (s.source === 'code') card.append(html('<p class="soft">These button names come from the browser\'s source code. Your version may word them a little differently.</p>'));

    const bar = el('div', { className: 'bar' }, el('i'));
    bar.firstChild.style.width = (100 * n / total) + '%';
    show(s.title, card, el('div', { className: 'nav' },
      button('Back', () => (n > 1 ? go(id, n - 1) : go())),
      s.done ? button('Finish', () => go('done', 1), true) : button('Next', () => go(id, n + 1), true)));
    app.prepend(el('div', { className: 'steps', textContent: `${guide.name} · step ${n} of ${total}` }), bar);
  }

  function done() {
    show('All set', html(`<p>Ask Claude for a picture any time.</p><p>Nothing showing? See <a href="${README}#troubleshooting">Troubleshooting</a>.</p>`),
      button('Start again', () => go()));
  }

  function route() {
    const m = location.hash.match(/^#([a-z]+)-(\d+)$/);
    const id = m && m[1];
    const n = m && Number(m[2]);
    if (id === 'choose') chooser();
    else if (id === 'other') other();
    else if (id === 'done') done();
    else if (Object.hasOwn(GUIDES, id) && GUIDES[id].steps[n - 1]) step(id, n);
    else home();
  }
  addEventListener('hashchange', route);
  route();
})();
