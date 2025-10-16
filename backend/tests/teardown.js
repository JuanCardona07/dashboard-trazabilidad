module.exports = async () => {
  try {
    jest.useRealTimers?.();
    jest.clearAllTimers?.();
  } catch {}
  try {
    const singleton = require("../prisma");
    if (singleton?.prisma?.$disconnect) await singleton.prisma.$disconnect();
    else if (singleton?.default?.$disconnect)
      await singleton.default.$disconnect();
  } catch {}
  await new Promise((r) => setImmediate(r));
};
