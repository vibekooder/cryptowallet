import { db } from "@/lib/server/db";
import { redis } from "@/lib/server/redis";
import { json } from "@/lib/server/http";

export async function GET() {
  const d = db();
  let database: "ok" | "down" | "not_configured" = "not_configured";
  if (d) database = await d.$queryRaw`SELECT 1`.then(() => "ok" as const).catch(() => "down" as const);
  const r = redis();
  const cache = !r ? "not_configured" : r.status === "ready" ? "ok" : "down";
  return json({ status: "ok", database, cache }, { status: database === "down" ? 503 : 200 });
}
