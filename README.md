# mcp-imagenate

<p align="center">
  <img src="https://raw.githubusercontent.com/mimo-3/mcp-imagenate/main/imagenerate-cat.png" alt="mcp-imagenate" width="400">
</p>

An MCP server for image generation using multiple providers: **Google Gemini**, **OpenAI (gpt-image)**, **BFL FLUX**, and **Reve** — plus short video clips through **Google Gemini Omni**.

## Providers & Models

### Google Gemini (Nano Banana)

| Name              | Model ID                         | Best for                                  |
| ----------------- | -------------------------------- | ----------------------------------------- |
| `nano-banana-2`   | `gemini-3.1-flash-image-preview` | Fast, high-volume generation              |
| `nano-banana-2.1` | `gemini-nano-banana-2.1`         | Successor to Nano Banana 2 (1K/2K/4K only) |
| `nano-banana-3`   | `gemini-nano-banana-3`           | 8K and native transparent backgrounds    |
| `nano-banana-pro` | `gemini-3-pro-image-preview`     | Highest quality output                    |

Nano Banana 3 accepts up to 14 reference images and supports 1K, 2K, 4K and 8K. Standard image prices are approximately $0.0336, $0.0504, $0.113 and $0.3402 respectively. Default output is JPEG; transparent output is PNG.

### Google Gemini Omni (video)

| Name         | Model ID               | Best for                                   |
| ------------ | ---------------------- | ------------------------------------------ |
| `gemini-omni-1.2-flash` | `gemini-omni-1.2-flash` | The default here; 3–15 s clips with audio, about $0.07/s at 720p (30% less than 1.1) |
| `gemini-omni-1.1-flash` | `gemini-omni-1.1-flash` | Previous generation; 3–10 s clips with audio, legible on-screen text |

Uses the same `GEMINI_API_KEY`. Exposed through a separate `generate_video` tool —
see [Tool: `generate_video`](#tool-generate_video).

### OpenAI

| Name                     | Model ID                 | Best for                                    |
| ------------------------ | ------------------------ | ------------------------------------------- |
| `gpt-image-2.6-sunburst` | `gpt-image-2.6-sunburst` | Fine detail and precise edits. The default here             |
| `gpt-image-2.6-flare`    | `gpt-image-2.6-flare`    | Fast generation                                             |
| `gpt-image-2.5-flare`    | `gpt-image-2.5-flare`    | Previous generation, fast generation                        |
| `gpt-image-2.5-sunburst` | `gpt-image-2.5-sunburst` | Previous generation, precise edits                          |
| `gpt-image-2`            | `gpt-image-2`            | Previous generation                                         |

At low and medium quality, 2.6 uses about 3–4 times the image output tokens
and costs about 3–4 times as much as 2.5; at high quality, costs are similar.

gpt-image models and nano-banana-3 can return a transparent background — see
[Transparent backgrounds](#transparent-backgrounds).

### BFL FLUX

| Name            | Model ID      | Best for                         |
| --------------- | ------------- | -------------------------------- |
| `flux-2-klein`  | `klein-4b`    | Fast, lightweight generation     |
| `flux-2-pro`    | `pro-preview` | Balanced quality and speed       |
| `flux-2-max`    | `max`         | Maximum quality                  |

### Reve

| Name         | Version  | Best for                       |
| ------------ | -------- | ------------------------------ |
| `reve-image` | `latest` | Typography and layout fidelity |

This provider calls Reve's `v2/image/create` endpoint. `latest` is the only version
alias v2 exposes, and it is what the response reports back, so there is no dated
build to pin to. Do not confuse it with the `v1` endpoints, which still serve the
older `reve-create@20250915` model.

Things worth knowing before sending Reve a prompt written for another provider:

- `resolution` is ignored — Reve has no size parameter and returns its own large
  output. Exact dimensions vary between requests: `16:9` came back as both
  5408x3072 and 5376x3072, and `3:4` as 3456x4800.
- Prompts are capped at 4,000 characters, and this provider rejects longer ones
  before spending a request.
- `inputImages` become v2 `references`. Reve accepts at most eight; a longer list
  is rejected before any of the files are read.
- The saved file's extension follows the format Reve actually returned (PNG, JPEG
  or WebP), which is detected from the bytes rather than assumed.
- A generation costs 150 credits (about $0.20) and typically takes 40-80 seconds.
  Give any proxy or job runner in front of it a timeout of at least 120 seconds.

## Requirements

- Node.js 22+
- At least one provider API key

## Installation

```bash
npx mcp-imagenate
```

Or install globally:

```bash
npm install -g mcp-imagenate
```

## Setup

Set API keys for the providers you want to use:

```bash
# Google Gemini (at least one)
export GEMINI_API_KEY=your_key_here
# or
export NANO_BANANA_API_KEY=your_key_here

# OpenAI (at least one)
export OPENAI_API_KEY=your_key_here
# or
export GPT_IMAGE_API_KEY=your_key_here

# BFL FLUX
export BFL_API_KEY=your_key_here

# Reve (at least one)
export REVE_API_KEY=your_key_here
# or
export REVE_API_TOKEN=your_key_here
```

### Claude Desktop

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "mcp-imagenate": {
      "command": "npx",
      "args": ["mcp-imagenate"],
      "env": {
        "GEMINI_API_KEY": "your_key_here",
        "NANO_BANANA_OUTPUT_DIR": "/path/to/image/output"
      }
    }
  }
}
```

## Environment Variables

| Variable                  | Required | Description                                                                                                   |
| ------------------------- | -------- | ------------------------------------------------------------------------------------------------------------- |
| `GEMINI_API_KEY`          | \*       | Google AI Studio API key                                                                                      |
| `NANO_BANANA_API_KEY`     | \*       | Alternative to `GEMINI_API_KEY` (takes precedence)                                                            |
| `OPENAI_API_KEY`          | \*       | OpenAI API key                                                                                                |
| `GPT_IMAGE_API_KEY`       | \*       | Alternative to `OPENAI_API_KEY` (takes precedence)                                                            |
| `GPT_IMAGE_API_KEYS_FILE` | \*       | Path to an ordered JSON array of OpenAI keys. Takes precedence over both single-key variables. |
| `BFL_API_KEY`             | \*       | BFL FLUX API key                                                                                              |
| `REVE_API_KEY`            | \*       | Reve partner API token (from the API console at api.reve.com)                                                 |
| `REVE_API_TOKEN`          | \*       | Alternative to `REVE_API_KEY` (`REVE_API_KEY` takes precedence)                                               |
| `NANO_BANANA_OUTPUT_DIR`  | No       | Base directory for saved images. When set, all output and input paths are sandboxed within this directory. **Recommended for production.** |

\* At least one provider API key must be set.

### Multiple OpenAI keys

Set `GPT_IMAGE_API_KEYS_FILE` in your MCP client’s `env` to the absolute path of a private JSON file containing the keys in order.

```json
["first-key", "second-key", "third-key"]
```

The server starts with the first key. On HTTP 429 `credit_balance_exhausted`, it switches to the next key, wrapping at the end. Each request tries each distinct key at most once. Other errors propagate.

Servers using the same file share the active key across restarts through a SQLite database beside it. This requires built-in `node:sqlite` (Node.js 22.13 LTS or later LTS) and write access to that directory. Restart the server after editing the key list.

## Tool: `generate_image`

### Parameters

| Parameter      | Type                                                   | Default           | Description                                                                   |
| -------------- | ------------------------------------------------------ | ----------------- | ----------------------------------------------------------------------------- |
| `prompt`       | `string` (1-32,000 chars)                              | -                 | Text prompt describing the image                                              |
| `model`        | see Models above                                       | `"gpt-image-2.6-sunburst"` | Model to use (available models depend on configured API keys)           |
| `resolution`   | `"1K"` \| `"2K"` \| `"4K"` \| `"8K"`                            | `"1K"`            | Output image resolution; 8K requires nano-banana-3                            |
| `aspectRatio`  | see below                                              | `"1:1"`           | Aspect ratio of the image                                                     |
| `mode`         | `"image"` \| `"image_and_text"`                        | `"image"`         | Return image only, or image with description (Google models only)             |
| `background`   | `"auto"` \| `"transparent"` \| `"opaque"`              | `"auto"`          | What the image sits on. `"transparent"` needs a gpt-image model or nano-banana-3 — see below   |
| `thinking`     | `"none"` \| `"auto"`                                   | `"auto"`          | Controls model thinking (Google models only)                                  |
| `outputDir`    | `string`                                               | `"."`             | Directory where images will be saved                                          |
| `inputImages`  | `string[]`                                             | -                 | File paths of images to send alongside the prompt (Google models, OpenAI gpt-image models via the images.edit endpoint, and Reve via v2 `references`) |

#### Supported aspect ratios

`1:1`, `2:3`, `3:2`, `3:4`, `4:3`, `9:16`, `16:9`, `21:9`

#### Transparent backgrounds

`background: "transparent"` saves a PNG with an alpha channel, which is useful for
cutting out a subject to place on a slide or over another image.

OpenAI gpt-image models and nano-banana-3 support transparent output. Other
models reject the request before it is sent. `"opaque"` requests a filled
background on models that support it; `"auto"` leaves the choice to the model.
Models other than gpt-image and nano-banana-3 ignore `"opaque"`.

### Response

Returns a JSON object:

```json
{
  "model": "gemini-3.1-flash-image-preview",
  "savedFiles": ["/path/to/image-1.png"],
  "settings": {
    "resolution": "1K",
    "aspectRatio": "9:16",
    "mode": "image",
    "background": "auto"
  },
  "description": "..."
}
```

> `description` is only present when `mode` is `"image_and_text"`.

## Tool: `generate_video`

Available when a Google key is configured. Generates one clip with audio and
saves it as an mp4.

### Parameters

| Parameter               | Type                                          | Default        | Description                                                                                       |
| ----------------------- | --------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------- |
| `prompt`                | `string` (1-32,000 chars)                     | -              | Subject, motion, camera, and any on-screen text spelled out exactly                               |
| `model`                 | `"gemini-omni-1.2-flash"` \| `"gemini-omni-1.1-flash"` | `"gemini-omni-1.2-flash"` | Video model to use                                                                                |
| `durationSeconds`       | integer `3`–`15`                              | `5`            | Clip length (up to `10` for 1.1). Cost scales with the second, and so does generation time (roughly 1 min for 5 s, 2 min for 10 s) |
| `resolution`            | `"360p"` \| `"720p"` \| `"1080p"` \| `"4k"` | `"720p"`       | Playback resolution. `360p` is the cheapest and fastest; `1080p` and `4k` are upscaled from 720p |
| `aspectRatio`           | `"16:9"` \| `"9:16"`                          | `"16:9"`       | Landscape or portrait                                                                             |
| `outputDir`             | `string`                                      | `"."`          | Directory where the clip will be saved (same sandboxing as `generate_image`)                     |
| `inputImages`           | `string[]`                                    | -              | Reference images sent ahead of the prompt: a first frame to animate, or subjects and styles to keep. Refer to them as `<IMAGE_REF_1>`, `<IMAGE_REF_2>`, … |
| `previousInteractionId` | `string`                                      | -              | `interactionId` from an earlier result. Extends that clip instead of starting a new one; the prompt describes what happens next. Pass the same `model` that generated the clip |

Things worth knowing:

- A single request is capped at 15 s for 1.2 and 10 s for 1.1. To go longer, pass the
  returned `interactionId` back as `previousInteractionId`; each extension adds
  up to 10 s, and the whole clip is returned each time.
- Text in the prompt is rendered on screen as written, including non-Latin
  scripts, though Google only documents English as fully supported.
- Clips are fetched through Google's file endpoint rather than inlined in the
  JSON response, as the API documentation recommends above 4 MB. Expect one
  extra request per generation.
- At 720p, 1.2 costs about $0.07 per second and 1.1 about $0.10 per second; there is no free tier for these models.

### Response

```json
{
  "model": "gemini-omni-1.2-flash",
  "savedFile": "/path/to/1788347054697-491db547.mp4",
  "settings": {
    "durationSeconds": 5,
    "resolution": "720p",
    "aspectRatio": "16:9"
  },
  "interactionId": "v1_...",
  "description": "..."
}
```

> `description` is only present when the model returns text alongside the clip.

## Tool: `list_models`

Takes no parameters. Returns the image and video models available for the
configured API keys, along with their defaults and capabilities, without calling
any external APIs. The JSON response has `images` and `videos` sections, each with
a `defaultModel` and a `models` array.

- `defaultModel`: default model name for that category, or `null` when none is available.
- `name` / `modelId`: pass `name` as the `model` parameter to `generate_image` or `generate_video`; `modelId` is the provider's model identifier.
- `supportsTransparentBackground` / `supports8K` (images): whether the model supports `background: "transparent"` and `resolution: "8K"`.
- `minDurationSeconds` / `maxDurationSeconds` (videos): allowed `durationSeconds` range for a single request.
- `maxInputImages` (images and videos): maximum number of `inputImages` accepted. `0` means reference images are not supported; `null` means this server does not define an upper limit (not necessarily unlimited on the provider side).

## Use as a library

Besides the standalone MCP server, this package can be embedded in another host —
an app, or another MCP server that wants to expose image generation as its own tool.

```ts
import { createRegistry, generateImageToDisk } from "mcp-imagenate";

// Keys are passed in explicitly; nothing here reads process.env.
const registry = createRegistry({ openai: myOpenAIKey, google: myGoogleKey });

if (registry.models.length === 0) {
  throw new Error("No image provider is configured");
}

const outcome = await generateImageToDisk({
  registry,
  prompt: "a calico cat asleep on a warm keyboard",
  model: registry.defaultModel!,
  aspectRatio: "16:9",
  outputDir: "/somewhere/to/write",
  // outputBaseDir defaults to null, meaning no path sandboxing. Set it to a
  // directory to confine both output and input paths within that directory.
});

console.log(outcome.savedFiles);
```

`generateImageToDisk` takes the same options as the tool, so `background:
"transparent"` throws for a model that cannot deliver an alpha channel. Check
`registry.resolve(model).supportsTransparentBackground` first if the model is not
one you chose yourself.

The library entry point never reads `process.env`, writes to stdio, or exits the
process. To read keys from the conventional environment variables anyway, use the
`keysFromEnv()` helper. The standalone server is available at `mcp-imagenate/server`.

| Export | Purpose |
| --- | --- |
| `createRegistry(keys)` | Build a registry of the models available for the given keys |
| `keysFromEnv(env?)` | Read provider keys from environment variables |
| `generateImageToDisk(options)` | Generate images and write them to disk |
| `createVideoRegistry(keys)` | Build a registry of the video models available for the given keys |
| `generateVideoToDisk(options)` | Generate a clip and write it to disk |
| `resolveOutputDir` / `resolveInputImagePath` | Path sandboxing helpers (opt-in) |

## Security

- **Path sandboxing**: When `NANO_BANANA_OUTPUT_DIR` is set, both output and input image paths are sandboxed within this directory. Symlinks that resolve outside the sandbox are rejected. For library embedders this is opt-in via `outputBaseDir`, since the host usually controls which paths reach the call.
- **Input validation**: Input images are validated for format (PNG/JPEG/WEBP/GIF) and size (max 20 MB). Video durations outside the model's range are rejected before any request is sent.
- **API key validation**: The server exits immediately if no API keys are configured. The library reports this as an empty registry instead, leaving the decision to the host.

## License

MIT
