import { createTwoFilesPatch, FILE_HEADERS_ONLY } from "diff";

import { downloadRef, fetchRepoBytes, type TreeEntry } from "./repo-skills.js";
import type { FileChanges } from "./status-check.js";
import type { SkillSource } from "./types.js";

const maxBytes = 256 * 1024;
export type LocalFile = { bytes?: Buffer; executable: boolean };

export function captureFile(bytes: Buffer, mode: number): LocalFile {
  return { bytes: bytes.length <= maxBytes ? bytes : undefined, executable: Boolean(mode & 0o111) };
}

function decode(bytes: Uint8Array): string | undefined {
  if (bytes.includes(0)) return;
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    // Display invisible terminal and direction controls literally in the preview.
    return text.replace(/[^\S\n\t ]|[\p{Cc}\p{Bidi_Control}]/gu, (char) =>
      char === "\n" || char === "\t"
        ? char
        : "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0")
    );
  } catch {
    return;
  }
}

export async function renderDiff(
  source: SkillSource,
  files: TreeEntry[],
  markdown: string,
  changes: FileChanges,
  local: Map<string, LocalFile>
): Promise<string> {
  const output: string[] = [];
  const entries = new Map(files.map((file) => [file.path, file]));
  for (const file of [...changes.modified, ...changes.added, ...changes.removed]) {
    const old = local.get(file);
    const entry = entries.get(file);
    const added = !old;
    const removed = !entry && file !== "SKILL.md";
    const executable = entry?.mode === "100755" && file !== "SKILL.md";
    const before = added ? "/dev/null" : "a/" + file;
    const after = removed ? "/dev/null" : "b/" + file;
    if ((old?.executable ?? false) !== executable && process.platform !== "win32") {
      output.push(`${file}  ${executable ? "became executable" : "lost executable permission"}`);
    }
    if ((old && !old.bytes) || (entry?.size ?? 0) > maxBytes) {
      output.push(`${file}  Too large to preview`);
      continue;
    }
    const bytes =
      file === "SKILL.md"
        ? Buffer.from(markdown)
        : entry
          ? await fetchRepoBytes(downloadRef(source), entry)
          : Buffer.alloc(0);
    if (bytes.length > maxBytes) {
      output.push(`${file}  Too large to preview`);
      continue;
    }
    const left = decode(old?.bytes ?? Buffer.alloc(0));
    const right = decode(bytes);
    if (left === undefined || right === undefined) {
      output.push(`${file}  Binary file`);
      continue;
    }
    if (left === right && old && !removed) continue;
    const patch = createTwoFilesPatch(before, after, left, right, undefined, undefined, {
      context: 3,
      headerOptions: FILE_HEADERS_ONLY,
      maxEditLength: 2000,
    });
    output.push(patch?.replace(/\n$/, "") ?? `${file}  Too many changes to preview`);
  }
  return output.join("\n");
}
