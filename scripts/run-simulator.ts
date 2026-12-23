import "dotenv/config";
import { tickDeliverySimulator, getStepSeconds } from "../src/modules/delivery/simulator";
import { prisma } from "../src/lib/db/prisma";

const pollIntervalMs = 3000;

async function main() {
  console.log(
    `[simulator] Started Twiggy Genie delivery simulator (step=${getStepSeconds()}s, poll=${pollIntervalMs}ms)`
  );
  const run = async () => {
    try {
      const res = await tickDeliverySimulator();
      if (res.advanced > 0) {
        console.log(
          `[simulator] ${new Date().toISOString()} checked=${res.checked} advanced=${res.advanced}`
        );
      }
    } catch (err) {
      console.error("[simulator] tick error:", err);
    }
  };

  await run();
  setInterval(run, pollIntervalMs);
}

process.on("SIGINT", async () => {
  console.log("\n[simulator] Shutting down...");
  await prisma.$disconnect();
  process.exit(0);
});

main();
