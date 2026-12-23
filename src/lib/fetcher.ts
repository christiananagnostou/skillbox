import { execSync } from "node:child_process";

const GITHUB_HOSTS = ["api.github.com", "raw.githubusercontent.com"];

let cachedToken: string | null | undefined;

function getGitHubToken(): string | null {
  if (cachedToken !== undefined) return cachedToken;

  // Check environment variables first, then fall back to gh CLI
  const envToken = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (envToken) {
    cachedToken = envToken;
  } else {
    try {
      cachedToken =
        execSync("gh auth token", { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim() ||
        null;
    } catch {
      cachedToken = null;
    }
  }
  return cachedToken;
}

function isGitHubUrl(url: string): boolean {
  try {
    const { host } = new URL(url);
    return GITHUB_HOSTS.includes(host);
  } catch {
    return false;
  }
}

export async function fetchResponse(url: string): Promise<Response> {
  const headers: Record<string, string> = {};

  if (isGitHubUrl(url)) {
    const token = getGitHubToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const response = await fetch(url, { headers });
  if (!response.ok) {
    if (
      isGitHubUrl(url) &&
      (response.status === 403 || response.status === 429) &&
      response.headers.get("x-ratelimit-remaining") === "0"
    ) {
      const reset = Number(response.headers.get("x-ratelimit-reset"));
      const when =
        reset > 0 && reset < 8640000000000
          ? ` after ${new Date(reset * 1000).toISOString()}`
          : " later";
      const advice = headers.Authorization
        ? ""
        : " Sign in with gh auth login for authenticated requests.";
      throw new Error(`GitHub API rate limit reached. Retry${when}.${advice}`);
    }
    const resource = new URL(url);
    throw new Error(
      `Failed to fetch ${resource.origin}${resource.pathname}: ${response.status} ${response.statusText}`
    );
  }
  return response;
}

export async function fetchText(url: string): Promise<string> {
  return (await fetchResponse(url)).text();
}
