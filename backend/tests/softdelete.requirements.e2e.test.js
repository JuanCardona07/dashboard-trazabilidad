const request = require("supertest");
const app = require("../app");

async function auth() {
  const email = `softreq_${Date.now()}@test.com`;
  const pass = "secret123";
  await request(app).post("/api/auth/register").send({ email, password: pass });
  const login = await request(app)
    .post("/api/auth/login")
    .send({ email, password: pass });
  return login.body.token;
}

describe("Requirements soft delete", () => {
  let token, project, reqItem;

  beforeAll(async () => {
    token = await auth();
    const p = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Papelera Req", description: "Demo" });
    project = p.body.data;

    const r = await request(app)
      .post("/api/requirements")
      .set("Authorization", `Bearer ${token}`)
      .send({ projectId: project.id, code: "REQ-X", title: "Para borrar" });
    reqItem = r.body.data;
  });

  test("soft delete -> no aparece sin includeDeleted", async () => {
    const del = await request(app)
      .delete(`/api/requirements/${reqItem.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(del.status).toBe(200);

    const list1 = await request(app)
      .get("/api/requirements")
      .set("Authorization", `Bearer ${token}`)
      .query({ projectId: project.id });
    expect(list1.status).toBe(200);
    expect(list1.body.data.find((x) => x.id === reqItem.id)).toBeFalsy();

    const list2 = await request(app)
      .get("/api/requirements")
      .set("Authorization", `Bearer ${token}`)
      .query({ projectId: project.id, includeDeleted: true });
    expect(list2.status).toBe(200);
    const found = list2.body.data.find((x) => x.id === reqItem.id);
    expect(found).toBeTruthy();
    expect(found.deletedAt).toBeTruthy();
  });

  test("restore -> vuelve a listado normal", async () => {
    const res = await request(app)
      .post(`/api/requirements/${reqItem.id}/restore`)
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    const list = await request(app)
      .get("/api/requirements")
      .set("Authorization", `Bearer ${token}`)
      .query({ projectId: project.id });
    const found = list.body.data.find((x) => x.id === reqItem.id);
    expect(found).toBeTruthy();
    expect(found.deletedAt).toBeFalsy();
  });

  test("purge -> desaparece para siempre", async () => {
    await request(app)
      .delete(`/api/requirements/${reqItem.id}`)
      .set("Authorization", `Bearer ${token}`);
    const purge = await request(app)
      .delete(`/api/requirements/${reqItem.id}/purge`)
      .set("Authorization", `Bearer ${token}`);
    expect(purge.status).toBe(200);

    const list = await request(app)
      .get("/api/requirements")
      .set("Authorization", `Bearer ${token}`)
      .query({ projectId: project.id, includeDeleted: true });
    expect(list.body.data.find((x) => x.id === reqItem.id)).toBeFalsy();
  });
});
