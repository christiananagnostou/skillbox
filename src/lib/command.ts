import { isJsonEnabled, printError, printJson, stopSpinner } from "./output.js";

export function getErrorMessage(error: unknown, fallback = "Unexpected error"): string {
  return error instanceof Error ? error.message : fallback;
}

export function handleCommandError(
  options: { json?: boolean },
  command: string,
  error: unknown,
  data?: unknown
): void {
  stopSpinner();
  process.exitCode = 1;
  const message = getErrorMessage(error);
  if (isJsonEnabled(options)) {
    printJson({ ok: false, command, error: { message }, data });
    return;
  }
  printError(message);
}
