const request = require("supertest");
const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");
const app = require("../app");

const prisma = new PrismaClient();

function sign(userId) {
  const secret = process.env.JWT_SECRET || "testsecret";
  return jwt.sign({ userId }, secret, { expiresIn: "1h" });
}

describe("E2E: /api/tests CSV & validation", () => {
  let user, project, token;

  beforeAll(async () => {
    await prisma.traceability.deleteMany({});
    await prisma.test.deleteMany({});
    await prisma.requirement.deleteMany({});
    await prisma.project.deleteMany({});
    await prisma.user.deleteMany({});

    user = await prisma.user.create({
      data: {
        email: `qa_tests_${Date.now()}@example.com`,
        password: "hash",
        role: "ADMIN",
        isActive: true,
      },
    });
    project = await prisma.project.create({
      data: {
        name: "Proj CSV Tests",
        description: "E2E",
        createdById: user.id,
      },
    });
    await prisma.test.createMany({
      data: [
        {
          projectId: project.id,
          name: "Should login",
          status: "PASSED",
          testType: "INTEGRATION",
        },
        {
          projectId: project.id,
          name: "Should logout",
          status: "FAILED",
          testType: "UNIT",
        },
      ],
    });

    token = sign(user.id);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  test("GET /api/tests?format=csv devuelve CSV con attachment", async () => {
    const res = await request(app)
      .get("/api/tests")
      .set("Authorization", `Bearer ${token}`)
      .query({ projectId: project.id, format: "csv" })
      .expect(200);

    expect(res.headers["content-type"]).toMatch(/text\/csv/);
    expect(res.headers["content-disposition"]).toMatch(/attachment/);
    expect(res.text).toContain(
      "Nombre,Descripción,Tipo de prueba,Estado,Creado,Actualizado"
    );
    expect(res.text).toContain("Should login");
  });

  test("GET /api/tests con sort inválido => 400", async () => {
    const res = await request(app)
      .get("/api/tests")
      .set("Authorization", `Bearer ${token}`)
      .query({ projectId: project.id, sort: "not_a_field" })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toBeTruthy();
  });
});
