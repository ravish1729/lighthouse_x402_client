import "dotenv/config";

const SERVER_URL = process.env.SERVER_URL || "http://localhost:4021";

async function checkPrice(fileSizeBytes: number): Promise<void> {
  const response = await fetch(
    `${SERVER_URL}/api/upload/price?size=${fileSizeBytes}`
  );

  if (!response.ok) {
    const errorBody = await response.text();
    console.error(`Error (${response.status}): ${errorBody}`);
    process.exit(1);
  }

  const data = await response.json();
  console.log(`\nPrice quote from ${SERVER_URL}\n`);
  console.log(`  File size:       ${data.fileSizeBytes} bytes (${data.fileSizeMB} MiB)`);
  console.log(`  Encoded size:    ${data.encodedSizeMiB} MiB (${data.encodedSizeBytes} bytes)`);
  console.log(`  Billable:        ${data.billableMiB} MiB`);
  console.log(`  Rate:            ${data.pricePerMB} / MiB / ${data.storagePeriodDays} days`);
  console.log(`  Facilitator fee: ${data.facilitatorFee}`);
  console.log(`  Total price:     ${data.totalPrice} USDC`);
  console.log(`  Network:         ${data.network}`);
  console.log(`  Pay to:          ${data.payTo}\n`);
}

// ── CLI ──────────────────────────────────────────────────────────────────────

const sizeArg = process.argv[2];

if (!sizeArg) {
  console.log("Usage: npm run price -- <file-size-in-bytes>\n");
  console.log("Examples:");
  console.log("  npm run price -- 1048576      # 1 MB");
  console.log("  npm run price -- 10485760     # 10 MB");
  console.log("  npm run price -- 104857600    # 100 MB\n");
  process.exit(1);
}

const sizeBytes = parseInt(sizeArg);

if (isNaN(sizeBytes) || sizeBytes <= 0) {
  console.error("Error: provide a positive integer for file size in bytes");
  process.exit(1);
}

checkPrice(sizeBytes).catch((err) => {
  console.error("Error:", err.message || err);
  process.exit(1);
});
