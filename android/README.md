# Drawing Hand Setup (Android app)

A small app that sets up the Claude's Drawing Hand extension in a browser on the same phone. It is a helper, not the
extension itself. Needs Android 10 or newer.

**What the app does:** finds which supported browsers are installed, saves the newest extension file to Downloads (or
the copy inside the app when GitHub can't be reached), opens the browser, and puts text to paste on the clipboard.

**What people still tap:** everything inside the browser. Android doesn't let one app add an extension to another, and
these browsers ask before adding a file that isn't from their store.

| Browser | Package | File | What the app can open |
|---|---|---|---|
| Quetta | `net.quetta.browser` | .zip | the browser |
| Titanium | `io.github.jqssun.helium` | .zip | the browser |
| Firefox Nightly | `org.mozilla.fenix` | .xpi | the browser, and its Settings (`fenix-nightly://settings`) |
| Iceraven | `io.github.forkmaintainers.iceraven` | .xpi | the browser, its Settings (`iceraven://settings`), and the .xpi itself |

The package names come from Google Play (Quetta, Nightly) and each project's build files. Checked in an Android 11
emulator: both links, the .xpi hand-off, and the whole install in Iceraven 2.55.0 and Firefox Nightly 164. Quetta and
Titanium still need a try on a phone.

## Where things are

- The steps are in [`install/guides.js`](../install/guides.js), shared with the web installer. Change wording there.
- `app/src/main/web/` is the app's screens. `plan.js` adapts the shared steps for the app.
- `app/src/main/java/` does what a web page can't: find browsers, save the file, open things.

## Build

Needs JDK 17 or newer, Gradle 8.13 or newer 8.x, and the Android SDK (platform 36).

```
cd android
DRAWING_HAND_KEYS=/folder/with/the/key gradle assembleRelease
cp app/build/outputs/apk/release/app-release.apk ../packages/drawing-hand-setup.apk
```

The signing key is not in this repo. Without it, the app is signed with your computer's debug key, and phones that have
the published app must uninstall it first. Raise `versionCode` for every published build.

Tests: `node test/setup-app.test.js`.
