# Paid services (v0.6.0)

Six services that draw with your own API key. Each bills that account per picture. A chat subscription is not an
API key: OpenAI says ChatGPT Plus does not include API use, and xAI bills Grok and the Grok API separately.

**Untested with a real key.** The request shapes follow each service's documentation as read on 2026-12-29, and were
run against stand-in answers only.

| Engine (`engine:`) | Default model | Price seen 2026-12-29 (about 1 megapixel) | Edits a `ref:` picture | Key from |
|---|---|---|---|---|
| `openai` | `gpt-image-2.6-flare`, medium quality | billed by tokens ($30 per million image output tokens); no per-picture price published on the pricing page | yes | platform.openai.com (may ask to verify your organization) |
| `gemini` | `gemini-nano-banana-2.1` | about $0.034; no free tier for image models | no | aistudio.google.com |
| `grok` | `grok-imagine-image-2.0` | $0.04 to $0.06; edits add $0.01 per source picture | yes | Grok Console |
| `flux` | FLUX 3.1 Image, `quality` (or `fast`) | $0.03 quality, $0.015 fast (25% off to Dec 31) | yes | bfl.ai (1 credit = 1 cent) |
| `ideogram` | `ideogram-4-6`, medium quality | from $0.008 (the lowest option); $10 minimum credit | no | ideogram.ai |
| `openrouter` | `google/gemini-nano-banana-2.1` | depends on the model, from under 1 cent; a fee when buying credit | yes (model permitting) | openrouter.ai |

OpenRouter is the one key that reaches many makers: Nano Banana, GPT Image, Seedream, Recraft, Muse Image and others.
**Show models** in settings lists them.

## How paid drawing behaves

- **A tap first.** The card shows **Draw with … (paid)** until you tap it. Turn that off in settings
  (**Wait for a tap before drawing with a paid service**). **Re-render** counts as a tap.
- **Keys** are typed into the extension's settings, stored in this browser's local storage (not synced, not
  encrypted), and read only by the extension's background worker.
- **x4 / x8** draws and bills each picture. If the run stops part way, the finished pictures are kept.
- **Negative prompts:** a tag's own `no:` is added to the prompt as "Avoid: …". The default list in settings is left out.
- `seed:` works on Ideogram only; `guidance:` is ignored by all six.
- **Firefox:** allow the new sites in the add-on's permissions if a card says it couldn't reach one.

## Known risks

- Chrome-type browsers stop an extension's background worker when a request gets no response for 30 seconds.
  OpenAI and OpenRouter are asked to stream, and FLUX and Ideogram run as jobs. A slow **Gemini** or **Grok**
  drawing (for example `gemini-3-pro-image`) could still fail this way.
- `gemini-nano-banana-3` is offered under **Show models** but its name was not confirmed in Google's documentation.
  OpenRouter lists it as `google/gemini-nano-banana-3`.

## Not included

- **Midjourney:** its terms say "You may not use automated tools to access, interact with, or generate Assets through
  the Services", and it offers no official API.
- **GenImage** (the Android app by Proya): its Play listing mentions no API, and genimage.art did not load on
  2026-12-29. The listing says it uses Nano Banana, which `gemini` and `openrouter` reach directly.
- **Stability AI:** its current image API page could not be read.
- **Adobe Firefly, Microsoft MAI, Kling:** not checked far enough to add.

## Where the facts came from

developers.openai.com (image API reference, pricing), ai.google.dev (image generation, pricing, changelog),
docs.grok.com, docs.bfl.ai and bfl.ai/pricing, developer.ideogram.ai and ideogram.ai/pricing/api,
openrouter.ai/docs, docs.midjourney.com (terms), and the ranking at
artificialanalysis.ai/image/leaderboard/text-to-image.
