// Preload in CLI subprocesses. No test can fall through to live GitHub.
const responses = new Map();
function repository(repo, files) {
  const tree = Object.keys(files).map((path) => ({ type: "blob", path }));
  responses.set(
    `https://api.github.com/repos/${repo}/git/trees/main?recursive=1`,
    JSON.stringify({ tree })
  );
  for (const [path, content] of Object.entries(files)) {
    responses.set(`https://raw.githubusercontent.com/${repo}/main/${path}`, content);
  }
}

function skill(name) {
  return `---\nname: ${name}\ndescription: Test fixture\n---\n# ${name}\n`;
}

repository("vercel-labs/agent-skills", {
  "skills/web-design-guidelines/SKILL.md": skill("web-design-guidelines"),
  "skills/react-best-practices/SKILL.md": skill("react-best-practices"),
});
repository("demo/bundle", {
  "SKILL.md": skill('"named-skill"').replaceAll("\n", "\r\n"),
  "references/example.txt": "Example",
});
repository("demo/fallback", { "SKILL.md": "---\ndescription: Untitled\n---\n" });
repository("demo/partial", {
  "skills/first/SKILL.md": skill("first"),
  "skills/second/SKILL.md": null,
});

globalThis.fetch = async (url) => {
  const value = responses.get(String(url));
  if (
    value == null ||
    (process.env.SKILLBOX_TEST_MISSING_FILE &&
      String(url).endsWith(process.env.SKILLBOX_TEST_MISSING_FILE))
  )
    return new Response(null, { status: 404, statusText: "Not Found" });
  return new Response(
    value +
      (process.env.SKILLBOX_TEST_REVISION && String(url).endsWith("SKILL.md") ? "Updated" : "")
  );
};
