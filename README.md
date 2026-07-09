# x402 Lighthouse Client

Upload files to [Lighthouse](https://www.lighthouse.storage/) / Walrus storage and pay with USDC on Base using the [x402](https://docs.cdp.coinbase.com/x402/quickstart-for-buyers) payment protocol.

Storage is sold as a **yearly plan** priced from Walrus's encoded storage cost. Each file can be **renewed year on year without re-uploading**.

## How It Works

```
You                          x402 Client                     Server
 │                               │                              │
 │  npm run upload -- file.png   │                              │
 │ ─────────────────────────────►│                              │
 │                               │  POST /api/upload + file     │
 │                               │ ────────────────────────────►│
 │                               │ ◄──────── 402 (price + payTo)│
 │                               │                              │
 │                               │  pay USDC on Base (auto)     │
 │                               │                              │
 │                               │  POST /api/upload + payment  │
 │                               │ ────────────────────────────►│
 │                               │ ◄──── 200 { id, cid, expiry}│
 │                               │                              │
 │ ◄── ID + CID + expiresAt     │                              │
```

The x402 client library handles the entire payment flow automatically. You just run the upload command — it sends the file, receives the price, pays USDC on-chain, and retries with payment proof.

Files are opened as a `Blob` via `openAsBlob` — they stream from disk on each send, so even large files don't load into memory.

## Pricing

Price is based on the Walrus **encoded size** (erasure-coded expansion) billed at `$0.0005 / MiB` plus a `$0.001` facilitator fee, for one year of storage.

```
totalPrice = encodedStorageUnits × $0.0005 + $0.001 facilitator fee
```

| Upload size | Encoded (Walrus) | Price (1 year) |
| ----------- | ---------------- | -------------- |
| ~8 MB       | ~98 MiB          | ~$0.050        |
| ~100 MB     | ~1.2 GiB         | ~$0.62         |
| ~1 GB       | ~12 GiB          | ~$6.14         |

## Prerequisites

- **Node.js** v20+
- A wallet with **USDC on Base** (mainnet) or **Base Sepolia** (testnet)
- The x402 Lighthouse upload server running (or a remote URL)

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env`:

```env
# Your wallet private key (must have USDC on Base)
PRIVATE_KEY=0xYourPrivateKeyHere

# Server URL
SERVER_URL=https://x402.lighthouse.storage
```

## Usage

### Upload a file

```bash
npm run upload -- ./photo.png
```

Output:

```
[upload] Starting upload { fileName: "photo.png", fileSizeBytes: 2048000, ... }
[upload] Uploading (x402 payment will be handled automatically)…
[upload] Upload successful! {
  id: "8f0c1e2a-...",
  cid: "QmXoypiz...",
  fileName: "photo.png",
  storagePeriodDays: 365,
  expiresAt: 1785000000000,
  ipfsUrl: "https://gateway.lighthouse.storage/ipfs/QmXoypiz..."
}
[upload] Save your file ID for renewals: { id: "8f0c1e2a-..." }
```

Save the returned `id` — it is required to renew storage later.

### Renew a file (extend storage by another year)

```bash
npm run renew -- 8f0c1e2a-1234-5678-abcd-1234567890ab
```

Only the original uploader wallet can renew. No file is re-uploaded — it just extends the paid-through date.

Check renewal price without paying:

```bash
npm run renew -- 8f0c1e2a-1234-5678-abcd-1234567890ab --price
```

### Check price before uploading

```bash
# Check price for a ~8 MB file
npm run price -- 8048576
```

Output:

```
Price quote from https://x402.lighthouse.storage

  File size:       8048576 bytes (7.6757 MiB)
  Encoded size:    97.3415 MiB (102070000 bytes)
  Billable:        98 MiB
  Rate:            $0.0005 / MiB / 365 days
  Facilitator fee: $0.001000
  Total price:     $0.050000 USDC
  Network:         eip155:8453
  Pay to:          0x78eB394170e06B2307360a24e300973b87093fB9
```

### Debug mode

Enable verbose request/response logging:

```bash
DEBUG=true npm run upload -- ./photo.png
```

## Using in Your Own Code

```typescript
import { x402Client, wrapFetchWithPayment } from "@x402/fetch";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
import { statSync, openAsBlob } from "fs";

// Setup
const signer = privateKeyToAccount("0xYourPrivateKey");
const client = new x402Client();
registerExactEvmScheme(client, { signer });
const fetchWithPayment = wrapFetchWithPayment(fetch, client);

// Upload — openAsBlob streams from disk, no memory buffering
const filePath = "./myfile.pdf";
const fileBlob = await openAsBlob(filePath);
const fileSize = statSync(filePath).size;

const response = await fetchWithPayment("https://x402.lighthouse.storage/api/upload", {
  method: "POST",
  headers: {
    "Content-Type": "application/octet-stream",
    "Content-Length": String(fileSize),
    "x-file-name": "myfile.pdf",
  },
  body: fileBlob,
});

const { id, cid, expiresAt, ipfsUrl } = await response.json();
console.log("Uploaded:", ipfsUrl);
console.log("File ID (save for renewals):", id);
console.log("Expires:", new Date(expiresAt).toISOString());
```

## References

- [x402 Quickstart for Buyers](https://docs.cdp.coinbase.com/x402/quickstart-for-buyers)
- [@x402/fetch on npm](https://www.npmjs.com/package/@x402/fetch)
- [Lighthouse Gateway](https://gateway.lighthouse.storage/)
- [Server repo (walrus-main)](https://github.com/lighthouse-web3/x402/tree/walrus-main)
