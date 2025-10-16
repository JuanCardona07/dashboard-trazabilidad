const request = require("supertest");
const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");
const app = require("../app");

const prisma = new PrismaClient();

function sign(userId) {
  const secret = process.env.JWT_SECRET || "testsecret";
  return jwt.sign({ userId }, secret, { expiresIn: "1h" });
}

describe("E2E: /api/requirements CSV & validation", () => {
  let user, project, token;

  beforeAll(async () => {
    await prisma.traceability.deleteMany({});
    await prisma.test.deleteMany({});
    await prisma.requirement.deleteMany({});
    await prisma.project.deleteMany({});
    await prisma.user.deleteMany({});

    user = await prisma.user.create({
      data: {
        email: `qa_req_${Date.now()}@example.com`,
        password: "hash",
        role: "ADMIN",
        isActive: true,
      },
    });
    project = await prisma.project.create({
      data: {
        name: "Proj CSV Req",
        description: "E2E",
        createdById: user.id,
      },
    });
    // 3 requisitos de prueba
    await prisma.requirement.createMany({
      data: [
        {
          projectId: project.id,
          code: "REQ-001",
          title: "Login",
          priority: "HIGH",
          status: "DRAFT",
        },
        {
          projectId: project.id,
          code: "REQ-002",
          title: "Logout",
          priority: "MEDIUM",
          status: "APPROVED",
        },
        {
          projectId: project.id,
          code: "REQ-003",
          title: "List",
          priority: "LOW",
          status: "IMPLEMENTED",
        },
      ],
    });

    token = sign(user.id);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  test("GET /api/requirements?format=csv devuelve CSV con attachment", async () => {
    const res = await request(app)
      .get("/api/requirements")
      .set("Authorization", `Bearer ${token}`)
      .query({ projectId: project.id, format: "csv" })
      .expect(200);

    expect(res.headers["content-type"]).toMatch(/text\/csv/);
    expect(res.headers["content-disposition"]).toMatch(/attachment/);
    expect(res.text).toContain(
      "Código,Título,Descripción,Prioridad,Estado,Creado,Actualizado"
    );
    expect(res.text).toContain("REQ-001"); // contenido
  });

  test("GET /api/requirements con sort inválido => 400", async () => {
    const res = await request(app)
      .get("/api/requirements")
      .set("Authorization", `Bearer ${token}`)
      .query({ projectId: project.id, sort: "foo" })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toBeTruthy();
  });
});
