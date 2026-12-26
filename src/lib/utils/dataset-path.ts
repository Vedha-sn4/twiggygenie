import fs from "fs";
import path from "path";

/**
 * Resolves the untouched competition dataset directory without duplicating or moving files.
 * Checks DATASET_DIR env var, then ./twiggy_genie_v1 (current extracted folder), then ./dataset.
 */
export function resolveDatasetDir(baseDir: string = process.cwd()): string {
  const candidates = [
    process.env.DATASET_DIR,
    path.join(baseDir, "twiggy_genie_v1"),
    path.join(baseDir, "dataset"),
  ].filter((p): p is string => Boolean(p && p.trim().length > 0));

  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    if (
      fs.existsSync(path.join(resolved, "restaurants.json")) &&
      fs.existsSync(path.join(resolved, "dishes.json"))
    ) {
      return resolved;
    }
  }

  throw new Error(
    `Could not locate dataset JSON files. Checked: ${candidates.join(", ")}`
  );
}
