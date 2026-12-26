import fs from "fs";
import path from "path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import * as schema from "@/lib/db/schema";
import { setDbForTesting, type AppDatabase } from "@/lib/db";

export interface TestDbContext {
  db: AppDatabase;
  backend: "postgres" | "pglite";
  cleanup: () => Promise<void>;
}

/**
 * Boots a real PostgreSQL environment for integration tests.
 * Uses TEST_DATABASE_URL when provided; otherwise runs an embedded in-memory PostgreSQL (PGlite)
 * with the exact Drizzle SQL migrations generated in ./drizzle.
 */
export async function createTestDatabase(): Promise<TestDbContext> {
  const migrationsFolder = path.resolve(process.cwd(), "drizzle");
  if (!fs.existsSync(migrationsFolder)) {
    throw new Error(
      "Missing ./drizzle migrations folder. Run `npm run db:generate` before tests."
    );
  }

  const testUrl = process.env.TEST_DATABASE_URL;
  if (testUrl) {
    const pool = new Pool({
      connectionString: testUrl,
      ssl: testUrl.includes("sslmode=require") || testUrl.includes("neon.tech")
        ? { rejectUnauthorized: true }
        : undefined,
    });
    const db = drizzlePg(pool, { schema });
    await migratePg(db, { migrationsFolder });
    setDbForTesting(db);

    return {
      db,
      backend: "postgres",
      cleanup: async () => {
        setDbForTesting(undefined);
        await pool.end();
      },
    };
  }

  const client = new PGlite();
  const db = drizzlePglite(client, { schema }) as unknown as AppDatabase;
  await migratePglite(db as unknown as Parameters<typeof migratePglite>[0], {
    migrationsFolder,
  });
  setDbForTesting(db);

  return {
    db,
    backend: "pglite",
    cleanup: async () => {
      setDbForTesting(undefined);
      await client.close();
    },
  };
}
