import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import ws from "ws";
import * as schema from "@shared/schema";

const databaseUrl = process.env.CUSTOM_DATABASE_URL || process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL must be set.");
}

neonConfig.webSocketConstructor = ws;

// One small pool shared by the ORM and the session store.
export const pool = new Pool({ connectionString: databaseUrl, max: 5 });

export const db = drizzle({ client: pool, schema });
