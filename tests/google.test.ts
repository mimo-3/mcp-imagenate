import { afterEach, it } from "node:test";
import assert from "node:assert/strict";
import type { Content, GenerationConfig } from "@google/genai";
import { createGoogleProvider } from "../src/providers/google.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

it("preserves generateContent image inputs and settings", async () => {
  const calls: Array<{ contents: Content[]; generationConfig: GenerationConfig }> = [];
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    calls.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [
      { inlineData: { data: Buffer.from("deps-image").toString("base64"), mimeType: "image/png" } },
      { text: " a cat " },
    ] } }] }), { headers: { "content-type": "application/json" } });
  }) as typeof fetch;

  const result = await createGoogleProvider("deps-test-key").generate({
    prompt: "a cat", modelId: "gemini-3.1-flash-image-preview",
    resolution: "2K", aspectRatio: "16:9", mode: "image_and_text", thinking: "none", background: "auto",
    inputImages: [Buffer.from("deps-input")], inputImageMimeTypes: ["image/jpeg"],
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].contents[0].parts, [
    { inlineData: { mimeType: "image/jpeg", data: Buffer.from("deps-input").toString("base64") } },
    { text: "a cat" },
  ]);
  assert.deepEqual(calls[0].generationConfig, {
    responseModalities: ["TEXT", "IMAGE"],
    imageConfig: { imageSize: "2K", aspectRatio: "16:9" },
    thinkingConfig: { thinkingBudget: 0 },
  });
  assert.deepEqual(result.images, [Buffer.from("deps-image")]);
  assert.equal(result.mimeType, "image/png");
  assert.equal(result.description, "a cat");
});

it("sends native background only for NB3 and preserves JPEG responses", async () => {
  const calls: Array<{ generationConfig: { imageConfig: Record<string, unknown> } }> = [];
  const urls: string[] = [];
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    urls.push(String(_url));
    calls.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [
      { inlineData: { data: Buffer.from("jpeg").toString("base64"), mimeType: "image/jpeg" } },
    ] } }] }), { headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const provider = createGoogleProvider("test-key");
  for (const [modelId, background] of [
    ["gemini-nano-banana-3", "transparent"],
    ["gemini-nano-banana-3", "opaque"],
    ["gemini-nano-banana-3", "auto"],
    ["gemini-3.1-flash-image-preview", "opaque"],
  ] as const) {
    const result = await provider.generate({ prompt: "cat", modelId, resolution: "1K", aspectRatio: "1:1", mode: "image", thinking: "auto", background });
    assert.equal(result.mimeType, "image/jpeg");
  }
  assert.deepEqual(calls.map((call) => call.generationConfig.imageConfig.background), ["TRANSPARENT", "OPAQUE", undefined, undefined]);
  assert.ok(urls.every((url) => new URL(url).pathname.startsWith("/v1beta/")));
});
