import "dotenv/config";
import { x402Client, wrapFetchWithPayment } from "@x402/fetch";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
import { log, logDebug, logError, createDebugFetch, DEBUG } from "./log.js";

// ── Config ───────────────────────────────────────────────────────────────────

const PRIVATE_KEY = process.env.PRIVATE_KEY as `0x${string}`;
const SERVER_URL = process.env.SERVER_URL || "http://localhost:4021";

if (!PRIVATE_KEY) {
  console.error("Error: PRIVATE_KEY is not set in .env");
  process.exit(1);
}

// ── x402 Client Setup ────────────────────────────────────────────────────────

const signer = privateKeyToAccount(PRIVATE_KEY);
const client = new x402Client();
registerExactEvmScheme(client, { signer });

const baseFetch = DEBUG ? createDebugFetch() : fetch;
const fetchWithPayment = wrapFetchWithPayment(baseFetch, client);

// ── Renew ────────────────────────────────────────────────────────────────────

async function renew(fileId: string): Promise<void> {
  log("Starting renewal", {
    fileId,
    serverUrl: SERVER_URL,
    wallet: signer.address,
    debug: DEBUG,
  });

  log("Renewing (x402 payment will be handled automatically)…");

  const start = Date.now();
  const response = await fetchWithPayment(`${SERVER_URL}/api/renew`, {
    method: "POST",
    headers: {
      "x-file-id": fileId,
    },
  });
  const duration = Date.now() - start;

  const responseText = await response.text();

  log(`Response received`, {
    status: response.status,
    durationMs: duration,
  });

  logDebug("Response body", { body: responseText });

  if (!response.ok) {
    logError(`Renewal failed with status ${response.status}`, {
      body: responseText,
    });
    process.exit(1);
  }

  let result: Record<string, unknown>;
  try {
    result = JSON.parse(responseText);
  } catch {
    logError("Failed to parse response as JSON", { body: responseText });
    process.exit(1);
  }

  if (!result.success) {
    logError("Server returned an error", {
      error: result.error,
      message: result.message,
    });
    process.exit(1);
  }

  let txHash = "";
  let payer = "";
  const paymentResponseHeader =
    response.headers.get("PAYMENT-RESPONSE") || response.headers.get("X-PAYMENT-RESPONSE");
  if (paymentResponseHeader) {
    try {
      const settlement = JSON.parse(Buffer.from(paymentResponseHeader, "base64").toString());
      txHash = settlement.transaction || "";
      payer = settlement.payer || "";
      logDebug("Settlement response (decoded PAYMENT-RESPONSE header):", settlement);
    } catch {
      logDebug("Could not decode PAYMENT-RESPONSE header");
    }
  }

  const networkId = "8453";
  const explorerBase =
    networkId === "8453" ? "https://basescan.org" : "https://sepolia.basescan.org";

  log("Renewal successful!", {
    id: result.id,
    cid: result.cid,
    fileName: result.fileName,
    fileSizeBytes: result.fileSizeBytes,
    previousExpiresAt: result.previousExpiresAt,
    expiresAt: result.expiresAt,
    storagePeriodDays: result.storagePeriodDays,
    publicKey: result.publicKey,
    ...(payer && { payer }),
    ...(txHash && { txHash }),
    ...(txHash && { txUrl: `${explorerBase}/tx/${txHash}` }),
  });
}

// ── Check Renewal Price ──────────────────────────────────────────────────────

async function checkRenewPrice(fileId: string): Promise<void> {
  const response = await fetch(`${SERVER_URL}/api/renew/price?id=${fileId}`);

  if (!response.ok) {
    const errorBody = await response.text();
    logError(`Price check failed (${response.status})`, { body: errorBody });
    process.exit(1);
  }

  const data = await response.json();
  console.log(data);
  console.log(`\nRenewal price quote from ${SERVER_URL}\n`);
  console.log(`  File ID:         ${fileId}`);
  console.log(`  File size:       ${data.fileSizeBytes} bytes (${data.fileSizeMB} MiB)`);
  console.log(`  Encoded size:    ${data.encodedSizeMiB} MiB (${data.encodedSizeBytes} bytes)`);
  console.log(`  Billable:        ${data.billableMiB} MiB`);
  console.log(`  Rate:            ${data.pricePerMB} / MiB / ${data.storagePeriodDays} days`);
  console.log(`  Facilitator fee: ${data.facilitatorFee}`);
  console.log(`  Total price:     ${data.totalPrice} USDC`);
  console.log(`  Current expires: ${data.currentExpiresAt ? new Date(data.currentExpiresAt).toISOString() : "N/A"}`);
  console.log(`  Network:         ${data.network}`);
  console.log(`  Pay to:          ${data.payTo}\n`);
}

// ── CLI ──────────────────────────────────────────────────────────────────────

const fileId = process.argv[2];
const priceOnly = process.argv.includes("--price");

if (!fileId) {
  console.log("Usage: npm run renew -- <file-id>\n");
  console.log("Options:");
  console.log("  --price    Only check the renewal price (no payment)\n");
  console.log("Examples:");
  console.log("  npm run renew -- 8f0c1e2a-1234-5678-abcd-1234567890ab");
  console.log("  npm run renew -- 8f0c1e2a-1234-5678-abcd-1234567890ab --price\n");
  process.exit(1);
}

const action = priceOnly ? checkRenewPrice(fileId) : renew(fileId);

action.catch((err) => {
  logError("Unhandled error", {
    message: err.message || String(err),
    stack: err.stack,
  });
  process.exit(1);
});
