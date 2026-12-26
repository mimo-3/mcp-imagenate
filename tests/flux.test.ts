import assert from "node:assert/strict";
import { it, type TestContext } from "node:test";
import { createFluxProvider } from "../src/providers/flux.js";

const pollUrl = "https://api.eu1.bfl.ai/v1/get_result?id=123";
const imageUrl = "https://bflstore.blob.core.windows.net/images/sample.png";
const submitted = () => Response.json({ polling_url: pollUrl });
const ready = (sample = imageUrl) => Response.json({ status: "Ready", result: { sample } });

function generate() {
  return createFluxProvider("test-key").generate({
    prompt: "a cat",
    modelId: "max",
    resolution: "1K",
    aspectRatio: "1:1",
    mode: "image",
    background: "auto",
    thinking: "auto",
  });
}

function mockFetch(t: TestContext, ...responses: Response[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string | URL, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    const response = responses.shift();
    assert.ok(response, "unexpected request");
    return response;
  });
  return calls;
}

it("bounds the full FLUX request and only authenticates submission and polling", async (t) => {
  const calls = mockFetch(t, submitted(), ready(), new Response("image"));
  const result = await generate();
  assert.deepEqual(result.images, [Buffer.from("image")]);
  assert.deepEqual(calls.map((c) => c.url), ["https://api.bfl.ai/v1/flux-2-max", pollUrl, imageUrl]);
  const signal = calls[0].init.signal;
  assert.ok(signal instanceof AbortSignal);
  for (const { init } of calls) {
    assert.equal(init.redirect, "error");
    assert.equal(init.signal, signal);
  }
  assert.deepEqual(calls.map((c) => new Headers(c.init.headers).get("x-key")), [
    "test-key", "test-key", null,
  ]);
});

for (const url of [imageUrl, "https://api.bfl.ai:8443/poll", "http://api.bfl.ai/poll"]) {
  it(`rejects a non-API polling destination before sending credentials: ${url}`, async (t) => {
    const calls = mockFetch(t, Response.json({ polling_url: url }));
    await assert.rejects(generate(), /polling URL/);
    assert.equal(calls.length, 1);
  });
}

it("checks the download URL separately", async (t) => {
  const calls = mockFetch(t, submitted(), ready("https://example.org/result"));
  await assert.rejects(generate(), /image download URL/);
  assert.equal(calls.length, 2);
});

it("reports a missing sample without trying to download it", async (t) => {
  const calls = mockFetch(t, submitted(), Response.json({ status: "Ready" }));
  await assert.rejects(generate(), /image download URL/);
  assert.equal(calls.length, 2);
});

it("does not echo response bodies into tool errors", async (t) => {
  mockFetch(t, new Response("private detail", { status: 403 }));
  await assert.rejects(generate(), { message: "FLUX submit failed: 403" });
});

it("does not echo polling details into tool errors", async (t) => {
  mockFetch(t, submitted(), Response.json({ status: "Error", error: "private detail" }));
  await assert.rejects(generate(), { message: "FLUX generation failed" });
});

it("keeps malformed response text out of JSON errors", async (t) => {
  mockFetch(t, new Response("private detail"));
  await assert.rejects(generate(), { message: "Invalid JSON received from FLUX API" });
});

for (const status of [true, "  "]) {
  it(`stops on an invalid polling status: ${JSON.stringify(status)}`, async (t) => {
    const calls = mockFetch(t, submitted(), Response.json({ status }));
    await assert.rejects(generate(), /Invalid FLUX polling status/);
    assert.equal(calls.length, 2);
  });
}

for (const status of ["Task not found", "Request Moderated", "Content Moderated", "No Card Generated"]) {
  it(`stops polling after a terminal FLUX result: ${status}`, async (t) => {
    const calls = mockFetch(t, submitted(), Response.json({ status, error: "private detail" }));
    await assert.rejects(generate(), { message: `FLUX generation failed: ${status}` });
    assert.equal(calls.length, 2);
  });
}

it("still polls while FLUX is generating", async (t) => {
  const calls = mockFetch(t, submitted(), Response.json({ status: "Generating" }), ready(), new Response("image"));
  assert.deepEqual((await generate()).images, [Buffer.from("image")]);
  assert.equal(calls.length, 4);
});
