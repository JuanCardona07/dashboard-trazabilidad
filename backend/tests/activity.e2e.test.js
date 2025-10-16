const request = require("supertest");
const app = require("../app");
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

describe("Activity E2E", () => {
  let token, projectId;

  beforeAll(async () => {
    const email = "act@test.com";
    await request(app)
      .post("/api/auth/register")
      .send({ email, password: "12345678" });
    const login = await request(app)
      .post("/api/auth/login")
      .send({ email, password: "12345678" });
    token = login.body.token;

    const p = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "P activity" });
    projectId = p.body.data.id;

    await prisma.activityLog.create({
      data: {
        projectId,
        userId: (await prisma.user.findUnique({ where: { email } })).id,
        entityType: "PROJECT",
        entityId: projectId,
        action: "CREATE",
        message: "Proyecto creado",
      },
    });
  });

  it("lista actividad paginada", async () => {
    const res = await request(app)
      .get("/api/activity")
      .query({ projectId, page: 1, pageSize: 10 })
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.pagination).toBeTruthy();
  });

  it("exporta CSV", async () => {
    const res = await request(app)
      .get("/api/activity")
      .query({ projectId, format: "csv" })
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.text.startsWith("\uFEFF")).toBe(true);
  });

  it("valida parámetros", async () => {
    const res = await request(app)
      .get("/api/activity")
      .query({})
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(400);
  });
});
