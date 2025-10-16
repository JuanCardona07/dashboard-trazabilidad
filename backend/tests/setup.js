const { execSync } = require("child_process");
const prisma = require("../prismaClient");

jest.setTimeout(300000);

function ensureTestDatabase() {
  const url = process.env.DATABASE_URL || "";
  if (!/_test(\b|$)/i.test(url)) {
    throw new Error(
      `❌ Por seguridad, DATABASE_URL debe apuntar a una base de datos de pruebas (con "_test"). Actual: ${url}`
    );
  }
}

const closers = [];

beforeAll(() => {
  ensureTestDatabase();

  const strategy = (process.env.PRISMA_TEST_RESET || "migrate").toLowerCase();
  const env = {
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: process.env.DATABASE_URL,
  };

  console.log(`🔧 Prisma test reset strategy: ${strategy}`);

  if (strategy === "push") {
    console.log("🔄 Ejecutando: prisma db push --force-reset --skip-generate");
    execSync("npx prisma db push --force-reset --skip-generate", {
      stdio: "inherit",
      shell: true,
      env,
    });
  } else {
    console.log("📦 Ejecutando: prisma migrate deploy");
    execSync("npx prisma migrate deploy", {
      stdio: "inherit",
      shell: true,
      env,
    });
  }

  try {
    const app = require("../app");
    const maybeServer =
      app?.server || app?.listener || app?._server || app?.httpServer;

    if (maybeServer && typeof maybeServer.close === "function") {
      closers.push(() => new Promise((res) => maybeServer.close(res)));
    }
    if (app && typeof app.close === "function") {
      closers.push(() => new Promise((res) => app.close(res)));
    }
    if (
      app &&
      typeof app.ready === "function" &&
      typeof app.close === "function"
    ) {
      closers.push(() => app.close());
    }
    if (app && typeof app.stop === "function") {
      closers.push(() => app.stop());
    }
    if (app && typeof app.shutdown === "function") {
      closers.push(() => app.shutdown());
    }
  } catch {}
});

afterAll(async () => {
  try {
    jest.useRealTimers?.();
    jest.clearAllTimers();
  } catch {}

  for (const close of closers) {
    try {
      await close();
    } catch {}
  }

  try {
    if (prisma?.$disconnect) {
      await prisma.$disconnect();
    }
  } catch {}

  try {
    const maybeGlobal =
      globalThis.prisma ||
      globalThis.PrismaClient ||
      global.prisma ||
      (globalThis.__app__ && globalThis.__app__.prisma);

    if (maybeGlobal?.$disconnect) {
      await maybeGlobal.$disconnect();
    }
  } catch {}

  await new Promise((r) => setImmediate(r));
});
