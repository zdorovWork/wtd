import { types } from "node:util";
import { UnexpectedDatabaseError } from "../database-error";

const knownTypes = [
  TypeError,
  RangeError,
  ReferenceError,
  SyntaxError,
  URIError,
  EvalError,
];

// Retain source coordinates, never paths, function arguments or arbitrary frame text.
function safeStack(error: unknown) {
  const frames: { filename: string; lineno: number; colno: number }[] = [];
  if (!types.isNativeError(error) || typeof error.stack !== "string")
    return frames;

  // V8 prepends the entire message, including any embedded newlines.
  const heading = error.message
    ? `${error.name}: ${error.message}`
    : error.name;
  if (!error.stack.startsWith(heading)) return frames;
  for (const line of error.stack.slice(heading.length).split("\n")) {
    if (!/^\s+at /.test(line)) continue;
    const location = line.match(
      /(?:^|[\\/ ])((?:server|postgres|recommendation|present-next-step|(?:games|movies|categories)(?:-questions)?\.(?:service|repository|controller))\.[jt]s)?(:\d+:\d+)\)?$/,
    );
    const coordinates = line.match(/:(\d+):(\d+)\)?$/);
    if (coordinates)
      frames.push({
        filename: location?.[1] ?? "frame",
        lineno: Number(coordinates[1]),
        colno: Number(coordinates[2]),
      });
  }
  return frames;
}

export function safeCause(error: unknown) {
  const database = error instanceof UnexpectedDatabaseError;
  return {
    errorType: database
      ? "UnexpectedDatabaseError"
      : (knownTypes.find((type) => error instanceof type)?.name ?? "Error"),
    errorMessage: database
      ? "Unexpected Postgres query failure"
      : "Unexpected server error",
    frames: safeStack(error),
  };
}
