// Engine adapters against stand-in responses (the real sites can't be reached from the build environment).
const assert = require("assert");
const E = require("../src/engines.js");
let calls = [];
function reply(status, body, headers = {}) {
  const isBuf = body instanceof Uint8Array;
  return {
    ok: status >= 200 && status < 300, status,
    headers: { get: (k) => headers[k.toLowerCase()] || null },
    json: async () => body, text: async () => (isBuf ? "" : JSON.stringify(body)),
    arrayBuffer: async () => (isBuf ? body : new Uint8Array([1, 2, 3])).buffer,
  };
}
let route;
global.fetch = async (url, opt = {}) => { calls.push({ url: String(url), opt }); return route(String(url), opt); };
const spec = { prompt: "a red fox", resolution: "512x768", negative: "blurry", count: 2, seed: 5 };

(async () => {
  // Pollinations, no key: keyless address, scaled to 768 max, no model
  calls = []; route = () => reply(200, new Uint8Array([9]), { "content-type": "image/jpeg" });
  let r = await E.run({ command: "generate_image", engine: "pollinations", spec: { ...spec, resolution: "1024x1024" }, index: 1, settings: {} });
  assert.ok(r.images[0].startsWith("data:image/jpeg;base64,"));
  assert.ok(calls[0].url.startsWith("https://image.pollinations.ai/prompt/a%20red%20fox?"));
  assert.ok(/width=768&height=768&seed=6/.test(calls[0].url));
  // with key: gen address, Bearer header, model, image= for edits
  calls = [];
  const ks = { pollinationsKey: "sk_test", pollinationsModel: "flux" };
  await E.run({ command: "edit_image", engine: "pollinations", spec, index: 0, settings: ks, source: "https://x.test/a.png" });
  assert.ok(calls[0].url.startsWith("https://gen.pollinations.ai/image/a%20red%20fox?"));
  assert.ok(calls[0].url.includes("model=flux") && calls[0].url.includes("image=https%3A%2F%2Fx.test%2Fa.png"));
  assert.strictEqual(calls[0].opt.headers.Authorization, "Bearer sk_test");
  assert.deepStrictEqual(await E.run({ command: "capabilities", engine: "pollinations", settings: {} }), { edit: false });
  await assert.rejects(E.run({ command: "edit_image", engine: "pollinations", spec, settings: {}, source: "https://x" }), /needs a Pollinations key/);
  // rate limit carries retryAfter
  route = () => reply(402, {}, { "retry-after": "45" });
  await assert.rejects(E.run({ command: "generate_image", engine: "pollinations", spec, settings: {} }), (e) => e.retryAfter === 45);
  // models
  route = () => reply(200, [{ name: "flux", description: "x" }, "turbo"]);
  assert.deepStrictEqual((await E.run({ command: "list_models", engine: "pollinations", settings: {} })).models.map((m) => m.name), ["flux", "turbo"]);

  // AI Horde: start
  calls = []; route = () => reply(202, { id: "job1", kudos: 10 });
  r = await E.run({ command: "generate_image", engine: "horde", spec, want: 2, settings: { hordeModels: "Deliberate, AlbedoBase XL (SDXL)" } });
  assert.deepStrictEqual(r, { job: "job1" });
  const body = JSON.parse(calls[0].opt.body);
  assert.strictEqual(calls[0].url, "https://aihorde.net/api/v2/generate/async");
  assert.strictEqual(calls[0].opt.headers.apikey, "0000000000");
  assert.ok(/^claude-drawing-hand:0\.6\.0:/.test(calls[0].opt.headers["Client-Agent"]));
  assert.strictEqual(body.prompt, "a red fox ### blurry");
  // Deliberate is SD 1.5: long side 768
  assert.deepStrictEqual([body.params.width, body.params.height, body.params.n, body.params.seed], [512, 768, 2, "5"]);
  assert.deepStrictEqual(body.models, ["Deliberate", "AlbedoBase XL (SDXL)"]);
  // no models named: SDXL defaults, scaled to 1024 on the long side
  calls = [];
  await E.run({ command: "generate_image", engine: "horde", spec: { ...spec, resolution: "768x512" }, settings: {} });
  let db = JSON.parse(calls[0].opt.body);
  assert.strictEqual(db.models[0], "AlbedoBase XL (SDXL)");
  assert.deepStrictEqual([db.params.width, db.params.height, db.params.steps, db.params.cfg_scale, db.params.karras], [1024, 704, 30, 7, true]);
  // Flux: few steps, guidance 1
  calls = [];
  await E.run({ command: "generate_image", engine: "horde", spec: { ...spec, guidance: 9 }, settings: { hordeModels: "Flux.1-Schnell fp8 (Compact)" } });
  db = JSON.parse(calls[0].opt.body);
  assert.deepStrictEqual([db.params.steps, db.params.cfg_scale, db.params.sampler_name], [4, 1, "k_euler"]);
  assert.strictEqual(body.source_image, undefined);
  // edit: img2img with strength
  calls = [];
  await E.run({ command: "edit_image", engine: "horde", spec: { ...spec, strength: 0.3 }, settings: {}, source: "https://x.test/a.png" });
  const eb = JSON.parse(calls[0].opt.body);
  assert.deepStrictEqual([eb.source_image, eb.source_processing, eb.params.denoising_strength], ["https://x.test/a.png", "img2img", 0.3]);
  // get_image: waiting, then done
  route = (u) => reply(200, { done: false, wait_time: 12, queue_position: 3 });
  assert.deepStrictEqual(await E.run({ command: "get_image", engine: "horde", job: "job1" }), { done: false, wait: 12, queue: 3 });
  route = (u) => u.includes("/check/") ? reply(200, { done: true })
    : reply(200, { generations: [{ img: "QUJD", censored: false, model: "Juggernaut XL" }, { img: "", censored: true }] });
  r = await E.run({ command: "get_image", engine: "horde", job: "job1" });
  assert.deepStrictEqual(r, { done: true, images: ["data:image/webp;base64,QUJD"], models: ["Juggernaut XL"] });
  route = () => reply(200, { faulted: true });
  await assert.rejects(E.run({ command: "get_image", engine: "horde", job: "j" }), /failed on the worker/);
  // models, busiest first
  calls = []; route = () => reply(200, [{ name: "A", count: 1, queued: 0, eta: 3 }, { name: "B", count: 9, queued: 5, eta: 20 }]);
  r = await E.run({ command: "list_models", engine: "horde", settings: {} });
  assert.strictEqual(calls[0].url, "https://aihorde.net/api/v2/status/models?type=image");
  assert.deepStrictEqual(r.models.map((m) => m.name), ["B", "A"]);
  await assert.rejects(E.run({ command: "generate_image", engine: "nope" }), /Unknown engine/);
  // v0.6.0: paid services (the keys here are made-up stand-ins)
  const sq = { prompt: "a red fox", resolution: "512x768", negative: "blurry", seed: 5 };
  const keys = { openaiKey: "k-o", geminiKey: "k-g", grokKey: "k-x", fluxKey: "k-f", ideogramKey: "k-i", openrouterKey: "k-r", negative: "blurry" };
  const gen = (engine, extra = {}, settings = keys) => E.run({ command: "generate_image", engine, spec: sq, index: 1, settings, ...extra });
  const sent = () => JSON.parse(calls[0].opt.body);
  const sse = (...events) => { const t = events.map((e) => "data: " + JSON.stringify(e)).join("\n\n") + "\n\ndata: [DONE]\n";
    return { ...reply(200, {}, { "content-type": "text/event-stream" }), text: async () => t }; };

  for (const id of Object.keys(E.PAID_NAMES)) await assert.rejects(gen(id, {}, {}), /add your API key/);

  calls = []; route = () => sse({ type: "image_generation.completed", b64_json: "/9j/AA" });
  r = await gen("openai");
  assert.deepStrictEqual(r.images, ["data:image/jpeg;base64,/9j/AA"]);
  assert.strictEqual(calls[0].url, "https://api.openai.com/v1/images/generations");
  assert.strictEqual(calls[0].opt.headers.Authorization, "Bearer k-o");
  assert.deepStrictEqual([sent().model, sent().size, sent().stream], ["gpt-image-2.6-flare", "832x1248", true]);
  assert.strictEqual(sent().prompt, "a red fox"); // the default "no:" list is left out
  calls = []; route = () => sse({ type: "image_edit.completed", b64_json: "iVBORx" });
  r = await E.run({ command: "edit_image", engine: "openai", spec: { ...sq, negative: "hats" }, settings: keys, source: "https://x.test/a.png" });
  assert.deepStrictEqual(r.images, ["data:image/png;base64,iVBORx"]);
  assert.deepStrictEqual(sent().images, [{ image_url: "https://x.test/a.png" }]);
  assert.strictEqual(sent().prompt, "a red fox. Avoid: hats.");
  route = () => reply(429, { error: { code: "insufficient_quota", message: "quota" } });
  await assert.rejects(gen("openai"), (e) => /out of credit/.test(e.message) && !e.retryAfter);
  route = () => reply(429, {}, { "retry-after": "7" });
  await assert.rejects(gen("openai"), (e) => e.retryAfter === 7);
  route = () => reply(401, { error: { message: "bad key" } });
  await assert.rejects(gen("openai"), /key was refused/);

  calls = []; route = () => reply(200, { steps: [{ type: "model_output", content: [{ type: "image", data: "/9j/BB" }] }] });
  r = await gen("gemini");
  assert.deepStrictEqual(r.images, ["data:image/jpeg;base64,/9j/BB"]);
  assert.strictEqual(calls[0].opt.headers["x-goog-api-key"], "k-g");
  assert.deepStrictEqual([sent().model, sent().response_format.aspect_ratio, sent().response_format.image_size], ["gemini-nano-banana-2.1", "2:3", "1K"]);
  assert.deepStrictEqual(await E.run({ command: "capabilities", engine: "gemini", settings: keys }), { edit: false });

  calls = []; route = () => reply(200, { data: [{ b64_json: "/9j/CC" }] });
  await gen("grok");
  assert.strictEqual(calls[0].url, "https://api.grok.com/v1/images/generations");
  assert.deepStrictEqual([sent().model, sent().aspect_ratio, sent().response_format], ["grok-imagine-image-2.0", "2:3", "b64_json"]);
  calls = [];
  await E.run({ command: "edit_image", engine: "grok", spec: sq, settings: keys, source: "https://x.test/a.png" });
  assert.deepStrictEqual(sent().image, { url: "https://x.test/a.png", type: "image_url" });

  calls = []; route = () => reply(200, { id: "1", polling_url: "https://api.eu.bfl.ai/v1/get_result?id=1" });
  r = await gen("flux", {}, { ...keys, fluxModel: "fast" });
  assert.deepStrictEqual(r, { job: "https://api.eu.bfl.ai/v1/get_result?id=1" });
  assert.deepStrictEqual([sent().mode, sent().width, sent().height], ["fast", 832, 1248]);
  calls = []; route = (u) => u.includes("get_result") ? reply(200, { status: "Ready", result: { sample: "https://delivery-eu1.bfl.ai/a.jpg" } })
    : reply(200, new Uint8Array([9]), { "content-type": "image/jpeg" });
  r = await E.run({ command: "get_image", engine: "flux", job: "https://api.eu.bfl.ai/v1/get_result?id=1", settings: keys });
  assert.ok(r.done && r.images[0].startsWith("data:image/jpeg;base64,"));
  assert.strictEqual(calls[1].opt.headers, undefined); // the key is not sent with the download
  route = () => reply(200, { status: "Pending" });
  assert.deepStrictEqual(await E.run({ command: "get_image", engine: "flux", job: "https://api.bfl.ai/x", settings: keys }), { done: false });
  route = () => reply(200, { status: "Content Moderated" });
  await assert.rejects(E.run({ command: "get_image", engine: "flux", job: "https://api.bfl.ai/x", settings: keys }), /Content Moderated/);
  calls = [];
  await assert.rejects(E.run({ command: "get_image", engine: "flux", job: "https://bfl.ai.evil.test/x", settings: keys }), /unexpected job address/);
  assert.strictEqual(calls.length, 0);

  calls = []; route = () => reply(200, { generation_id: "g1" });
  assert.deepStrictEqual(await gen("ideogram"), { job: "g1" });
  assert.strictEqual(calls[0].url, "https://api.ideogram.ai/v2/image/generate/ideogram-4-6");
  assert.deepStrictEqual([calls[0].opt.headers["Api-Key"], sent().size, sent().seed, sent().async], ["k-i", "832x1248", 6, true]);
  route = (u) => u.includes("/generations/") ? reply(200, { status: "completed", data: [{ url: "https://ideogram.ai/api/images/ephemeral/a.png?sig=1" }] })
    : reply(200, new Uint8Array([9]), { "content-type": "image/png" });
  r = await E.run({ command: "get_image", engine: "ideogram", job: "g1", settings: keys });
  assert.ok(r.images[0].startsWith("data:image/png;base64,"));
  route = () => reply(200, { status: "completed", data: [{ url: "https://elsewhere.test/a.png" }] });
  await assert.rejects(E.run({ command: "get_image", engine: "ideogram", job: "g1", settings: keys }), /outside ideogram\.ai/);

  calls = []; route = () => reply(200, { data: [{ b64_json: "UklGRx", media_type: "image/webp" }] }, { "content-type": "application/json" });
  r = await gen("openrouter", {}, { ...keys, openrouterModel: "bytedance-seed/seedream-5-5" });
  assert.deepStrictEqual(r.images, ["data:image/webp;base64,UklGRx"]);
  assert.deepStrictEqual([sent().model, sent().aspect_ratio], ["bytedance-seed/seedream-5-5", "2:3"]);
  calls = []; route = (u, o) => JSON.parse(o.body).stream ? reply(400, { error: { message: "streaming is not supported" } })
    : reply(200, { data: [{ b64_json: "/9j/DD" }] }, { "content-type": "application/json" });
  r = await gen("openrouter");
  assert.strictEqual(calls.length, 2);
  route = () => reply(200, { data: [{ id: "a/b" }] });
  assert.deepStrictEqual((await E.run({ command: "list_models", engine: "openrouter", settings: {} })).models, [{ name: "a/b" }]);
  assert.strictEqual((await E.run({ command: "list_models", engine: "openai", settings: {} })).models[0].name, "gpt-image-2.6-flare");

  console.log("engine adapter tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
