import { setTimeout as delay } from "node:timers/promises";
import type { GenerateParams, GenerateResult, ProviderRegistration } from "./types.js";

// Allow two minutes of polling plus time for submission and download.
const REQUEST_TIMEOUT_MS = 180_000;

function checkedUrl(value: unknown, purpose: "polling" | "image download"): string {
  const url = typeof value === "string" ? URL.parse(value) : null;
  if (!url) throw new Error(`Invalid ${purpose} URL received from FLUX API`);

  // Only the API receives x-key. Blob storage is for unauthenticated downloads.
  const api = url.hostname.endsWith(".bfl.ai");
  const storage = purpose === "image download" &&
    url.hostname.startsWith("bfl") && url.hostname.endsWith(".blob.core.windows.net");
  if (url.protocol !== "https:" || url.port || url.username || url.password || !(api || storage)) {
    throw new Error(`${purpose} URL points to unexpected origin`);
  }
  return url.href;
}

async function request(stage: string, url: string, init: RequestInit): Promise<Response> {
  // Redirects would skip the destination check above. Never include arbitrary
  // response bodies (which can contain prompts) in MCP errors.
  const response = await fetch(url, { ...init, redirect: "error" });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`FLUX ${stage} failed: ${response.status}`);
  }
  return response;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch (error) {
    // JSON.parse errors can include a snippet of the original response.
    if (error instanceof SyntaxError) throw new Error("Invalid JSON received from FLUX API");
    throw error;
  }
}

function resolveWidthHeight(
  resolution: string,
  aspectRatio: string,
): { width: number; height: number } {
  const [aw, ah] = aspectRatio.split(":").map(Number);
  const ratio = aw / ah;

  const targetPixels =
    resolution === "4K"
      ? 3_840_000
      : resolution === "2K"
        ? 2_073_600
        : 1_048_576;

  let height = Math.round(Math.sqrt(targetPixels / ratio) / 16) * 16;
  let width = Math.round((height * ratio) / 16) * 16;

  // Clamp to 4MP limit
  while (width * height > 4_000_000) {
    height -= 16;
    width = Math.round((height * ratio) / 16) * 16;
  }

  // Ensure minimums
  width = Math.max(width, 64);
  height = Math.max(height, 64);

  return { width, height };
}

async function pollForResult(
  pollingUrl: string,
  apiKey: string,
  signal: AbortSignal,
): Promise<string> {
  for (let i = 0; i < 60; i++) {
    const resp = await request("polling", pollingUrl, {
      headers: { accept: "application/json", "x-key": apiKey },
      signal,
    });
    const data = await readJson(resp) as { status?: string; result?: { sample?: string } };
    if (data?.status === "Ready") {
      return checkedUrl(data.result?.sample, "image download");
    }
    if (data?.status === "Error") throw new Error("FLUX generation failed");
    // Terminal responses from /v1/get_result. Only echo known status names.
    if (["Task not found", "Request Moderated", "Content Moderated", "No Card Generated"].includes(data?.status ?? "")) {
      throw new Error(`FLUX generation failed: ${data.status}`);
    }
    if (typeof data?.status !== "string" || !data.status.trim()) {
      throw new Error("Invalid FLUX polling status");
    }

    await delay(2000, undefined, { signal });
  }
  throw new Error("FLUX generation timed out after polling");
}

export function createFluxProvider(apiKey: string): ProviderRegistration {
  const generate = async (params: GenerateParams): Promise<GenerateResult> => {
    if (params.inputImages?.length) {
      throw new Error("FLUX models do not support input images");
    }
    if (params.prompt.length > 3000) {
      throw new Error(
        `FLUX prompt exceeds 3,000 character limit (got ${params.prompt.length}). Shorten your prompt or use a Google/OpenAI model.`,
      );
    }

    const { width, height } = resolveWidthHeight(
      params.resolution,
      params.aspectRatio,
    );

    const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const submitResp = await request(
      "submit",
      `https://api.bfl.ai/v1/flux-2-${params.modelId}`,
      {
        method: "POST",
        signal,
        headers: {
          accept: "application/json",
          "Content-Type": "application/json",
          "x-key": apiKey,
        },
        body: JSON.stringify({
          prompt: params.prompt,
          width,
          height,
          output_format: "png",
        }),
      },
    );

    const submission = await readJson(submitResp) as { polling_url?: string };
    const pollingUrl = checkedUrl(submission?.polling_url, "polling");
    const imageUrl = await pollForResult(pollingUrl, apiKey, signal);
    const imageResp = await request("download", imageUrl, { signal });
    const buffer = Buffer.from(await imageResp.arrayBuffer());

    return { images: [buffer], mimeType: "image/png" };
  };

  return {
    models: {
      "flux-2-klein": "klein-4b",
      "flux-2-pro": "pro-preview",
      "flux-2-max": "max",
    },
    generate,
  };
}
