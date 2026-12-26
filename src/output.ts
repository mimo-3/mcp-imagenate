import { randomUUID } from "node:crypto";
import { constants, realpathSync } from "node:fs";
import { access, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { resolveOutputDir } from "./sandbox.js";

/**
 * Catch bad destinations before paying for generation. This is a preflight:
 * permissions and free space can still change while waiting for the provider.
 */
export async function prepareOutput(outputDir: string, base: string | null) {
  const dir = resolveOutputDir(outputDir, base);
  await mkdir(dir, { recursive: true });
  const destination = realpathSync(resolveOutputDir(dir, base));
  await access(destination, constants.W_OK | constants.X_OK);

  return async (bytes: Buffer, extension: string): Promise<string> => {
    // Generation can take minutes. Check the path again for each result and
    // write through the original canonical directory, even for symlink aliases.
    if (realpathSync(dir) !== destination) {
      throw new Error("Output directory changed during generation");
    }
    const name = `${Date.now()}-${randomUUID().slice(0, 8)}.${extension}`;
    await writeFile(join(destination, name), bytes, { flag: "wx" });
    return join(dir, name);
  };
}
