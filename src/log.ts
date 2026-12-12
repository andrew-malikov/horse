import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";

type Level = "debug" | "info" | "warn" | "error";
// Write-only: fields are serialized to the log, never read back.
type Fields = Record<string, unknown>;

// One previous file is kept, so the log holds at most twice this.
const MAX_BYTES = 5 * 1024 * 1024;

let sink: { file: string; size: number; echo: boolean } | undefined;
let debug = false;

/** Debug records are dropped unless the user turns on debug logging in Settings. */
export const setDebug = (on: boolean) => {
  debug = on;
};

/**
 * Starts writing `<dir>/horse.jsonl`; records before this, and in tests that never call it, are dropped.
 * `echo` mirrors every record to stdout, for dev runs.
 */
export const openLog = (dir: string, { echo = false } = {}) => {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "horse.jsonl");
  sink = { file, size: statSync(file, { throwIfNoEntry: false })?.size ?? 0, echo };
  process.on("uncaughtExceptionMonitor", (error, origin) =>
    log.error("process", origin, { error }),
  );
  // Bun reports rejections without the monitor; rethrowing keeps the default crash.
  process.on("unhandledRejection", (reason) => {
    throw reason;
  });
};

const write = (lvl: Level, scope: string, msg: string, fields?: Fields) => {
  if (!sink || (lvl === "debug" && !debug)) return;
  const line = `${JSON.stringify(
    { t: new Date().toISOString(), lvl, scope, msg, ...fields },
    // Spread keeps fields like a client error's status_code and url; name, message, stack and cause are not enumerable.
    (_key, value: unknown) =>
      value instanceof Error
        ? {
            ...value,
            name: value.name,
            message: value.message,
            stack: value.stack,
            cause: value.cause,
          }
        : value,
  )}\n`;
  if (sink.echo) process.stdout.write(line);
  try {
    if (sink.size > MAX_BYTES) {
      renameSync(sink.file, `${sink.file}.1`);
      sink.size = 0;
    }
    appendFileSync(sink.file, line);
    sink.size += Buffer.byteLength(line);
  } catch {
    // Logging must never be the reason something fails.
  }
};

/** Never log message bodies or tokens. */
export const log = {
  debug: (scope: string, msg: string, fields?: Fields) => write("debug", scope, msg, fields),
  info: (scope: string, msg: string, fields?: Fields) => write("info", scope, msg, fields),
  warn: (scope: string, msg: string, fields?: Fields) => write("warn", scope, msg, fields),
  error: (scope: string, msg: string, fields?: Fields) => write("error", scope, msg, fields),
};
