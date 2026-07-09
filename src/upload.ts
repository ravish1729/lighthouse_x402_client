import "dotenv/config";
import { statSync, openAsBlob } from "fs";
import { basename } from "path";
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

// ── Upload ───────────────────────────────────────────────────────────────────

async function upload(filePath: string): Promise<void> {
  const fileName = basename(filePath);
  const stats = statSync(filePath);
  const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);

  log("Starting upload", {
    fileName,
    fileSizeBytes: stats.size,
    fileSizeMB: sizeMB,
    serverUrl: SERVER_URL,
    wallet: signer.address,
    debug: DEBUG,
  });

  const fileBlob = await openAsBlob(filePath);

  log("Uploading (x402 payment will be handled automatically)…");

  const start = Date.now();
  const response = await fetchWithPayment(`${SERVER_URL}/api/upload`, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(stats.size),
      "x-file-name": fileName,
    },
    body: fileBlob,
  });
  const duration = Date.now() - start;

  const responseText = await response.text();

  log(`Response received`, {
    status: response.status,
    durationMs: duration,
  });

  logDebug("Response body", { body: responseText });

  if (!response.ok) {
    logError(`Upload failed with status ${response.status}`, {
      body: responseText,
    });

    if (response.status === 402) {
      const paymentHeader = response.headers.get("PAYMENT-REQUIRED");
      if (paymentHeader) {
        logError("Payment was required but x402 flow did not complete. PAYMENT-REQUIRED header present.");
        try {
          const decoded = JSON.parse(Buffer.from(paymentHeader, "base64").toString());
          logError("Payment requirements:", decoded);
        } catch {
          logError("Could not decode PAYMENT-REQUIRED header");
        }
      } else {
        logError("Got 402 but no PAYMENT-REQUIRED header — server may not be configured correctly");
      }
    }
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

  // Decode the PAYMENT-RESPONSE header to get the settlement tx hash.
  // The x402 facilitator settles the payment on-chain AFTER the upload
  // handler completes, and returns the tx hash in this response header.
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

  const networkId = "8453"; // Base Mainnet — change to 84532 for Sepolia
  const explorerBase =
    networkId === "8453" ? "https://basescan.org" : "https://sepolia.basescan.org" ;

  log("Upload successful!", {
    id: result.id,
    cid: result.cid,
    fileName: result.fileName,
    mimeType: result.mimeType,
    fileSizeBytes: result.fileSizeBytes,
    storagePeriodDays: result.storagePeriodDays,
    expiresAt: result.expiresAt,
    publicKey: result.publicKey,
    ipfsUrl: result.ipfsUrl,
    ...(payer && { payer }),
    ...(txHash && { txHash }),
    ...(txHash && { txUrl: `${explorerBase}/tx/${txHash}` }),
  });

  log("Save your file ID for renewals:", { id: result.id });
}

// ── CLI ──────────────────────────────────────────────────────────────────────

const filePath = process.argv[2];

if (!filePath) {
  console.log("Usage: npm run upload -- <file-path>\n");
  console.log("Example:");
  console.log("  npm run upload -- ./photo.png");
  console.log("  npm run upload -- /path/to/document.pdf\n");
  console.log("Enable debug logging:");
  console.log("  DEBUG=true npm run upload -- ./photo.png\n");
  process.exit(1);
}

upload(filePath).catch((err) => {
  logError("Unhandled error", {
    message: err.message || String(err),
    stack: err.stack,
  });
  process.exit(1);
});
