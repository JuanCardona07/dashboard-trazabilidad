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

describe("Bulk Requirements E2E", () => {
  let token;
  let projectId;
  let reqIds = [];

  beforeAll(async () => {
    const auth = await authPair();
    token = auth.token;

    const p = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "P Bulk R", description: "" });
    projectId = p.body.data.id;

    // crear 4 requisitos
    for (let i = 1; i <= 4; i++) {
      const r = await request(app)
        .post("/api/requirements")
        .set("Authorization", `Bearer ${token}`)
        .send({
          projectId,
          code: `REQ-${i}`,
          title: `Req ${i}`,
          priority: i % 2 ? "LOW" : "MEDIUM",
          status: "DRAFT",
        });
      reqIds.push(r.body.data.id);
    }
  });

  it("bulk status -> IMPLEMENTED", async () => {
    const res = await request(app)
      .post("/api/requirements/bulk")
      .set("Authorization", `Bearer ${token}`)
      .send({
        projectId,
        op: "status",
        value: "IMPLEMENTED",
        ids: reqIds.slice(0, 3),
      });

    expect(res.status).toBe(200);

    const list = await request(app)
      .get("/api/requirements")
      .set("Authorization", `Bearer ${token}`)
      .query({ projectId, pageSize: 50 });

    const changed = list.body.data.filter((r) => r.status === "IMPLEMENTED");
    expect(changed.length).toBeGreaterThanOrEqual(3);
  });

  it("bulk priority -> HIGH", async () => {
    const res = await request(app)
      .post("/api/requirements/bulk")
      .set("Authorization", `Bearer ${token}`)
      .send({
        projectId,
        op: "priority",
        value: "HIGH",
        ids: reqIds.slice(1, 4),
      });

    expect(res.status).toBe(200);

    const list = await request(app)
      .get("/api/requirements")
      .set("Authorization", `Bearer ${token}`)
      .query({ projectId, pageSize: 50 });

    const changed = list.body.data.filter((r) => r.priority === "HIGH");
    expect(changed.length).toBeGreaterThanOrEqual(3);
  });

  it("bulk delete", async () => {
    const res = await request(app)
      .post("/api/requirements/bulk")
      .set("Authorization", `Bearer ${token}`)
      .send({ projectId, op: "delete", ids: reqIds.slice(0, 2) });

    expect(res.status).toBe(200);

    const list = await request(app)
      .get("/api/requirements")
      .set("Authorization", `Bearer ${token}`)
      .query({ projectId, pageSize: 50 });

    const idsLeft = new Set(list.body.data.map((r) => r.id));
    expect(idsLeft.has(reqIds[0])).toBe(false);
    expect(idsLeft.has(reqIds[1])).toBe(false);
  });
});
