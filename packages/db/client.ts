import { neon, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

// CI only: send HTTP queries to a local Postgres behind
// local-neon-http-proxy (see .github/workflows/ci.yml). Unset elsewhere,
// so the driver uses its default *.neon.tech endpoint.
if (process.env.NEON_FETCH_ENDPOINT) {
  neonConfig.fetchEndpoint = process.env.NEON_FETCH_ENDPOINT;
}

const sql = neon(process.env.DATABASE_URL!);

export const db = drizzle(sql, { schema });
