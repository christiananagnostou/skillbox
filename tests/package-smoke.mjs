import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const directory = await mkdtemp(path.join(tmpdir(), "skillbox package "));
const home = path.join(directory, "home");
const npm = process.env.npm_execpath;
const root = path.resolve(import.meta.dirname, "..");
const fixture = new URL("./helpers/mock-fetch.mjs", import.meta.url).href;
const expected = JSON.parse(await readFile(path.join(root, "package.json"), "utf8")).version;

async function installPacked() {
  assert.ok(npm, "Run npm run test:package");
  const { stdout } = await exec(
    process.execPath,
    [npm, "pack", "--json", "--ignore-scripts", "--pack-destination", directory],
    { cwd: root }
  );
  const [archive] = JSON.parse(stdout);
  assert.equal(archive.version, expected);
  assert.ok(archive.files.some((f) => f.path === "dist/cli.js"));
  await exec(
    process.execPath,
    [
      npm,
      "install",
      "--ignore-scripts",
      "--no-fund",
      "--no-audit",
      "--prefix",
      directory,
      path.join(directory, archive.filename),
    ],
    { cwd: directory }
  );
  const bin = path.join(
    directory,
    "node_modules",
    ".bin",
    process.platform === "win32" ? "skillbox.cmd" : "skillbox"
  );
  await access(bin);
  return path.join(directory, "node_modules", "skillbox", "dist", "cli.js");
}

try {
  await mkdir(home);
  // An explicit CLI path also lets maintainers check a fresh public npm install.
  const cli = process.argv[2] ? path.resolve(process.argv[2]) : await installPacked();
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    GITHUB_TOKEN: "fixture",
    NO_COLOR: "1",
  };
  const run = async (args, extra = {}) => {
    const { stdout, stderr } = await exec(
      process.execPath,
      ["--import", fixture, cli, ...args, "--json"],
      { cwd: home, env: { ...env, ...extra } }
    );
    assert.equal(stderr, "");
    const result = JSON.parse(stdout);
    assert.equal(result.ok, true);
    assert.ok(result.command);
    return result.data;
  };
  assert.equal((await run(["--version"])).version, expected);
  const add = ["add", "demo/tools", "--skill", "tool", "--agents", "codex"];
  const preview = await run([...add, "--dry-run"]);
  const target = path.join(home, ".agents", "skills", "tool");
  assert.deepEqual(preview.plans[0].sharedPaths, [target]);
  assert.equal(preview.plans[0].targets[0].mode, process.platform === "win32" ? "copy" : "symlink");
  await assert.rejects(access(path.join(home, ".config")), { code: "ENOENT" });
  await run([...add, "--revision", preview.plans[0].source.revision]);
  const script = path.join(target, "scripts", "tool");
  assert.equal(await readFile(script, "utf8"), "first");
  const changes = { SKILLBOX_TEST_FILES: "changed" };
  const review = await run(["update", "tool", "--diff"], changes);
  assert.equal(review.dryRun, true);
  assert.match(review.results[0].diff, /\+second/);
  assert.equal(await readFile(script, "utf8"), "first");
  await run(["update", "tool", "--revision", review.results[0].revision], changes);
  assert.equal(await readFile(script, "utf8"), "second");
  assert.equal((await run(["status"], changes)).upToDate, 1);
  await run(["rollback", "tool"], { SKILLBOX_TEST_OFFLINE: "1" });
  assert.equal(await readFile(script, "utf8"), "first");
  await run(["disable", "tool"]);
  await assert.rejects(access(script), { code: "ENOENT" });
  await run(["enable", "tool"]);
  assert.equal(await readFile(script, "utf8"), "first");
  await run(["remove", "tool"]);
  assert.equal((await run(["list"])).skills.length, 0);
  console.log(
    `Skillbox ${expected} package lifecycle passed on ${process.platform} ${process.version}`
  );
} finally {
  await rm(directory, { force: true, recursive: true });
}
