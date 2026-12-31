import { it } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

it("publishes Zod tool schemas and validates inputs through MCP", { timeout: 10_000 }, async () => {
  const client = new Client({ name: "deps-compat-test", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("../src/index.js", import.meta.url))],
    // Fake keys enable both image and video generation without inheriting real credentials.
    env: { GEMINI_API_KEY: "deps-test-key", OPENAI_API_KEY: "deps-test-key" },
    stderr: "pipe",
  });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name).sort(), [
      "generate_image", "generate_video", "list_models",
    ]);
    for (const tool of tools) {
      assert.equal(tool.inputSchema.type, "object");
      if (tool.name === "list_models") {
        assert.equal(tool.annotations?.readOnlyHint, true);
        assert.equal(tool.annotations?.openWorldHint, false);
        const result = await client.callTool({ name: tool.name });
        assert.ok(!result.isError);
        const catalog = result.structuredContent as Record<string, {
          defaultModel: string | null;
          models: Record<string, unknown>[];
        }>;
        assert.ok(catalog);
        assert.deepEqual(result.content, [{ type: "text", text: JSON.stringify(catalog, null, 2) }]);
        assert.ok(!JSON.stringify(catalog).includes("deps-test-key"));
        const { images, videos } = catalog;
        assert.equal(images.defaultModel, "gpt-image-2.6-sunburst");
        assert.deepEqual(images.models.find((m) => m.name === "nano-banana-3"), {
          name: "nano-banana-3",
          modelId: "gemini-nano-banana-3",
          supportsTransparentBackground: true,
          supports8K: true,
          maxInputImages: 14,
        });
        assert.equal(videos.defaultModel, "gemini-omni-1.2-flash");
        assert.deepEqual(videos.models.map((m) =>
          [m.name, m.minDurationSeconds, m.maxDurationSeconds, m.maxInputImages]), [
          ["gemini-omni-1.2-flash", 3, 15, null],
          ["gemini-omni-1.1-flash", 3, 10, null],
        ]);
        continue;
      }
      assert.deepEqual(tool.inputSchema.required, ["prompt"]);
      const properties = tool.inputSchema.properties as Record<string, Record<string, unknown>>;
      assert.equal(properties.prompt.minLength, 1);
      assert.equal(properties.prompt.maxLength, 32_000);
      assert.equal(properties.outputDir.default, ".");
      assert.equal(properties.inputImages.type, "array");
      assert.ok(Array.isArray(properties.model.enum));
      assert.ok(properties.model.enum.includes(properties.model.default));
      assert.equal(properties.resolution.default, tool.name === "generate_image" ? "1K" : "720p");

      if (tool.name === "generate_image") {
        assert.ok((properties.resolution.enum as string[]).includes("8K"));
        assert.match(String(properties.background.description), /nano-banana-3/);
      }

      if (tool.name === "generate_video") {
        assert.equal(properties.durationSeconds.maximum, 15);
        assert.equal(properties.model.default, "gemini-omni-1.2-flash");
        assert.match(String(properties.durationSeconds.description), /gemini-omni-1\.1-flash: 10s/);
        assert.match(String(properties.durationSeconds.description), /gemini-omni-1\.2-flash: 15s/);
        const result = await client.callTool({
          name: tool.name,
          arguments: { prompt: "test", model: "gemini-omni-1.1-flash", durationSeconds: 12 },
        });
        assert.equal(result.isError, true);
        assert.match(JSON.stringify(result.content), /3–10 whole seconds/);
      }

      // These requests must fail before any provider can make a network call.
      for (const args of [{ prompt: "" }, { prompt: "test", model: "deps-unknown-model" }]) {
        const result = await client.callTool({ name: tool.name, arguments: args });
        assert.equal(result.isError, true);
        assert.match(JSON.stringify(result.content), /validation|invalid/i);
      }
    }
  } finally {
    await client.close();
  }
});

it("lists only configured models and checks FLUX references before file access", { timeout: 10_000 }, async () => {
  const client = new Client({ name: "model-list-test", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("../src/index.js", import.meta.url))],
    env: { BFL_API_KEY: "test-flux", REVE_API_KEY: "test-reve" },
    stderr: "pipe",
  });
  try {
    await client.connect(transport);
    const result = await client.callTool({ name: "list_models", arguments: {} });
    assert.ok(!result.isError);
    const catalog = result.structuredContent as Record<string, unknown>;
    assert.deepEqual(catalog.videos, { defaultModel: null, models: [] });
    assert.deepEqual(catalog.images, {
      defaultModel: "flux-2-klein",
      models: [
        { name: "flux-2-klein", modelId: "klein-4b", maxInputImages: 0 },
        { name: "flux-2-pro", modelId: "pro-preview", maxInputImages: 0 },
        { name: "flux-2-max", modelId: "max", maxInputImages: 0 },
        { name: "reve-image", modelId: "latest", maxInputImages: 8 },
      ].map((m) => ({ ...m, supportsTransparentBackground: false, supports8K: false })),
    });
    const invalid = await client.callTool({
      name: "generate_image",
      arguments: { prompt: "a cat", inputImages: ["missing.png"] },
    });
    assert.equal(invalid.isError, true);
    assert.match(JSON.stringify(invalid.content), /at most 0 input images/);
  } finally {
    await client.close();
  }
});
