const request = require("supertest");
const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");
const app = require("../app");

const prisma = new PrismaClient();

function sign(userId) {
  const secret = process.env.JWT_SECRET || "testsecret";
  return jwt.sign({ userId }, secret, { expiresIn: "1h" });
}

describe("E2E: Projects CRUD", () => {
  let user, token;

  beforeAll(async () => {
    await prisma.traceability.deleteMany({});
    await prisma.test.deleteMany({});
    await prisma.requirement.deleteMany({});
    await prisma.project.deleteMany({});
    await prisma.user.deleteMany({});

    user = await prisma.user.create({
      data: {
        email: `qa_proj_${Date.now()}@example.com`,
        password: "hash",
        role: "ADMIN",
        isActive: true,
      },
    });
    token = sign(user.id);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  test("CRUD básico de proyectos (list + create + delete)", async () => {
    const list0 = await request(app)
      .get("/api/projects")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);

    expect(Array.isArray(list0.body.data || [])).toBe(true);

    const create = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Proyecto Test", description: "Demo" });

    expect(create.status).toBe(201);
    const id = create.body.data.id;
    expect(id).toBeTruthy();

    const list1 = await request(app)
      .get("/api/projects")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);

    const ids = (list1.body.data || []).map((p) => p.id);
    expect(ids).toContain(id);

    const del = await request(app)
      .delete(`/api/projects/${id}`)
      .set("Authorization", `Bearer ${token}`)
      .expect(200);

    expect(del.body.success).toBe(true);
  });
});
