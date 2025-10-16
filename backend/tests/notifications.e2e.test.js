const supertest = require("supertest");
const app = require("../app");

function tokenFrom(body) {
  return body?.token || body?.data?.token || body?.accessToken;
}

describe("Notifications - mínimo", () => {
  const request = supertest(app);

  test("Crea notificación por requisito CRITICAL y la lista", async () => {
    const email = `u${Date.now()}@test.com`;
    const pass = "12345678";
    await request.post("/api/auth/register").send({ email, password: pass });
    const login = await request
      .post("/api/auth/login")
      .send({ email, password: pass });
    const token = tokenFrom(login.body);

    const proj = await request
      .post("/api/projects")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "P Notif", description: "x" });
    const projectId = proj.body.data.id;

    await request
      .post("/api/requirements")
      .set("Authorization", `Bearer ${token}`)
      .send({
        projectId,
        code: "REQ-CRIT-1",
        title: "Crit",
        priority: "CRITICAL",
      })
      .expect(201);

    const list = await request
      .get(`/api/notifications?projectId=${projectId}&unread=1`)
      .set("Authorization", `Bearer ${token}`);
    expect(list.status).toBe(200);
    const items = list.body?.data || [];
    expect(
      items.find((x) => (x.title || "").includes("CRITICAL"))
    ).toBeTruthy();
  });
});
