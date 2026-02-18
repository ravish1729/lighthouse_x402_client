const DEBUG = process.env.DEBUG === "true";

export function log(message: string, data?: Record<string, unknown>) {
  const ts = new Date().toISOString();
  if (data) {
    console.log(`${ts} [upload] ${message}`, JSON.stringify(data, null, 2));
  } else {
    console.log(`${ts} [upload] ${message}`);
  }
}

export function logDebug(message: string, data?: Record<string, unknown>) {
  if (!DEBUG) return;
  const ts = new Date().toISOString();
  if (data) {
    console.log(`${ts} [debug]  ${message}`, JSON.stringify(data, null, 2));
  } else {
    console.log(`${ts} [debug]  ${message}`);
  }
}

export function logError(message: string, data?: Record<string, unknown>) {
  const ts = new Date().toISOString();
  if (data) {
    console.error(`${ts} [error]  ${message}`, JSON.stringify(data, null, 2));
  } else {
    console.error(`${ts} [error]  ${message}`);
  }
}

export function createDebugFetch(): typeof fetch {
  let requestCount = 0;

  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    requestCount++;
    const id = requestCount;

    const url = input instanceof Request ? input.url : input.toString();
    const method = init?.method || (input instanceof Request ? input.method : "GET");

    logDebug(`→ Request #${id}: ${method} ${url}`);

    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const reqHeaders: Record<string, string> = {};
    headers.forEach((v, k) => {
      if (k.toLowerCase() === "payment-signature" || k.toLowerCase() === "x-payment") {
        reqHeaders[k] = v.substring(0, 60) + "…";
      } else {
        reqHeaders[k] = v;
      }
    });
    logDebug(`  Request #${id} headers:`, reqHeaders);

    const start = Date.now();
    const response = await fetch(input, init);
    const duration = Date.now() - start;

    logDebug(`← Response #${id}: ${response.status} (${duration}ms)`);

    const resHeaders: Record<string, string> = {};
    response.headers.forEach((v, k) => {
      if (k.toLowerCase() === "payment-required") {
        resHeaders[k] = v.substring(0, 80) + "…";
        try {
          const decoded = JSON.parse(Buffer.from(v, "base64").toString());
          logDebug(`  Response #${id} PAYMENT-REQUIRED (decoded):`, {
            x402Version: decoded.x402Version,
            error: decoded.error,
            accepts: decoded.accepts?.map((a: Record<string, unknown>) => ({
              scheme: a.scheme,
              network: a.network,
              maxAmountRequired: a.maxAmountRequired,
              resource: a.resource,
              payTo: a.payTo,
            })),
          });
        } catch {
          logDebug(`  Response #${id} PAYMENT-REQUIRED (raw, decode failed): ${v.substring(0, 120)}`);
        }
      } else {
        resHeaders[k] = v;
      }
    });
    logDebug(`  Response #${id} headers:`, resHeaders);

    return response;
  };
}

export { DEBUG };
