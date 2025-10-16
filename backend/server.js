const app = require("./app");

const PORT = process.env.PORT || 5000;

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`
🚀 Servidor corriendo en puerto ${PORT}
📍 URL: http://localhost:${PORT}
🌐 Ambiente: ${process.env.NODE_ENV || "development"}
⏰ Iniciado: ${new Date().toLocaleString()}
    `);
  });

  app.server = server;

  // Graceful shutdown
  process.on("SIGINT", () => {
    console.log("\n🛑 Cerrando servidor...");
    server.close(() => process.exit(0));
  });
  process.on("uncaughtException", (err) => {
    console.error("💥 Uncaught Exception:", err);
    process.exit(1);
  });
  process.on("unhandledRejection", (err) => {
    console.error("💥 Unhandled Rejection:", err);
    process.exit(1);
  });
}

module.exports = app;
