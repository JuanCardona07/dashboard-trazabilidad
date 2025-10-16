const { PrismaClient } = require("@prisma/client");

const g = globalThis;
const prisma =
  g.__PRISMA__ ||
  new PrismaClient({
    log: process.env.NODE_ENV === "test" ? ["error"] : ["warn", "error"],
  });

if (process.env.NODE_ENV !== "production") {
  g.__PRISMA__ = prisma;
}

module.exports = prisma;
