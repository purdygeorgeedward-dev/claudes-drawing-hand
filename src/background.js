// The extension's background worker. It contacts the image engines' sites (claude.ai's own page rules stop the
// chat page from doing it). v0.5.0: every engine sits behind one interface in engines.js (generate_image,
// edit_image, get_image, list_models). Each message is one short step, so the worker never has to stay awake
// through a long wait: the chat page asks again for the next step.
// Firefox loads engines.js first from the manifest's "scripts" list; Chrome's service worker imports it here.
if (!self.ClaudePerchanceEngines && typeof importScripts === "function") importScripts("engines.js");

// chrome.runtime.onMessage.addListener((msg, sender, reply) => {
//   if (!msg || msg.type !== "claude-perchance:engine") return;
//   self.ClaudePerchanceEngines.run(msg).then(reply, (e) =>
//     reply({ error: String((e && e.message) || e), retryAfter: e && e.retryAfter }));
//   return true; // answer comes later
// });

// v0.6.0: paid services' API keys are read here, from this browser's local storage (never synced), so they are
// never handed to the chat page's script.
const KEY_NAMES = ["openaiKey", "geminiKey", "grokKey", "fluxKey", "ideogramKey", "openrouterKey"];

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.type !== "claude-perchance:engine") return;
  // v0.6.0: a paid drawing can take more than 30 seconds; an extension call every 20 seconds keeps the worker up.
  const awake = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000);
  const answer = (x) => { clearInterval(awake); reply(x); };
  chrome.storage.local.get(KEY_NAMES, (keys) => {
    self.ClaudePerchanceEngines.run({ ...msg, settings: { ...msg.settings, ...keys } }).then(answer, (e) =>
      answer({ error: String((e && e.message) || e), retryAfter: e && e.retryAfter }));
  });
  return true; // answer comes later
});
