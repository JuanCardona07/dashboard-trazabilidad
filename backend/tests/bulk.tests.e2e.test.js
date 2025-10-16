const request = require("supertest");
const app = require("../app");

async function authPair() {
  const email = `u_${Date.now()}@ex.com`;
  const pass = "secret123";
  await request(app).post("/api/auth/register").send({ email, password: pass });
  const login = await request(app)
    .post("/api/auth/login")
    .send({ email, password: pass });
  return { token: login.body?.token, user: login.body?.user };
}

describe("Bulk Tests E2E", () => {
  let token;
  let projectId;
  let testIds = [];

  beforeAll(async () => {
    const auth = await authPair();
    token = auth.token;

    const p = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "P Bulk T", description: "" });
    projectId = p.body.data.id;

    // crear 4 tests
    for (let i = 1; i <= 4; i++) {
      const r = await request(app)
        .post("/api/tests")
        .set("Authorization", `Bearer ${token}`)
        .send({
          projectId,
          name: `Test ${i}`,
          description: "",
          status: "PENDING",
          testType: i % 2 ? "UNIT" : "INTEGRATION",
        });
      testIds.push(r.body.data.id);
    }
  });

  it("bulk status -> PASSED", async () => {
    const res = await request(app)
      .post("/api/tests/bulk")
      .set("Authorization", `Bearer ${token}`)
      .send({
        projectId,
        op: "status",
        value: "PASSED",
        ids: testIds.slice(0, 3),
      });

    expect(res.status).toBe(200);

    const list = await request(app)
      .get("/api/tests")
      .set("Authorization", `Bearer ${token}`)
      .query({ projectId, pageSize: 50 });

    const changed = list.body.data.filter((t) => t.status === "PASSED");
    expect(changed.length).toBeGreaterThanOrEqual(3);
  });

  it("bulk delete", async () => {
    const res = await request(app)
      .post("/api/tests/bulk")
      .set("Authorization", `Bearer ${token}`)
      .send({ projectId, op: "delete", ids: testIds.slice(1, 3) });

    expect(res.status).toBe(200);

    const list = await request(app)
      .get("/api/tests")
      .set("Authorization", `Bearer ${token}`)
      .query({ projectId, pageSize: 50 });

    const idsLeft = new Set(list.body.data.map((t) => t.id));
    expect(idsLeft.has(testIds[1])).toBe(false);
    expect(idsLeft.has(testIds[2])).toBe(false);
  });
});
