import { runInNewContext } from "node:vm";
import { classifyDatabaseError } from "./database-error";

it.each([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EPIPE",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "EAI_AGAIN",
  "08000",
  "08001",
  "08003",
  "08006",
  "57P01",
  "57P02",
  "57P03",
  "53300",
])("recognizes temporary connection failure %s", (code) => {
  expect(classifyDatabaseError(Object.assign(new Error(), { code }))).toBe(
    "connection",
  );
});

it.each([
  ["timeout exceeded when trying to connect", "acquisition"],
  ["Connection terminated due to connection timeout", "acquisition"],
  ["timeout expired", "acquisition"],
  ["Connection terminated unexpectedly", "connection"],
  ["timeout expired while reading", "unexpected"],
  ["canceling statement due to statement timeout", "unexpected"],
])("checks the exact uncoded pg message %s", (message, expected) => {
  expect(classifyDatabaseError(new Error(message))).toBe(expected);
});

it.each([
  ["57014", "canceling statement due to statement timeout", "statement"],
  ["57014", "canceling statement due to user request", "unexpected"],
  ["42601", "timeout expired", "unexpected"],
  ["28P01", "password authentication failed", "unexpected"],
])("distinguishes %s %s", (code, message, expected) => {
  expect(
    classifyDatabaseError(Object.assign(new Error(message), { code })),
  ).toBe(expected);
});

it("recognizes network errors raised outside the application realm", () => {
  const error = runInNewContext(
    'Object.assign(new Error(), {code:"ECONNREFUSED"})',
  );
  expect(classifyDatabaseError(error)).toBe("connection");
});
