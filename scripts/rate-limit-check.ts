import { MemoryRateLimiter } from "@klikn/agent";

const phone = "+919800000010";
const limiter = new MemoryRateLimiter("Asia/Kolkata");

for (let i = 1; i <= 6; i += 1) {
  try {
    await limiter.consume(phone, "vendorChecks", 5);
    console.log(`vendor check ${i}: allowed`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "blocked";
    console.log(`vendor check ${i}: ${message}`);
    if (i !== 6) process.exit(1);
  }
}
