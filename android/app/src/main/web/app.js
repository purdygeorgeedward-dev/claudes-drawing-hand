// The app's screens. The step lives in the address (#quetta-2), so the phone's Back button works.
(function () {
  const { GET, plan, order } = window.Plan;
  const app = document.getElementById('app');
  const saved = {}; // ext -> { name, version, latest }

  function el(tag, props, ...kids) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids);
    return node;
  }
  const html = (s) => el('div', { innerHTML: s });
  const button = (label, onclick, main) => el('button', { type: 'button', className: 'btn' + (main ? ' main' : ''), onclick }, label);
  const note = (text) => el('p', { className: 'note', textContent: text });
  const go = (id, n) => { location.hash = id ? `${id}-${n}` : ''; };

  function copyBox(text) {
    const btn = button('Copy', () => {
      Phone.copy(text);
      btn.textContent = 'Copied';
      setTimeout(() => { btn.textContent = 'Copy'; }, 2500);
    });
    return el('div', { className: 'copy' }, el('pre', { textContent: text }), btn);
  }

  function show(title, ...kids) {
    const h1 = el('h1', { textContent: title, tabIndex: -1 });
    app.replaceChildren(h1, ...kids);
    scrollTo(0, 0);
    h1.focus({ preventScroll: true });
  }

  function home() {
    const found = JSON.parse(Phone.installed());
    const have = order.filter((id) => found[id]);
    const missing = order.filter((id) => !found[id]);
    const choices = have.map((id) => {
      const btn = button(plan(id).name, () => go(id, 1), have.length === 1);
      btn.append(el('small', { textContent: id === 'iceraven' ? 'May refuse the extension' : 'Version ' + found[id] }));
      if (have.length === 1) btn.firstElementChild.style.color = 'inherit';
      return btn;
    });
    const links = missing.map((id) => el('a', { className: 'btn', href: GET[id] }, 'Get ' + plan(id).name));
    show(have.length ? 'Where do you want Claude\'s Drawing Hand?' : 'You need one of these browsers',
      html(have.length
        ? '<p>These browsers on your phone can run it. Pick one.</p>'
        : '<p>None of the browsers that can run Claude\'s Drawing Hand are on this phone yet. Get one, then come back here.</p>'),
      ...choices,
      have.length ? html('<p class="soft">This app saves the right file and opens the right places. Android doesn\'t let it add the extension for you, so each step shows what to tap in the browser.</p>') : '',
      have.length && missing.length ? el('h2', { textContent: 'Not on this phone' }) : '',
      ...links);
  }

  function saveBox(ext) {
    const box = el('div');
    const fill = (state) => {
      const s = saved[ext];
      const btn = button(state === 'busy' ? 'Saving…' : s ? 'Save it again' : 'Save to Downloads',
        () => { fill('busy'); Phone.save(ext); }, !s);
      btn.disabled = state === 'busy';
      box.replaceChildren(btn);
      if (state === 'failed') box.prepend(note('The file could not be saved. Check that your phone has free space, then try again.'));
      else if (s && state !== 'busy') {
        box.prepend(el('p', { className: 'ok' }, 'Saved as ', el('b', { textContent: s.name }), ` (version ${s.version}) in Downloads.` +
          (s.latest ? '' : ' GitHub could not be reached, so this is the copy that came with the app. It may not be the newest.')));
      }
    };
    fill();
    box.fill = fill;
    return box;
  }
  let box = null; // the save box on screen, if any
  window.onSaved = (ext, result) => {
    if (result) saved[ext] = result;
    if (box && box.ext === ext) box.fill(result ? '' : 'failed');
  };

  function step(id, n) {
    const { name, steps } = plan(id);
    const s = steps[n - 1];
    const card = el('div', { className: 'card' }, html(s.html));
    // Android renames the file if one with that name is already there, so show the name to look for.
    for (const b of card.querySelectorAll('b')) {
      const real = saved[b.textContent.split('.').pop()];
      if (real && b.textContent.startsWith('claude-drawing-hand.')) b.textContent = real.name;
    }
    // "Download the .zip" inside a step: save it here instead of opening a browser.
    for (const a of card.querySelectorAll('a[href$="claude-drawing-hand.zip"]')) {
      a.textContent = 'Save the .zip';
      a.onclick = (e) => {
        e.preventDefault();
        if (box) return;
        box = saveBox('zip');
        box.ext = 'zip';
        a.closest('p').after(box);
        box.querySelector('button').click();
      };
    }
    box = null;
    if (s.save) {
      box = saveBox(s.save);
      box.ext = s.save;
      card.append(box);
    }
    if (s.copy) card.append(copyBox(s.copy));
    if (s.snippet) card.append(copyBox(Phone.instructions().match(/```\n([\s\S]*?)\n```/)[1]));
    if (s.after) card.append(html(s.after));
    if (s.copy2) card.append(copyBox(s.copy2));
    if (s.last) card.append(html(s.last));
    if (s.img) card.append(el('img', { className: 'shot', src: s.img[0], alt: s.img[1] }));
    const opener = (label, action) => button(label, () => {
      if (!action()) card.append(note(`${name} didn't open. Open it yourself from your app list.`));
    }, true);
    if (s.handOff) card.append(opener('Send to ' + name, () => Phone.handToIceraven()));
    if (s.open) {
      card.append(opener({ browser: `Open ${name}`, settings: `Open ${name} Settings`, claude: `Open claude.ai in ${name}` }[s.open],
        () => Phone.open(id, s.open)));
    }
    if (s.source === 'code') card.append(html('<p class="soft">These button names come from the browser\'s source code. Your version may word them a little differently.</p>'));

    const nav = el('div', { className: 'nav' }, button('Back', () => (n > 1 ? go(id, n - 1) : go())));
    if (s.skipTo) nav.append(button('It was added', () => go(id, s.skipTo)), button('It didn\'t work', () => go(id, n + 1)));
    else nav.append(s.done ? button('Finish', () => go('done', 1)) : button('Next', () => go(id, n + 1)));
    show(s.title, card, nav);
    const bar = el('div', { className: 'bar' }, el('i'));
    bar.firstChild.style.width = (100 * n / steps.length) + '%';
    app.prepend(el('div', { className: 'steps', textContent: `${name} · step ${n} of ${steps.length}` }), bar);
  }

  function done() {
    show('All set', html('<p>Ask Claude for a picture any time. You can uninstall this app now, or keep it to get newer versions of the extension.</p>' +
      '<p>Nothing showing? See <a href="https://github.com/purdygeorgeedward-dev/claudes-drawing-hand#troubleshooting">Troubleshooting</a>.</p>'),
      button('Set up another browser', () => go()));
  }

  function route() {
    const m = location.hash.match(/^#([a-z]+)-(\d+)$/);
    if (m && m[1] === 'done') done();
    else if (m && order.includes(m[1]) && plan(m[1]).steps[m[2] - 1]) step(m[1], Number(m[2]));
    else home();
  }
  addEventListener('hashchange', route);
  window.onPhoneResume = () => { if (!/^#[a-z]+-\d+$/.test(location.hash)) home(); };
  route();
})();
