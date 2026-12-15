import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { test } from "node:test";

const origin = process.env.SLAPLAB_ORIGIN || "http://localhost:8766";
const debuggerOrigin = process.env.SLAPLAB_CHROME || "http://localhost:9225";

test("Vietnamese default, live EN switch, offline game keys and persistence", { timeout: 30_000 }, async (t) => {
  const target = await fetch(`${debuggerOrigin}/json/new?about:blank`, { method: "PUT" });
  assert(target.ok, "Expected a Chromium instance with remote debugging enabled");
  const page = await target.json();
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  t.after(async () => {
    ws.close();
    await fetch(`${debuggerOrigin}/json/close/${page.id}`);
  });
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });

  const pending = new Map();
  const failed = [];
  const external = new Set();
  let id = 0;
  function send(method, params = {}) {
    const seq = ++id;
    return new Promise((resolve, reject) => {
      pending.set(seq, { resolve, reject });
      ws.send(JSON.stringify({ id: seq, method, params }));
    });
  }
  ws.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    const { id, result, error, method, params } = message;
    if (id) {
      const callbacks = pending.get(id);
      pending.delete(id);
      if (error) callbacks.reject(new Error(error.message));
      else callbacks.resolve(result);
    } else if (method === "Network.responseReceived" && params.response.status >= 400) {
      failed.push(`${params.response.status}: ${params.response.url}`);
    } else if (method === "Runtime.exceptionThrown") {
      failed.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
    } else if (method === "Fetch.requestPaused") {
      const url = new URL(params.request.url);
      if (["http:", "https:"].includes(url.protocol) && url.origin !== origin) {
        external.add(url.host);
        void send("Fetch.failRequest", { requestId: params.requestId, errorReason: "BlockedByClient" });
      } else {
        void send("Fetch.continueRequest", { requestId: params.requestId });
      }
    }
  });

  async function evaluate(expression) {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
    return result.value;
  }
  async function waitFor(expression) {
    for (let attempt = 0; attempt < 80; attempt++) {
      const value = await evaluate(expression);
      if (value) return value;
      await setTimeout(100);
    }
    assert.fail(`Not observed: ${expression}`);
  }
  async function press(key, code) {
    const params = { key, code, windowsVirtualKeyCode: key === " " ? 32 : key.toUpperCase().charCodeAt(0) };
    await send("Input.dispatchKeyEvent", { type: "keyDown", ...params });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...params });
  }
  async function capture(language) {
    if (!process.env.SLAPLAB_SCREENSHOTS) return;
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    await writeFile(`${process.env.SLAPLAB_SCREENSHOTS}/slaplab-${language}.png`, Buffer.from(data, "base64"));
  }
  async function toggle() {
    const { x, y } = await evaluate(`(() => {
      const r = document.querySelector('#slaplab-language').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    const params = { x, y, button: "left", clickCount: 1 };
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...params });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...params });
    assert.notEqual(await evaluate("document.activeElement.id"), "slaplab-language");
  }

  await Promise.all([send("Page.enable"), send("Runtime.enable"), send("Network.enable"), send("Fetch.enable")]);
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Storage.clearDataForOrigin", { origin, storageTypes: "local_storage,indexeddb" });
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.chatCanvasCalls = [];
    for (const name of ["fillText", "measureText"]) {
      const original = CanvasRenderingContext2D.prototype[name];
      CanvasRenderingContext2D.prototype[name] = function (value, ...args) {
        if (this.canvas.width === 512 && this.canvas.height === 512) window.chatCanvasCalls.push([name, value]);
        return original.call(this, value, ...args);
      };
    }
  ` });
  await send("Page.navigate", { url: `${origin}/` });
  await waitFor("document.querySelector('#app canvas')?.getContext('webgl2') && document.querySelector('[aria-label=\"Thử thách ngày\"]')");
  await waitFor(`(() => {
    const stage = document.querySelector('#app canvas');
    const probe = document.createElement('canvas');
    probe.width = probe.height = 16;
    const ctx = probe.getContext('2d');
    ctx.drawImage(stage, 0, 0, 16, 16);
    const data = ctx.getImageData(6, 4, 4, 6).data;
    return data.some((value, index) => index % 4 === 0 && value > data[index + 1] + 18);
  })()`);
  assert.equal(await evaluate("document.documentElement.lang"), "vi");
  assert.equal(await evaluate("document.querySelector('#slaplab-signature').innerText"), "Bản sao bởi Hiep Pham");
  await capture("vn");

  await press("d", "KeyD");
  await waitFor("document.body.innerText.includes('Bắt đầu thử thách hôm nay')");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await waitFor("!document.body.innerText.includes('Bắt đầu thử thách hôm nay')");

  await evaluate("window.gameCanvas = document.querySelector('#app canvas')");
  await toggle();
  await waitFor("document.documentElement.lang === 'en' && document.querySelector('[aria-label=\"Daily Challenge\"]')");
  assert.equal(await evaluate("window.gameCanvas === document.querySelector('#app canvas')"), true);
  assert.equal(await evaluate("localStorage.getItem('slaplab-language')"), "en");
  assert.equal(await evaluate("document.querySelector('#slaplab-signature').innerText"), "Copy by Hiep Pham");
  await capture("en");
  await press(" ", "Space");
  await waitFor("/Slaps\\s+[1-9]\\d*/.test(document.querySelector('section[aria-label=Score]').innerText)");
  await evaluate(`(() => {
    const controls = document.querySelector('[aria-label="Sound and sharing"]');
    [...controls.querySelectorAll("button")].at(-1).click();
  })()`);
  await waitFor("document.querySelector('img[alt=\"Slap Card\"]')?.complete");
  assert(await evaluate(`(() => {
    const modal = document.querySelector('button[aria-label="Close share modal"]').parentElement.parentElement;
    const buttons = [...modal.querySelectorAll("button")];
    return ["Card", "Roast", "Challenge Link", "Share"].every(label =>
      buttons.some(button => button.textContent.trim().endsWith(label))
    ) && !buttons.some(button => /download|copy image|export|clip|^post/i.test(button.textContent.trim()))
      && !modal.querySelector("a[download], video");
  })()`));
  assert(await evaluate(`["#app canvas", 'img[alt="Slap Card"]'].every(selector =>
    ["contextmenu", "dragstart"].every(type =>
      !document.querySelector(selector).dispatchEvent(new Event(type, { bubbles: true, cancelable: true }))
    )
  )`));
  await evaluate(`(() => {
    window.sharedPayloads = [];
    window.copiedLinks = [];
    Object.defineProperty(navigator, "share", { value: async payload => window.sharedPayloads.push(payload) });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async url => window.copiedLinks.push(url) } });
    const modal = document.querySelector('button[aria-label="Close share modal"]').parentElement.parentElement;
    const buttons = modal.querySelectorAll("button");
    [...buttons].find(button => button.textContent.trim() === "Challenge Link").click();
    [...buttons].find(button => button.textContent.trim() === "Share").click();
    [...buttons].find(button => button.textContent.trim() === "Roast").click();
  })()`);
  await waitFor("document.querySelector('#roast-to')");
  assert.deepEqual(await evaluate(`[...document.querySelector('button[aria-label="Close share modal"]')
    .parentElement.parentElement.querySelectorAll("button")].map(button => button.textContent.trim()).filter(Boolean)`),
  ["Card", "Roast", "Copy Roast Link"]);
  assert.equal(await evaluate(`!!document.querySelector('a[href*="x.com/"], a[href*="twitter.com/"], a[href*="t.co/"], meta[name^="twitter:"]')`), false);
  await evaluate(`[...document.querySelectorAll("button")].find(button => button.textContent.trim() === "Copy Roast Link").click()`);
  const { shared, copied } = await evaluate("({ shared: sharedPayloads, copied: copiedLinks })");
  assert.equal(copied.length, 2);
  assert.equal(shared.length, 1);
  assert.equal(shared[0].url, copied[0]);
  assert.equal("files" in shared[0], false);
  assert.equal(new URL(copied[1]).searchParams.get("to"), "Friend");
  await evaluate(`localStorage.setItem("slaplab_daily_v1", JSON.stringify({
    dateKey: new Date().toISOString().slice(0, 10), passed: true,
    scoreLabel: "100 MPH", attempts: 1, streak: 0, emojiStrip: "👏"
  }))`);
  await send("Page.reload", { ignoreCache: true });
  await waitFor("document.documentElement.lang === 'en' && document.querySelector('[aria-label=\"Daily Challenge\"]')");
  await press("d", "KeyD");
  await waitFor("document.body.innerText.includes('Copy Daily Scorecard')");
  assert.equal(await evaluate("document.body.innerText.includes('Post Result')"), false);
  await evaluate(`(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async score => { window.dailyScore = score; } } });
    [...document.querySelectorAll("button")].find(button => button.textContent.trim() === "Copy Daily Scorecard").click();
  })()`);
  assert.match(await waitFor("window.dailyScore"), /100 MPH/);
  await press("Escape", "Escape");
  await toggle();
  await waitFor("document.body.innerText.includes('Số cú tát')");
  assert.equal(await evaluate("localStorage.getItem('slaplab-language')"), "vi");

  await evaluate(`document.querySelector('button[aria-label="Mọi đạo cụ"]').click()`);
  await waitFor(`[...document.querySelectorAll('button')].some(b => b.textContent.includes('Đạo cụ tự tạo'))`);
  await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Đạo cụ tự tạo')).click()`);
  await waitFor("document.querySelector('#prop-text')");
  await evaluate(`(() => {
    const input = document.querySelector('#prop-text');
    input.value = 'Daily Challenge';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await waitFor(`window.chatCanvasCalls.some(([name, value]) => name === 'fillText' && value === 'Daily Challenge')`);
  assert(await evaluate(`window.chatCanvasCalls.some(([name, value]) => name === 'measureText' && value === 'Daily Challenge')`));
  assert.equal(await evaluate(`window.chatCanvasCalls.some(([, value]) => value === 'Thử thách ngày')`), false);
  assert.deepEqual([...external], []);
  assert.deepEqual(failed, []);
});
