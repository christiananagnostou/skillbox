import fs from "node:fs/promises";
import path from "node:path";
import { exists } from "./fs-utils.js";

export async function findProjectRoot(startDir: string): Promise<string> {
  let current = path.resolve(startDir);
  while (true) {
    const gitDir = path.join(current, ".git");
    if (await exists(gitDir)) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return startDir;
    }
    current = parent;
  }
}

// Match the physical cwd used by Node, including macOS /var and /private/var aliases.
export async function resolveProjectPath(
  input: string,
  knownRoots: string[] = []
): Promise<string> {
  const absolute = path.resolve(input);
  if (knownRoots.includes(absolute)) return absolute;
  try {
    return await fs.realpath(absolute);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return absolute;
    throw error;
  }
}
