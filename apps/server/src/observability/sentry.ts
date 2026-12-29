import {
  defaultStackParser,
  makeNodeTransport,
  NodeClient,
} from "@sentry/nestjs";
import type { TAttempt } from "./request-context";
import type { safeCause } from "./safe-cause";

export type TTransport = typeof makeNodeTransport;
export type THttpFailure = {
  method: string;
  route: string;
  statusCode: number;
};

export function createReporter(
  environment: string,
  release: string,
  transport: TTransport = makeNodeTransport,
) {
  const dsn = process.env.SENTRY_DSN;
  if (
    !dsn ||
    (process.env.NODE_ENV === "test" && transport === makeNodeTransport)
  )
    return;
  // One explicit client, no automatic framework, process or request integrations.
  const client = new NodeClient({
    dsn,
    environment,
    release,
    transport,
    integrations: [],
    // Use the same safe filename for the plugin injection stack and exception frames.
    stackParser: (stack) =>
      defaultStackParser(stack).map((frame) => ({
        ...frame,
        filename: frame.filename === __filename ? "server.js" : frame.filename,
      })),
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
      frameContextLines: 0,
    },
    sendClientReports: false,
    maxBreadcrumbs: 0,
    beforeBreadcrumb: () => null,
    beforeSend({ event_id, timestamp, exception, tags, contexts, debug_meta }) {
      return {
        type: undefined,
        event_id,
        timestamp,
        environment,
        release,
        platform: "node",
        level: "error",
        exception,
        tags: tags?.requestId
          ? { requestId: tags.requestId, category: tags.category }
          : undefined,
        contexts: contexts?.http ? { http: contexts.http } : undefined,
        debug_meta,
      };
    },
  });
  client.init();
  return {
    capture(
      cause: ReturnType<typeof safeCause>,
      attempt?: Readonly<TAttempt>,
      http?: THttpFailure,
    ) {
      const frames = cause.frames.toReversed();
      return client.captureEvent({
        exception: {
          values: [
            {
              type: cause.errorType,
              value: cause.errorMessage,
              stacktrace: { frames },
            },
          ],
        },
        tags: attempt
          ? { requestId: attempt.requestId, category: attempt.category }
          : undefined,
        contexts: http
          ? { http: { ...http, answerCount: attempt?.answerCount } }
          : undefined,
      });
    },
    flush: () => client.flush(1500),
  };
}
