// Preload in CLI subprocesses. No test can fall through to live GitHub.
import { createHash } from "node:crypto";

const responses = new Map();
function repository(repo, files, branch = "main") {
  const tree = [];
  responses.set(`https://api.github.com/repos/${repo}`, JSON.stringify({ default_branch: branch }));
  const revision = (
    process.env.SKILLBOX_TEST_REVISION
      ? "b"
      : process.env.SKILLBOX_TEST_FILES === "changed"
        ? "c"
        : process.env.SKILLBOX_TEST_FILES === "mode"
          ? "d"
          : "a"
  ).repeat(40);
  for (const ref of [process.env.SKILLBOX_TEST_BRANCH_MOVED ? "new" : branch, revision])
    responses.set(
      `https://api.github.com/repos/${repo}/commits/${ref}`,
      JSON.stringify({ sha: revision })
    );
  for (const [path, original] of Object.entries(files)) {
    const content =
      original && process.env.SKILLBOX_TEST_REVISION && path.endsWith("SKILL.md")
        ? original + "Updated"
        : original;
    const bytes = Buffer.from(content ?? "");
    const sha = createHash("sha1")
      .update("blob " + bytes.length + "\0")
      .update(bytes)
      .digest("hex");
    const executable = process.env.SKILLBOX_TEST_FILES === "mode" && path === "scripts/tool";
    tree.push({ type: "blob", path, sha, mode: executable ? "100755" : "100644" });
    responses.set(`https://raw.githubusercontent.com/${repo}/${revision}/${path}`, content);
    responses.set(`https://raw.githubusercontent.com/${repo}/main/${path}`, content);
  }
  responses.set(
    `https://api.github.com/repos/${repo}/git/trees/${revision}?recursive=1`,
    JSON.stringify({ tree, truncated: Boolean(process.env.SKILLBOX_TEST_TRUNCATED) })
  );
}

function skill(name) {
  return `---\nname: ${name}\ndescription: Test fixture\n---\n# ${name}\n`;
}

repository("vercel-labs/agent-skills", {
  "skills/web-design-guidelines/SKILL.md": skill("web-design-guidelines"),
  "skills/react-best-practices/SKILL.md": skill("react-best-practices"),
});
repository("demo/shared", { ".agents/skills/shared/SKILL.md": skill("shared") }, "trunk");
repository("demo/bundle", {
  "SKILL.md": skill('"named-skill"').replaceAll("\n", "\r\n"),
  "references/example.txt": "Example",
});
const changed = process.env.SKILLBOX_TEST_FILES === "changed";
repository("demo/changelog", {
  "SKILL.md": skill("changelog"),
  "scripts/log.sh": changed
    ? "#!/bin/sh\ngit log --oneline --no-merges\n"
    : "#!/bin/sh\ngit log --oneline\n",
});
repository("demo/tools", {
  "skills/tool/SKILL.md": skill("tool"),
  "skills/tool/scripts/tool": changed ? "second" : "first",
  "skills/tool/skill.json": "ignored",
  "skills/other/SKILL.md": skill("other"),
  "skills/other/private": "outside",
  [changed ? "skills/tool/assets/new.bin" : "skills/tool/references/old.txt"]: changed
    ? Buffer.from([0, 255])
    : "old",
});
repository("demo/nested", {
  "SKILL.md": skill("parent"),
  "references/example.txt": "Example",
  "skills/child/scripts/run": "child only",
  "skills/child/SKILL.md": skill("child"),
});
repository("demo/mode", {
  "SKILL.md": skill("mode"),
  "scripts/tool": "Tool",
});
repository("demo/fallback", { "SKILL.md": "---\ndescription: Untitled\n---\n" });
repository("demo/partial", {
  "skills/first/SKILL.md": skill("first"),
  "skills/second/SKILL.md": null,
});

globalThis.fetch = async (url) => {
  if (process.env.SKILLBOX_TEST_LIMIT)
    return new Response(null, {
      status: 403,
      headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1893456000" },
    });
  if (process.env.SKILLBOX_TEST_OFFLINE) throw new Error("Unexpected network request");
  const value = responses.get(String(url));
  if (
    value == null ||
    (process.env.SKILLBOX_TEST_MISSING_FILE &&
      String(url).endsWith(process.env.SKILLBOX_TEST_MISSING_FILE))
  )
    return new Response(null, { status: 404, statusText: "Not Found" });
  if (process.env.SKILLBOX_TEST_MOVED && String(url).endsWith(process.env.SKILLBOX_TEST_MOVED)) {
    return new Response("different bytes");
  }
  return new Response(value);
};
