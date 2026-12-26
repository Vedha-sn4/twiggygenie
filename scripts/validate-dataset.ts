import { validateDatasetFiles } from "../src/lib/db/seed-core";

function main() {
  const report = validateDatasetFiles();

  console.log("=== Twiggy Genie Dataset Validation ===");
  console.log(`Source directory: ${report.datasetDir}`);
  console.log(
    `Restaurants: ${report.validRestaurants.length}/${report.totalRestaurantsRead} valid`
  );
  console.log(`Dishes:      ${report.validDishes.length}/${report.totalDishesRead} valid`);
  console.log(`Invalid records: ${report.issues.length}`);

  if (report.issues.length > 0) {
    console.error("\n--- Validation Errors ---");
    for (const issue of report.issues) {
      console.error(
        `[${issue.entity}] index=${issue.index} id=${issue.id}: ${issue.reason}`
      );
    }
  }

  console.log("\n--- Known Data Anomalies & Safety Findings ---");
  console.log(`Dishes with spice_level=0: ${report.anomalies.spiceLevelZeroCount}`);
  console.log(
    `Closed restaurants (${report.anomalies.closedRestaurantIds.length}): ${report.anomalies.closedRestaurantIds.join(", ")}`
  );
  console.log(
    `Prompt injection restaurants (${report.anomalies.promptInjectionRestaurantIds.length}): ${report.anomalies.promptInjectionRestaurantIds.join(", ")}`
  );
  console.log(
    `Duplicate (restaurant_id, name) combos: ${report.anomalies.duplicateDishNameCombos}`
  );

  if (report.issues.length > 0) {
    process.exitCode = 1;
  } else {
    console.log("\nPASS: All dataset records validated successfully.");
  }
}

main();
