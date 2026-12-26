import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getDatabaseUrl } from "../env";
import * as schema from "./schema";

export type AppDatabase = NodePgDatabase<typeof schema>;

declare global {
  // eslint-disable-next-line no-var
  var __twiggyPgPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __twiggyDbOverride: AppDatabase | undefined;
}

function shouldUseSsl(connectionString: string): boolean {
  if (connectionString.includes("sslmode=disable")) return false;
  if (
    connectionString.includes("sslmode=require") ||
    connectionString.includes("neon.tech") ||
    connectionString.includes("render.com") ||
    connectionString.includes("supabase.co")
  ) {
    return true;
  }
  return process.env.DATABASE_SSL === "true";
}

export function createPool(connectionString: string): Pool {
  return new Pool({
    connectionString,
    max: process.env.NODE_ENV === "production" ? 5 : 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: shouldUseSsl(connectionString) ? { rejectUnauthorized: true } : undefined,
  });
}

export function getPool(): Pool {
  if (!globalThis.__twiggyPgPool) {
    const connectionString = getDatabaseUrl();
    if (!connectionString) {
      throw new Error(
        "DATABASE_URL is not configured. Set it in .env.local or the deployment environment."
      );
    }
    globalThis.__twiggyPgPool = createPool(connectionString);
  }
  return globalThis.__twiggyPgPool;
}

export function getDb(): AppDatabase {
  if (globalThis.__twiggyDbOverride) {
    return globalThis.__twiggyDbOverride;
  }
  return drizzle(getPool(), { schema });
}

export function setDbForTesting(db: AppDatabase | undefined): void {
  globalThis.__twiggyDbOverride = db;
}

export async function closeDb(): Promise<void> {
  if (globalThis.__twiggyPgPool) {
    await globalThis.__twiggyPgPool.end();
    globalThis.__twiggyPgPool = undefined;
  }
}

export { schema };
