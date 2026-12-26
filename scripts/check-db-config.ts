import { isDatabaseConfigured } from "../src/lib/env";

const configured = isDatabaseConfigured();
console.log(`DATABASE_URL configured: ${configured ? "yes" : "no"}`);

if (!configured) {
  process.exitCode = 1;
}
