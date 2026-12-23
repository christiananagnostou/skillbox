import { createHash, randomUUID } from "node:crypto";
import type { Stats } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export async function inspectPath(target: string): Promise<Stats | undefined> {
  try {
    return await fs.lstat(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

// The root is the user's home or a project root. Never follow a link below it.
export async function checkParentDirectories(root: string, directory: string): Promise<void> {
  const relative = path.relative(root, directory);
  if (
    !relative ||
    relative.startsWith(".." + path.sep) ||
    relative === ".." ||
    path.isAbsolute(relative)
  ) {
    throw new Error(`Path outside the install root: ${directory}`);
  }
  let current = root;
  for (const part of ["", ...relative.split(path.sep)]) {
    current = path.join(current, part);
    const stat = await inspectPath(current);
    if (!stat) break;
    if (!stat.isDirectory())
      throw new Error(`Expected a directory, found a file or link: ${current}`);
  }
}

// Reject a redirected state file before the command makes any install changes.
export async function checkStateFile(file: string): Promise<void> {
  await checkParentDirectories(os.homedir(), path.dirname(file));
  const stat = await inspectPath(file);
  if (stat && (!stat.isFile() || stat.nlink !== 1)) {
    throw new Error(`Expected a regular Skillbox state file: ${file}`);
  }
}

export async function saveJson(file: string, value: unknown): Promise<void> {
  await checkStateFile(file);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    await fs.writeFile(temp, JSON.stringify(value, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    await fs.rename(temp, file);
  } finally {
    await fs.rm(temp, { force: true });
  }
}

export type VisitFile = (relative: string, bytes: Buffer, mode: number) => void;

// Collect file comparisons in the same pass that verifies ownership, including metadata.
export async function treeChecksum(directory: string, onFile?: VisitFile): Promise<string> {
  const hash = createHash("sha256");
  async function visit(relative: string): Promise<void> {
    const file = path.join(directory, relative);
    const stat = await fs.lstat(file);
    if (stat.isDirectory()) {
      hash.update(JSON.stringify(["directory", relative]));
      for (const entry of (await fs.readdir(file)).sort()) {
        await visit(path.join(relative, entry));
      }
    } else if (relative && stat.isFile() && stat.nlink === 1) {
      hash.update(JSON.stringify(["file", relative, stat.mode & 0o111, stat.size]));
      const bytes = await fs.readFile(file);
      hash.update(bytes);
      onFile?.(relative.split(path.sep).join("/"), bytes, stat.mode);
    } else {
      throw new Error(`Unexpected link or file in skill: ${file}`);
    }
  }
  await visit("");
  return hash.digest("hex");
}

export class ModifiedDirectoryError extends Error {}

export async function checkDirectory(
  directory: string,
  expected?: string,
  onFile?: VisitFile
): Promise<void> {
  if (!expected || (await treeChecksum(directory, onFile)) !== expected) {
    throw new ModifiedDirectoryError(
      `Refusing to change an unverified or modified directory: ${directory}. Move it aside first.`
    );
  }
}

// Only clean up directories we created or verified. Keep a recoverable backup if rollback fails.
export async function writeDirectory(
  target: string,
  populate: (directory: string) => Promise<void>,
  previousChecksum?: string,
  retainAt?: string
): Promise<string> {
  const parent = path.dirname(target);
  await fs.mkdir(parent, { recursive: true });
  const temp = await fs.mkdtemp(path.join(parent, ".skillbox-"));
  const next = path.join(temp, "new");
  const backup = retainAt ?? path.join(temp, "old");
  let keepBackup = false;
  try {
    await fs.mkdir(next);
    await populate(next);
    const checksum = await treeChecksum(next);
    if (previousChecksum) {
      await checkDirectory(target, previousChecksum);
      if (retainAt) {
        await checkParentDirectories(os.homedir(), path.dirname(retainAt));
        if (await inspectPath(retainAt))
          throw new Error(`Rollback directory already exists: ${retainAt}`);
        await fs.mkdir(path.dirname(retainAt), { recursive: true });
      }
      await fs.rename(target, backup);
      keepBackup = true;
    } else if (await inspectPath(target)) {
      throw new Error(`Skill path already exists: ${target}`);
    }
    try {
      await fs.rename(next, target);
    } catch (error) {
      if (keepBackup) {
        await fs.rename(backup, target);
        keepBackup = false;
      }
      throw error;
    }
    keepBackup = false;
    return checksum;
  } finally {
    if (!keepBackup) await fs.rm(temp, { force: true, recursive: true });
  }
}

export async function removeDirectory(target: string, checksum: string): Promise<void> {
  await checkDirectory(target, checksum);
  await fs.rm(target, { recursive: true });
}
