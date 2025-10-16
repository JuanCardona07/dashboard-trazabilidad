const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const total = await prisma.project.count();
  if (total > 0) {
    console.log("Ya existen ${total} proyectos. Nada que seedear. ");
    return;
  }

  const demo = [
    { name: "Portal clientes", description: "Onboarding, pagos y soporte" },
    { name: "App QA interna", description: "Gestión de casos y evidencias" },
    { name: "Dashboard ejecutivo", description: "KPIs de lanzamiento" },
  ];

  await prisma.projects.createMany({ data: demo });
  console.log("Seeds de proyectos insertados");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
