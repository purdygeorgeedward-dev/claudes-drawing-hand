// v0.5.0: one interface for every image engine. Each engine is an adapter with the same four commands:
//   generateImage(req)  start drawing; answers { images } when done at once, or { job } to check on later
//   getImage(job)       check a job; answers { done, wait, queue } and, once done, { images }
//   editImage(req)      like generateImage, but req.source is a picture (https link) to start from
//   listModels(settings) the models the engine offers right now: [{ name, count?, queued?, eta? }]
// plus `can(settings)`, which says what it can do with the current settings: { edit: bool }.
// req = { spec, index, settings }; spec comes from parse.js (prompt, resolution, negative, seed, guidance, count, ...).
// Perchance is drawn in a frame on the chat page, not here, so it has no adapter in this file; content.js treats
// the name "perchance" as the last stop of every fallback chain.
(function (root) {
  // const VERSION = "0.5.1";
  const VERSION = "0.6.0";
  const AGENT = "claude-drawing-hand:" + VERSION + ":github.com/purdygeorgeedward-dev/claudes-drawing-hand";

  function toDataUrl(buf, type) {
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return "data:" + (type || "image/jpeg") + ";base64," + btoa(bin);
  }
  function size(spec) {
    const [w, h] = (spec.resolution || "512x512").split("x").map(Number);
    return { w: w || 512, h: h || 512 };
  }
  // An error that tells the chat page to wait and ask again (rate limits).
  function retryLater(engine, seconds, why) {
    const e = new Error(engine + ": " + why);
    e.retryAfter = Math.max(1, Math.min(300, seconds || 30));
    return e;
  }

  // ---------------------------------------------------------------- Pollinations
  // Checked 2026-11-22 against github.com/pollinations/pollinations APIDOCS.md:
  //  - With a key: GET https://gen.pollinations.ai/image/{prompt}?model&width&height&seed&image, "Authorization: Bearer <key>".
  //    Models (no key needed): GET https://gen.pollinations.ai/image/models. Reference/edit picture: image=<url>.
  //  - Without a key: the older keyless address image.pollinations.ai/prompt/{prompt} still draws with one model,
  //    a logo, at most 768px, one request at a time per IP (HTTP 402/429 with Retry-After when too quick).
  const POLLI_GEN = "https://gen.pollinations.ai";
  const POLLI_FREE = "https://image.pollinations.ai/prompt/";
  const pollinations = {
    id: "pollinations",
    name: "Pollinations",
    can(settings) { return { edit: !!(settings && settings.pollinationsKey) }; },
    async generateImage(req) { return this._draw(req, null); },
    async editImage(req) {
      if (!this.can(req.settings).edit) throw new Error("Pollinations: editing a picture needs a Pollinations key (settings)");
      return this._draw(req, req.source);
    },
    async _draw({ spec, index, settings }, source) {
      const key = settings.pollinationsKey;
      let { w, h } = size(spec);
      const seed = spec.seed != null ? spec.seed + (index || 0) : Math.floor(Math.random() * 2147483647);
      const q = new URLSearchParams({ width: w, height: h, seed });
      const headers = {};
      let url;
      if (key) {
        if (settings.pollinationsModel) q.set("model", settings.pollinationsModel);
        if (source) q.set("image", source);
        headers.Authorization = "Bearer " + key;
        url = POLLI_GEN + "/image/" + encodeURIComponent(spec.prompt) + "?" + q;
      } else {
        const scale = Math.min(1, 768 / Math.max(w, h));
        q.set("width", Math.round(w * scale)); q.set("height", Math.round(h * scale));
        if (spec.negative) q.set("negative_prompt", spec.negative);
        url = POLLI_FREE + encodeURIComponent(spec.prompt) + "?" + q;
      }
      const r = await fetch(url, { headers });
      if (r.status === 402 || r.status === 429) {
        throw retryLater("Pollinations", Number(r.headers.get("retry-after")) || 45,
          key ? "out of credit or too many requests (" + r.status + ")" : "free use allows one image at a time; waiting");
      }
      if (r.status === 401 || r.status === 403) throw new Error("Pollinations: the key was refused (" + r.status + ")");
      if (!r.ok) throw new Error("Pollinations: " + r.status + " " + (await r.text()).slice(0, 160));
      const type = (r.headers.get("content-type") || "image/jpeg").split(";")[0];
      if (!type.startsWith("image/")) throw new Error("Pollinations sent no image (" + type + ")");
      return { images: [toDataUrl(await r.arrayBuffer(), type)] };
    },
    async getImage() { throw new Error("Pollinations: images come back at once; there is no job to check"); },
    async listModels() {
      const r = await fetch(POLLI_GEN + "/image/models");
      if (!r.ok) throw new Error("Pollinations: models list " + r.status);
      const d = await r.json();
      const list = Array.isArray(d) ? d : d.data || d.models || [];
      return list.map((m) => (typeof m === "string" ? { name: m } : { name: m.name || m.id, description: m.description }))
        .filter((m) => m.name);
    },
  };

  // ---------------------------------------------------------------- AI Horde
  // Checked 2026-11-22 against the horde-sdk docs (which mirror the v2 API):
  //  POST /v2/generate/async { prompt, params{width,height (multiples of 64), steps, n (1-20), seed (string),
  //    cfg_scale (0-10), sampler_name, denoising_strength (0-1)}, models[], nsfw, censor_nsfw, r2, shared,
  //    source_image (public URL or base64), source_processing ("img2img") } -> 202 { id, kudos }
  //  GET /v2/generate/check/{id} -> { done, faulted, is_possible, wait_time, queue_position, finished, ... }
  //  GET /v2/generate/status/{id} -> { generations[{ img (base64 webp, or a link when r2), seed, censored, model }] }
  //  GET /v2/status/models?type=image -> [{ name, count, queued, jobs, eta, performance, type }]
  //  Headers: apikey (anonymous: 0000000000), Client-Agent "name:version:contact".
  const HORDE = "https://aihorde.net/api/v2/";
  function hordeHeaders(settings) {
    return { "Content-Type": "application/json", apikey: (settings && settings.hordeKey) || "0000000000", "Client-Agent": AGENT };
  }
  // Checked 2026-11-22 against the Horde's model reference (github.com/Haidra-Org/AI-Horde-image-model-reference):
  // these names exist and are SDXL ("stable_diffusion_xl").
  const HORDE_DEFAULT_MODELS = ["AlbedoBase XL (SDXL)", "AlbedoBase XL 3.1", "Juggernaut XL", "SDXL 1.0"];
  // Settings per model family. side = long edge in pixels; cfg null = use the tag's guidance (default 7).
  const HORDE_FAMILIES = {
    sdxl: { side: 1024, steps: 30, sampler: "k_euler_a", karras: true, cfg: null },
    sd1: { side: 768, steps: 30, sampler: "k_euler_a", karras: true, cfg: null },
    flux: { side: 1024, steps: 4, sampler: "k_euler", karras: false, cfg: 1 },
    cascade: { side: 1024, steps: 20, sampler: "k_euler_a", karras: false, cfg: 4 },
  };
  function hordeFamily(name) {
    if (/flux/i.test(name)) return "flux";
    if (/cascade/i.test(name)) return "cascade";
    if (/xl|pony|illustrious/i.test(name)) return "sdxl";
    return "sd1";
  }
  async function hordeJson(r) {
    const d = await r.json().catch(() => ({}));
    if (r.status === 429) throw retryLater("AI Horde", 10, "too many requests; waiting");
    if (!r.ok) throw new Error("AI Horde: " + (d.message || r.status));
    return d;
  }
  const horde = {
    id: "horde",
    name: "AI Horde",
    can() { return { edit: true }; },
    async generateImage(req) { return this._start(req, null); },
    async editImage(req) { return this._start(req, req.source); },
    async _start({ spec, settings, want }, source) {
      // v0.5.1: with no models named, AI Horde gave the job to any worker, including Flux and Stable Cascade
      // models that need very different settings (George got a red streak). Now an SDXL list is the default,
      // and steps, guidance, sampler and size follow the model family.
      const models = (settings.hordeModels || "").split(",").map((s) => s.trim()).filter(Boolean);
      const use = models.length ? models : HORDE_DEFAULT_MODELS;
      const fam = HORDE_FAMILIES[hordeFamily(use[0])];
      const { w, h } = size(spec);
      const scale = fam.side / Math.max(w, h);
      const params = {
        width: Math.max(64, Math.round(w * scale / 64) * 64), height: Math.max(64, Math.round(h * scale / 64) * 64),
        n: Math.min(20, Math.max(1, want || spec.count || 1)),
        steps: fam.steps, sampler_name: fam.sampler, karras: fam.karras,
        cfg_scale: fam.cfg != null ? fam.cfg : Math.min(10, spec.guidance != null ? spec.guidance : 7),
      };
      if (spec.seed != null) params.seed = String(spec.seed);
      const body = {
        prompt: spec.prompt + (spec.negative ? " ### " + spec.negative : ""),
        params, nsfw: false, censor_nsfw: true, r2: false, shared: false,
      };
      if (source) {
        body.source_image = source;
        body.source_processing = "img2img";
        params.denoising_strength = spec.strength != null ? spec.strength : 0.6;
      }
      body.models = use;
      const d = await hordeJson(await fetch(HORDE + "generate/async", { method: "POST", headers: hordeHeaders(settings), body: JSON.stringify(body) }));
      if (!d.id) throw new Error("AI Horde: no job id came back");
      return { job: d.id };
    },
    async getImage({ job }) {
      const c = await hordeJson(await fetch(HORDE + "generate/check/" + encodeURIComponent(job), { headers: { "Client-Agent": AGENT } }));
      if (c.faulted) throw new Error("AI Horde: the job failed on the worker");
      if (c.is_possible === false) throw new Error("AI Horde: no worker can make this (try another model or size)");
      if (!c.done) return { done: false, wait: c.wait_time, queue: c.queue_position };
      const d = await hordeJson(await fetch(HORDE + "generate/status/" + encodeURIComponent(job), { headers: { "Client-Agent": AGENT } }));
      const images = [], used = [];
      for (const g of d.generations || []) {
        if (!g.img || g.censored) continue;
        if (g.model && !used.includes(g.model)) used.push(g.model);
        if (/^https:\/\//.test(g.img)) {
          const ir = await fetch(g.img);
          images.push(toDataUrl(await ir.arrayBuffer(), (ir.headers.get("content-type") || "image/webp").split(";")[0]));
        } else images.push("data:image/webp;base64," + g.img);
      }
      if (!images.length) throw new Error("AI Horde: the job finished without images (it may have been filtered)");
      return { done: true, images, models: used };
    },
    async listModels() {
      const list = await hordeJson(await fetch(HORDE + "status/models?type=image", { headers: { "Client-Agent": AGENT } }));
      return (Array.isArray(list) ? list : [])
        .map((m) => ({ name: m.name, count: m.count, queued: m.queued, eta: m.eta }))
        .filter((m) => m.name)
        .sort((a, b) => (b.count || 0) - (a.count || 0));
    },
  };

  // ---------------------------------------------------------------- Paid services (v0.6.0)
  // Request shapes checked 2026-12-29 against each service's own documentation. Every one needs the user's own
  // API key (kept in this browser only) and bills that account per picture; chat subscriptions do not count.
  // None of them has been run with a real key yet.
  const PAID_NAMES = { openai: "OpenAI", gemini: "Gemini", grok: "Grok", flux: "FLUX", ideogram: "Ideogram", openrouter: "OpenRouter" };
  // The model each service uses when its box in settings is empty (first), and the others "Show models" offers.
  const MODELS = {
    openai: ["gpt-image-2.6-flare", "gpt-image-2.6-sunburst"],
    gemini: ["gemini-nano-banana-2.1", "gemini-nano-banana-3", "gemini-3.1-flash-lite-image", "gemini-3-pro-image"],
    grok: ["grok-imagine-image-2.0"],
    flux: ["quality", "fast"],
    ideogram: ["ideogram-4-6", "ideogram-4-5"],
    openrouter: ["google/gemini-nano-banana-2.1"], // "Show models" asks OpenRouter for its live list
  };
  const modelOf = (id, settings) => String((settings && settings[id + "Model"]) || "").trim() || MODELS[id][0];

  function keyOf(id, settings) {
    const key = String((settings && settings[id + "Key"]) || "").trim();
    if (!key) throw new Error(PAID_NAMES[id] + ": add your API key in the extension settings");
    return key;
  }
  // About one megapixel in the tag's shape, sides in multiples of 32, no longer than 3:1.
  function fit(spec) {
    const { w, h } = size(spec);
    const r = Math.min(3, Math.max(1 / 3, w / h));
    const snap = (v) => Math.round(v / 32) * 32;
    let a = snap(Math.sqrt(1048576 * r)), b = snap(Math.sqrt(1048576 / r));
    if (a > b * 3) a = b * 3;
    if (b > a * 3) b = a * 3;
    return { w: a, h: b };
  }
  const RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"];
  function ratio(spec) {
    const { w, h } = size(spec);
    const off = (name) => { const [a, b] = name.split(":").map(Number); return Math.abs(Math.log((w / h) / (a / b))); };
    return RATIOS.reduce((best, n) => (off(n) < off(best) ? n : best));
  }
  // These models take plain sentences and have no negative-prompt field. A tag's own "no:" is added to the
  // prompt; the default list from settings ("blurry, low quality, text") is left out.
  function words(spec, settings) {
    const own = spec.negative && spec.negative !== (settings && settings.negative);
    return own ? spec.prompt + ". Avoid: " + spec.negative + "." : spec.prompt;
  }
  function dataUrlFrom(b64, type) {
    const guess = b64.startsWith("iVBOR") ? "image/png" : b64.startsWith("UklGR") ? "image/webp" : "image/jpeg";
    return "data:" + (type || guess) + ";base64," + b64;
  }
  const errorText = (d) => (d && ((d.error && (d.error.message || d.error)) || d.detail || d.message)) || "";
  async function refuse(id, r) {
    const name = PAID_NAMES[id];
    let d = null;
    try { d = await r.json(); } catch (e) {}
    const said = String(typeof errorText(d) === "string" ? errorText(d) : JSON.stringify(errorText(d))).slice(0, 200);
    if (r.status === 402 || (d && d.error && d.error.code === "insufficient_quota")) throw new Error(name + ": the account is out of credit" + (said ? ". " + said : ""));
    if (r.status === 429) throw retryLater(name, Number(r.headers.get("retry-after")) || 30, "too many requests; waiting");
    if (r.status === 401 || r.status === 403) throw new Error(name + ": the key was refused (" + r.status + "). " + said);
    throw new Error(name + ": " + r.status + " " + said);
  }
  async function json(id, url, opt) {
    const r = await fetch(url, opt);
    if (!r.ok) await refuse(id, r);
    return r.json();
  }
  const post = (headers, body) => ({ method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  const bearer = (key) => ({ Authorization: "Bearer " + key });

  // OpenAI and OpenRouter can answer as a stream: the answer starts at once, which matters because Chrome stops an
  // extension's background worker if a request gets no response for 30 seconds. Returns the finished picture.
  async function picture(id, r) {
    const name = PAID_NAMES[id];
    if (!r.ok) await refuse(id, r);
    if (!(r.headers.get("content-type") || "").includes("text/event-stream")) {
      const d = await r.json();
      const g = d.data && d.data[0];
      if (!g || !g.b64_json) throw new Error(name + " sent no image. " + errorText(d));
      return dataUrlFrom(g.b64_json, g.media_type);
    }
    for (const line of (await r.text()).split("\n")) {
      if (!line.startsWith("data:")) continue;
      let d;
      try { d = JSON.parse(line.slice(5)); } catch (e) { continue; } // "[DONE]"
      if (d.type === "error" || d.error) throw new Error(name + ": " + (errorText(d) || "the drawing failed"));
      if (/\.completed$/.test(d.type) && d.b64_json) return dataUrlFrom(d.b64_json, d.media_type);
    }
    throw new Error(name + " sent no image");
  }
  // FLUX and Ideogram answer with a link that expires; fetch the picture at once, only from their own sites.
  async function download(id, url, site) {
    let host = "";
    try { const u = new URL(url); if (u.protocol === "https:") host = u.hostname; } catch (e) {}
    if (host !== site && !host.endsWith("." + site)) throw new Error(PAID_NAMES[id] + " sent a picture link outside " + site);
    const r = await fetch(url);
    if (!r.ok) throw new Error(PAID_NAMES[id] + ": couldn't download the picture (" + r.status + ")");
    const type = (r.headers.get("content-type") || "image/jpeg").split(";")[0];
    if (!type.startsWith("image/")) throw new Error(PAID_NAMES[id] + " sent no image (" + type + ")");
    return toDataUrl(await r.arrayBuffer(), type);
  }

  // One adapter from the few things that differ. draw(req, source) answers { images } or { job }.
  function paidAdapter(id, edits, draw, check) {
    return {
      id,
      name: PAID_NAMES[id],
      can() { return { edit: edits }; },
      async generateImage(req) { return draw(req, null, keyOf(id, req.settings)); },
      async editImage(req) {
        if (!edits) throw new Error(PAID_NAMES[id] + " can't edit a picture from a link here");
        return draw(req, req.source, keyOf(id, req.settings));
      },
      async getImage(req) {
        if (!check) throw new Error(PAID_NAMES[id] + ": images come back at once; there is no job to check");
        return check(req.job, keyOf(id, req.settings));
      },
      async listModels() { return MODELS[id].map((name) => ({ name })); },
    };
  }

  // OpenAI: developers.openai.com/api/reference (images: generate, edit, streaming events).
  const openai = paidAdapter("openai", true, async ({ spec, settings }, source, key) => {
    const { w, h } = fit(spec);
    const body = { model: modelOf("openai", settings), prompt: words(spec, settings), size: w + "x" + h,
      quality: "medium", output_format: "jpeg", stream: true };
    if (source) body.images = [{ image_url: source }];
    const r = await fetch("https://api.openai.com/v1/images/" + (source ? "edits" : "generations"), post(bearer(key), body));
    return { images: [await picture("openai", r)] };
  });

  // Google Gemini (Nano Banana): ai.google.dev, Interactions API.
  const gemini = paidAdapter("gemini", false, async ({ spec, settings }, source, key) => {
    const d = await json("gemini", "https://generativelanguage.googleapis.com/v1beta/interactions", post({ "x-goog-api-key": key }, {
      model: modelOf("gemini", settings), input: words(spec, settings),
      response_format: { type: "image", mime_type: "image/jpeg", aspect_ratio: ratio(spec), image_size: "1K" },
    }));
    const parts = [].concat(...(d.steps || []).filter((s) => s.type === "model_output").map((s) => s.content || []));
    const img = parts.filter((p) => p.type === "image" && p.data).pop() || d.output_image;
    if (!img || !img.data) throw new Error("Gemini sent no image (it may have refused the prompt)");
    return { images: [dataUrlFrom(img.data, img.mime_type)] };
  });

  // Grok Imagine: docs.grok.com (images: generation, editing).
  const grok = paidAdapter("grok", true, async ({ spec, settings }, source, key) => {
    const body = { model: modelOf("grok", settings), prompt: words(spec, settings), response_format: "b64_json" };
    if (source) body.image = { url: source, type: "image_url" };
    else { body.aspect_ratio = ratio(spec); body.resolution = "1k"; }
    const d = await json("grok", "https://api.grok.com/v1/images/" + (source ? "edits" : "generations"), post(bearer(key), body));
    const g = d.data && d.data[0];
    if (!g || !g.b64_json) throw new Error("Grok sent no image");
    return { images: [dataUrlFrom(g.b64_json, g.mime_type)] };
  });

  // FLUX from Black Forest Labs: docs.bfl.ai (FLUX 3.1 Image; get result). A job, then a link.
  const flux = paidAdapter("flux", true, async ({ spec, settings }, source, key) => {
    const { w, h } = fit(spec);
    const body = { prompt: words(spec, settings), mode: modelOf("flux", settings) === "fast" ? "fast" : "quality",
      width: w, height: h, output_format: "jpeg" };
    if (source) body.images = [source];
    const d = await json("flux", "https://api.bfl.ai/v1/flux-3.1-image", post({ "x-key": key }, body));
    if (!d.polling_url) throw new Error("FLUX: no job came back");
    return { job: d.polling_url };
  }, async (job, key) => {
    // The key only ever goes to Black Forest Labs.
    if (!/^https:\/\/([a-z0-9-]+\.)*bfl\.ai\//i.test(job)) throw new Error("FLUX: unexpected job address");
    const d = await json("flux", job, { headers: { "x-key": key } });
    if (d.status === "Ready") return { done: true, images: [await download("flux", d.result && d.result.sample, "bfl.ai")] };
    if (/^(Error|Failed|Request Moderated|Content Moderated|Task not found|No Card Generated)$/.test(d.status))
      throw new Error("FLUX: " + d.status);
    return { done: false };
  });

  // Ideogram: developer.ideogram.ai (Generate with Ideogram 4.6; poll a generation). A job, then a link.
  const ideogram = paidAdapter("ideogram", false, async ({ spec, settings, index }, source, key) => {
    const { w, h } = fit(spec);
    const body = { prompt: words(spec, settings), size: w + "x" + h, quality: "medium", async: true };
    if (spec.seed != null && spec.seed >= 0) body.seed = spec.seed + (index || 0);
    const d = await json("ideogram", "https://api.ideogram.ai/v2/image/generate/" + encodeURIComponent(modelOf("ideogram", settings)),
      post({ "Api-Key": key }, body));
    if (!d.generation_id) throw new Error("Ideogram: no job came back");
    return { job: d.generation_id };
  }, async (job, key) => {
    const d = await json("ideogram", "https://api.ideogram.ai/v2/generations/" + encodeURIComponent(job), { headers: { "Api-Key": key } });
    if (d.status === "failed") throw new Error("Ideogram: " + (d.failure_reason || "the drawing failed"));
    if (d.status !== "completed") return { done: false };
    const g = d.data && d.data[0];
    if (!g || !g.url) throw new Error("Ideogram: no picture (it may not have passed the safety check)");
    return { done: true, images: [await download("ideogram", g.url, "ideogram.ai")] };
  });

  // OpenRouter: one key for many makers' image models (openrouter.ai/docs, Image Generation).
  const openrouter = paidAdapter("openrouter", true, async ({ spec, settings }, source, key) => {
    const body = { model: modelOf("openrouter", settings), prompt: words(spec, settings), aspect_ratio: ratio(spec), stream: true };
    if (source) body.input_references = [{ type: "image_url", image_url: { url: source } }];
    const url = "https://openrouter.ai/api/v1/images";
    try {
      return { images: [await picture("openrouter", await fetch(url, post(bearer(key), body)))] };
    } catch (e) {
      // Not every model can stream; ask once more the plain way (a refused request is not billed).
      if (!/: 400 .*stream/i.test(e.message)) throw e;
      delete body.stream;
      return { images: [await picture("openrouter", await fetch(url, post(bearer(key), body)))] };
    }
  });
  openrouter.listModels = async () => {
    const d = await json("openrouter", "https://openrouter.ai/api/v1/images/models", {});
    return (d.data || []).map((m) => ({ name: m.id })).filter((m) => m.name);
  };

  // const ADAPTERS = { pollinations, horde };
  const ADAPTERS = { pollinations, horde, openai, gemini, grok, flux, ideogram, openrouter };

  // The one entry point the background worker calls: { command, engine, ... } -> answer.
  async function run(msg) {
    const a = ADAPTERS[msg.engine];
    if (!a) throw new Error("Unknown engine: " + msg.engine);
    const settings = msg.settings || {};
    switch (msg.command) {
      case "generate_image": return a.generateImage({ spec: msg.spec, index: msg.index, want: msg.want, settings });
      case "edit_image": return a.editImage({ spec: msg.spec, index: msg.index, want: msg.want, settings, source: msg.source });
      case "get_image": return a.getImage({ job: msg.job, settings });
      case "list_models": return { models: await a.listModels(settings) };
      case "capabilities": return a.can(settings);
      default: throw new Error("Unknown command: " + msg.command);
    }
  }

  // const api = { VERSION, ADAPTERS, run };
  const api = { VERSION, ADAPTERS, PAID_NAMES, run };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ClaudePerchanceEngines = api;
})(typeof self !== "undefined" ? self : this);
