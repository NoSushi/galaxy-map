import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@shared/schema";

const databaseUrl = process.env.CUSTOM_DATABASE_URL || process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL must be set.");
}

// Standard PostgreSQL driver over TCP: works with Neon (sslmode=require in the
// URL) and with a plain local Postgres for development. One small pool is
// shared by the ORM and the session store.
//
// sslmode=require is upgraded to verify-full: that is what pg does today
// (verify the server certificate), made explicit so a future pg major version
// can't silently weaken it to "encrypt without verifying".
export const pool = new pg.Pool({
  connectionString: databaseUrl.replace(/([?&])sslmode=require\b/, "$1sslmode=verify-full"),
  max: 5,
});

export const db = drizzle({ client: pool, schema });
