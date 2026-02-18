# x402 Lighthouse Client

Upload files to [Lighthouse](https://www.lighthouse.storage/) IPFS storage and pay with USDC on Base using the [x402](https://docs.cdp.coinbase.com/x402/quickstart-for-buyers) payment protocol.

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
 │                               │ ◄──────── 200 { cid, ipfsUrl}│
 │                               │                              │
 │ ◄── CID: QmXoypiz…           │                              │
```

The x402 client library handles the entire payment flow automatically. You just run the upload command — it sends the file, receives the price, pays USDC on-chain, and retries with payment proof.

Files are opened as a `Blob` via `openAsBlob` — they stream from disk on each send, so even large files don't load into memory.

## Prerequisites

- **Node.js** v20+
- A wallet with **USDC on Base Sepolia** (testnet) or **Base mainnet**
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
# Your wallet private key (must have USDC on Base Sepolia)
PRIVATE_KEY=0xYourPrivateKeyHere

# Server URL
SERVER_URL=http://localhost:12000
```

## Usage

### Upload a file

```bash
npm run upload -- ./photo.png
```

Output:

```
File:    photo.png
Size:    2048000 bytes (1.95 MB)
Server:  http://localhost:12000
Wallet:  0xYourWalletAddress

Uploading (x402 payment will be handled automatically)…

Upload successful!

  CID:      QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco
  File:     photo.png
  Size:     2048000 bytes
  IPFS URL: https://gateway.lighthouse.storage/ipfs/QmXoypiz...
  Wallet:   0xYourWalletAddress
```

### Check price before uploading

```bash
# Check price for a 10 MB file
npm run price -- 10485760
```

Output:

```
Price quote from http://localhost:12000

  File size:   10485760 bytes (10 MB)
  Rate:        $0.004 / MB
  Total price: $0.040000 USDC
  Network:     eip155:84532
  Pay to:      0xRecipientAddress
```

## Using in Your Own Code

You can import the same pattern in your own Node.js / TypeScript project:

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

const response = await fetchWithPayment("http://localhost:12000/api/upload", {
  method: "POST",
  headers: {
    "Content-Type": "application/octet-stream",
    "Content-Length": String(fileSize),
    "x-file-name": "myfile.pdf",
  },
  body: fileBlob,
});

const { cid, ipfsUrl } = await response.json();
console.log("Uploaded:", ipfsUrl);
```

## References

- [x402 Quickstart for Buyers](https://docs.cdp.coinbase.com/x402/quickstart-for-buyers)
- [@x402/fetch on npm](https://www.npmjs.com/package/@x402/fetch)
- [Lighthouse Gateway](https://gateway.lighthouse.storage/)
