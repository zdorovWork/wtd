export function captureLogs() {
  const lines: string[] = [];
  const stream = { write: (line: string) => lines.push(line) };
  const records = (id: string) =>
    lines
      .map((line) => JSON.parse(line))
      .filter((record) => record.requestId === id);
  return { lines, records, output: { stdout: stream, stderr: stream } };
}
