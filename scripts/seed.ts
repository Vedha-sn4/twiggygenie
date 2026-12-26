import { closeDb, getDb } from "../src/lib/db";
import { seedDatabaseFromDataset } from "../src/lib/db/seed-core";

async function main() {
  const db = getDb();
  try {
    console.log("=== Twiggy Genie Idempotent Database Seed ===");
    const report = await seedDatabaseFromDataset(db);

    console.log(`Source directory: ${report.datasetDir}`);
    console.log(
      `Restaurants valid/source: ${report.restaurantsValidCount}/${report.restaurantsSourceCount}`
    );
    console.log(
      `Dishes valid/source:      ${report.dishesValidCount}/${report.dishesSourceCount}`
    );
    console.log(
      `Upserted: ${report.restaurantsImportedOrUpdated} restaurants, ${report.dishesImportedOrUpdated} dishes`
    );
    console.log(`Invalid records reported: ${report.invalidCount}`);

    if (report.issues.length > 0) {
      console.error("\n--- Records Skipped Due To Validation Errors ---");
      for (const issue of report.issues) {
        console.error(
          `[${issue.entity}] index=${issue.index} id=${issue.id}: ${issue.reason}`
        );
      }
    }

    console.log(
      `\nFinal DB counts: ${report.finalCounts.restaurants} restaurants, ${report.finalCounts.dishes} dishes`
    );

    if (report.invalidCount > 0) {
      process.exitCode = 1;
    }
  } finally {
    await closeDb();
  }
}

main().catch((error) => {
  console.error("Seed failed:", error);
  process.exit(1);
});
