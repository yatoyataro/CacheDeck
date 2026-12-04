import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { neon } from "@neondatabase/serverless";
import dotenv from "dotenv";

// Load .env.local first, then .env (matching Vite / Neon CLI behavior)
dotenv.config({ path: resolve(process.cwd(), ".env.local") });
dotenv.config({ path: resolve(process.cwd(), ".env") });

const databaseUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("Missing DATABASE_URL or DATABASE_URL_UNPOOLED in .env / .env.local");
  process.exit(1);
}

/**
 * Split a SQL migration file into executable statements while preserving
 * dollar-quoted PL/pgSQL function bodies ($$ ... $$).
 */
function splitSqlStatements(sqlText: string): string[] {
  const statements: string[] = [];
  let current = "";
  let inSingleQuote = false;
  let inDollarQuote = false;
  let inLineComment = false;

  for (let i = 0; i < sqlText.length; i++) {
    const ch = sqlText[i];
    const next = sqlText[i + 1] ?? "";

    if (inLineComment) {
      current += ch;
      if (ch === "\n") inLineComment = false;
      continue;
    }

    if (!inSingleQuote && !inDollarQuote && ch === "-" && next === "-") {
      inLineComment = true;
      current += ch;
      continue;
    }

    if (!inSingleQuote && ch === "$" && next === "$") {
      inDollarQuote = !inDollarQuote;
      current += "$$";
      i++;
      continue;
    }

    if (!inDollarQuote && ch === "'") {
      // Handle escaped single quote ''
      if (inSingleQuote && next === "'") {
        current += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      current += ch;
      continue;
    }

    if (!inSingleQuote && !inDollarQuote && ch === ";") {
      const trimmed = current.trim();
      if (trimmed.length > 0) {
        statements.push(trimmed);
      }
      current = "";
      continue;
    }

    current += ch;
  }

  const tail = current.trim();
  if (tail.length > 0) {
    statements.push(tail);
  }
  return statements;
}

async function migrate() {
  const sqlPath = resolve(process.cwd(), "neon/migrations/001_initial_schema.sql");
  const migrationSql = readFileSync(sqlPath, "utf8");
  const statements = splitSqlStatements(migrationSql);

  const sql = neon(databaseUrl);
  console.log(`Applying ${statements.length} SQL statements from 001_initial_schema.sql...`);

  for (let i = 0; i < statements.length; i++) {
    const stmt = statements[i];
    await sql.query(stmt);
  }

  const tables = await sql`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
    ORDER BY table_name
  `;

  console.log("Migration complete. Public tables:", tables.map((r) => r.table_name).join(", "));
}

migrate().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
