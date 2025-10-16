const request = require("supertest");
const app = require("../app");
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

describe("Clone Project E2E", () => {
  let token, projectId;
  beforeAll(async () => {
    const email = "clone@test.com";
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
      .send({ name: "Original" });
    projectId = p.body.data.id;

    const r = await prisma.requirement.create({
      data: {
        projectId,
        code: "REQ-1",
        title: "R1",
        priority: "MEDIUM",
        status: "DRAFT",
      },
    });
    const t = await prisma.test.create({
      data: { projectId, name: "T1", status: "PENDING", testType: "UNIT" },
    });
    await prisma.traceability.create({
      data: {
        projectId,
        requirementId: r.id,
        testId: t.id,
        coveragePercentage: 100,
      },
    });
  });

  it("clona un proyecto con entidades", async () => {
    const res = await request(app)
      .post(`/api/projects/${projectId}/clone`)
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(201);
    const newId = res.body.data.id;

    const reqs = await prisma.requirement.count({
      where: { projectId: newId },
    });
    const tests = await prisma.test.count({ where: { projectId: newId } });
    const links = await prisma.traceability.count({
      where: { projectId: newId },
    });

    expect(reqs).toBe(1);
    expect(tests).toBe(1);
    expect(links).toBe(1);
  });
});
