import path from "node:path";
import { execa } from "execa";

const MOCK_FETCH = new URL("./mock-fetch.mjs", import.meta.url).href;

const CLI_PATH = path.resolve(import.meta.dirname, "../../dist/cli.js");

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  json?: unknown;
}

export interface CliOptions {
  cwd?: string;
  env?: Record<string, string>;
  timeout?: number;
}

export async function runCli(args: string[], options: CliOptions = {}): Promise<CliResult> {
  const { cwd, env = {}, timeout = 30000 } = options;

  const result = await execa(process.execPath, ["--import", MOCK_FETCH, CLI_PATH, ...args], {
    cwd,
    env: {
      ...process.env,
      FORCE_COLOR: undefined,
      NO_COLOR: env.FORCE_COLOR ? undefined : "1",
      ...env,
      GITHUB_TOKEN: "fixture",
    },
    timeout,
    reject: false,
  });

  return parseResult(result);
}

export async function runCliJson<T = unknown>(
  args: string[],
  options: CliOptions = {}
): Promise<{ result: CliResult; data: T | null }> {
  const result = await runCli([...args, "--json"], options);
  return {
    result,
    data: result.json as T | null,
  };
}

export async function runCliSuccess(args: string[], options: CliOptions = {}): Promise<CliResult> {
  const result = await runCli(args, options);
  if (result.exitCode !== 0) {
    throw new Error(
      `CLI failed with exit code ${result.exitCode}:\nstdout: ${result.stdout}\nstderr: ${result.stderr}`
    );
  }
  return result;
}

export async function runCliFailure(args: string[], options: CliOptions = {}): Promise<CliResult> {
  const result = await runCli(args, options);
  if (result.exitCode === 0) {
    throw new Error(`CLI succeeded but expected failure:\nstdout: ${result.stdout}`);
  }
  return result;
}

function parseResult(result: { stdout: string; stderr: string; exitCode?: number }): CliResult {
  const stdout = result.stdout ?? "";
  const stderr = result.stderr ?? "";
  const exitCode = result.exitCode ?? 1;

  let json: unknown;
  try {
    json = JSON.parse(stdout);
  } catch {
    // Output is not JSON
  }

  return { exitCode, stdout, stderr, json };
}

export function assertJsonResponse(
  result: CliResult,
  expected: { ok: boolean; command: string }
): asserts result is CliResult & { json: { ok: boolean; command: string; data: unknown } } {
  if (!result.json) {
    throw new Error(`Expected JSON response but got: ${result.stdout}`);
  }

  const json = result.json as Record<string, unknown>;
  if (json.ok !== expected.ok) {
    throw new Error(`Expected ok=${expected.ok} but got ok=${json.ok}`);
  }
  if (json.command !== expected.command) {
    throw new Error(`Expected command="${expected.command}" but got command="${json.command}"`);
  }
}
