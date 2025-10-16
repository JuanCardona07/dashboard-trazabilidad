const request = require("supertest");
const app = require("../app");

let token, projectId;

describe("Project Members E2E", () => {
  beforeAll(async () => {
    const emailOwner = "owner@test.com";
    const pass = "12345678";

    // 1) Registrar owner
    let res = await request(app)
      .post("/api/auth/register")
      .set("Content-Type", "application/json")
      .send({
        email: emailOwner,
        password: pass,
        firstName: "Owner",
        lastName: "Test",
      });
    expect([200, 201]).toContain(res.status);

    // 2) Login owner
    const login = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send({ email: emailOwner, password: pass });
    expect(login.status).toBe(200);
    expect(login.body?.data?.token).toBeTruthy();

    token = login.body.data.token;

    // 3) Crear proyecto
    const p = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${token}`)
      .set("Content-Type", "application/json")
      .send({ name: "P miembros" });

    expect(p.status).toBe(201);
    projectId = p.body?.data?.id || p.body?.data?.project?.id;
    expect(projectId).toBeTruthy();

    // 4) Registrar dev
    res = await request(app)
      .post("/api/auth/register")
      .set("Content-Type", "application/json")
      .send({
        email: "dev@test.com",
        password: pass,
        firstName: "Dev",
        lastName: "User",
      });
    expect([200, 201]).toContain(res.status);
  });

  it("add/list/update/remove member", async () => {
    // add
    let res = await request(app)
      .post(`/api/projects/${projectId}/members`)
      .set("Authorization", `Bearer ${token}`)
      .set("Content-Type", "application/json")
      .send({ email: "dev@test.com", role: "DEVELOPER" });
    expect(res.status).toBe(201);

    // list
    res = await request(app)
      .get(`/api/projects/${projectId}/members`)
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    const member = res.body?.data?.find?.(
      (m) => m.user?.email === "dev@test.com"
    );
    expect(member).toBeTruthy();

    // update
    res = await request(app)
      .patch(`/api/projects/${projectId}/members/${member.userId}`)
      .set("Authorization", `Bearer ${token}`)
      .set("Content-Type", "application/json")
      .send({ role: "QA" });
    expect(res.status).toBe(200);
    expect(res.body?.data?.role).toBe("QA");

    // remove
    res = await request(app)
      .delete(`/api/projects/${projectId}/members/${member.userId}`)
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
  });
});
