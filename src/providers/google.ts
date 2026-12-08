import { Background as GoogleBackground, GoogleGenAI } from "@google/genai";
import type { GenerateContentConfig } from "@google/genai";
import type { GenerateParams, GenerateResult, ProviderRegistration } from "./types.js";

type ContentPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

const models = {
  "nano-banana-2": "gemini-3.1-flash-image-preview",
  "nano-banana-2.1": "gemini-nano-banana-2.1",
  "nano-banana-3": "gemini-nano-banana-3",
  "nano-banana-pro": "gemini-3-pro-image-preview",
};

const modelCapabilities: NonNullable<ProviderRegistration["modelCapabilities"]> = {
  "nano-banana-3": { supportsTransparentBackground: true, supports8K: true, maxInputImages: 14 },
};

const backgroundValues = {
  transparent: GoogleBackground.TRANSPARENT,
  opaque: GoogleBackground.OPAQUE,
};

export function createGoogleProvider(apiKey: string): ProviderRegistration {
  // Keep the v1beta endpoint used by SDK 2.31 for image generation.
  const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1beta" } });

  const generate = async (params: GenerateParams): Promise<GenerateResult> => {
    const contentParts: ContentPart[] = [];

    if (params.inputImages) {
      if (
        !params.inputImageMimeTypes ||
        params.inputImageMimeTypes.length !== params.inputImages.length
      ) {
        throw new Error(
          "inputImageMimeTypes must be provided and match inputImages length",
        );
      }
      for (let i = 0; i < params.inputImages.length; i++) {
        contentParts.push({
          inlineData: {
            mimeType: params.inputImageMimeTypes[i],
            data: params.inputImages[i].toString("base64"),
          },
        });
      }
    }
    contentParts.push({ text: params.prompt });

    const responseModalities =
      params.mode === "image" ? ["IMAGE"] : ["TEXT", "IMAGE"];

    const friendlyName = Object.entries(models).find(([, id]) => id === params.modelId)?.[0];
    const supportsTransparency = friendlyName && modelCapabilities[friendlyName]?.supportsTransparentBackground;
    const config: GenerateContentConfig = {
      responseModalities,
      imageConfig: {
        imageSize: params.resolution,
        aspectRatio: params.aspectRatio,
        ...(supportsTransparency && params.background !== "auto"
          ? { background: backgroundValues[params.background] }
          : {}),
      },
      thinkingConfig: {
        thinkingBudget: params.thinking === "none" ? 0 : -1,
      },
    };

    const request = (requestConfig: GenerateContentConfig) => ai.models.generateContent({
      model: params.modelId,
      contents: contentParts.length === 1 ? params.prompt : contentParts,
      config: requestConfig,
    });

    let response;
    try {
      response = await request(config);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes("thinking")) {
        const { thinkingConfig: _, ...configWithoutThinking } = config;
        response = await request(configWithoutThinking);
      } else {
        // Name the provider rather than restating "image generation failed":
        // every host already frames it that way, so a generic prefix here just
        // shows up twice in the message the user reads.
        throw new Error(`Gemini request failed: ${message}`);
      }
    }

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const images: Buffer[] = [];
    let mimeType = "image/png";
    let description: string | undefined;

    for (const part of parts) {
      if (part.inlineData?.data) {
        mimeType = part.inlineData.mimeType ?? "image/png";
        images.push(Buffer.from(part.inlineData.data, "base64"));
      } else if (typeof part.text === "string" && part.text.trim()) {
        description = (description ?? "") + part.text;
      }
    }

    if (images.length === 0) {
      throw new Error("No images were returned by the model");
    }

    return {
      images,
      mimeType,
      description: description?.trim(),
    };
  };

  return {
    models,
    modelCapabilities,
    generate,
  };
}
