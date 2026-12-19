import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "./env";

const g = globalThis as unknown as { __prisma?: PrismaClient | null };

/** Prisma client, or null when DATABASE_URL is not configured (wallet still works without it). */
export function db(): PrismaClient | null {
  if (g.__prisma !== undefined) return g.__prisma;
  const url = env().DATABASE_URL;
  g.__prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;
  return g.__prisma;
}
