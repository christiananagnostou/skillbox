import fs from "node:fs/promises";

export async function exists(target: string, kind?: "file" | "directory"): Promise<boolean> {
  try {
    const stat = await fs.stat(target);
    if (kind === "directory") return stat.isDirectory();
    if (kind === "file") return stat.isFile();
    return true;
  } catch {
    return false;
  }
}

/**
 * Commander option collector for repeatable options.
 * Used as a callback for options like --category, --tag, etc.
 */
export function collect(value: string, previous: string[] = []): string[] {
  return [...previous, value];
}
