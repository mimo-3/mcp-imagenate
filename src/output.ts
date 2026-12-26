import { randomUUID } from "node:crypto";
import { constants, realpathSync, statSync } from "node:fs";
import { access, mkdir, open } from "node:fs/promises";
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
  const originalDir = statSync(destination, { bigint: true });

  const checkDirectory = () => {
    const currentDir = statSync(destination, { bigint: true });
    if (realpathSync(dir) !== destination || realpathSync(destination) !== destination ||
        currentDir.dev !== originalDir.dev || currentDir.ino !== originalDir.ino) {
      throw new Error("Output directory changed during generation");
    }
  };

  return async (bytes: Buffer, extension: string): Promise<string> => {
    // Generation can take minutes. Check the path again for each result and
    // write through the original canonical directory, even for symlink aliases.
    checkDirectory();
    const name = `${Date.now()}-${randomUUID().slice(0, 8)}.${extension}`;
    const filename = join(destination, name);
    const handle = await open(filename, "wx");
    try {
      const opened = await handle.stat({ bigint: true });
      checkDirectory();
      const actual = realpathSync(filename);
      const current = statSync(filename, { bigint: true });
      if (actual !== filename || current.dev !== opened.dev || current.ino !== opened.ino) {
        throw new Error("Output file changed before writing");
      }
      await handle.writeFile(bytes);
    } finally {
      await handle.close();
    }
    return join(dir, name);
  };
}
