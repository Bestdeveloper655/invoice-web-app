import { privateUrl } from "./privateUrl";

/**
 * Browser error reports through Sentry. With no DSN the library is never even
 * downloaded.
 */
const DSN = process.env.NEXT_PUBLIC_SENTRY_DSN ?? "";

let loading: Promise<typeof import("@sentry/browser")> | null = null;

export function startMonitoring(): typeof loading {
  if (!DSN || typeof window === "undefined") return null;
  loading ??= import("@sentry/browser").then((sentry) => {
    sentry.init({
      dsn: DSN,
      // Everything here defaults to on. Requests and responses on this site are
      // people's invoices, so only the error itself is sent.
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
        stackFrameVariables: false,
      },
      // Breadcrumbs record what was clicked and requested, which on this site
      // means people's clients and invoices.
      maxBreadcrumbs: 0,
      beforeSend(event) {
        if (event.request) {
          event.request = { url: event.request.url && privateUrl(event.request.url) };
        }
        if (event.transaction) event.transaction = privateUrl(event.transaction);
        return event;
      },
    });
    return sentry;
  });
  return loading;
}

/** Report an error that was caught, such as by an error page. */
export function report(error: unknown): void {
  void startMonitoring()?.then((sentry) => sentry.captureException(error));
}
