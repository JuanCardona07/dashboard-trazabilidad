const request = require("supertest");
const app = require("../app");

async function registerAndLogin() {
  const email = `user_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2)}@example.com`;
  const password = "secret123";

  const reg = await request(app).post("/api/auth/register").send({
    email,
    password,
    firstName: "Ti",
    lastName: "Zo",
  });
  if (reg.status !== 201) {
    console.error("REGISTER_FAILED", reg.body);
  }
  expect(reg.status).toBe(201);

  const login = await request(app)
    .post("/api/auth/login")
    .send({ email, password });
  expect(login.status).toBe(200);

  // Soporta distintas formas de devolver el token
  const token =
    login.body?.data?.token ?? login.body?.token ?? login.body?.access_token;
  expect(typeof token).toBe("string");

  return token;
}

async function linkPair(token, projectId, requirementId, testId) {
  const res = await request(app)
    .post("/api/traceability/link")
    .set("Authorization", `Bearer ${token}`)
    .send({ projectId, requirementId, testId });
  // 201 si se crea, 409 si ya existía
  expect([201, 409]).toContain(res.status);
  return res;
}

async function linkPairs(token, projectId, pairs) {
  for (const { requirementId, testId } of pairs) {
    await linkPair(token, projectId, requirementId, testId);
  }
}

describe("Traceability CSV export E2E", () => {
  let token;
  let projectId;
  let req1, req2;
  let t1, t2;

  beforeAll(async () => {
    token = await registerAndLogin();

    // Proyecto
    const p = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Proyecto CSV Links", description: "E2E CSV" });
    expect(p.status).toBe(201);
    projectId = p.body.data.id;

    // Requisitos
    const r1 = await request(app)
      .post("/api/requirements")
      .set("Authorization", `Bearer ${token}`)
      .send({
        projectId,
        code: "REQ-C1",
        title: "Login",
        status: "APPROVED",
        priority: "HIGH",
      });
    expect(r1.status).toBe(201);
    req1 = r1.body.data;

    const r2 = await request(app)
      .post("/api/requirements")
      .set("Authorization", `Bearer ${token}`)
      .send({
        projectId,
        code: "REQ-C2",
        title: "Reporte PDF",
        status: "DRAFT",
        priority: "MEDIUM",
      });
    expect(r2.status).toBe(201);
    req2 = r2.body.data;

    // Pruebas
    const tt1 = await request(app)
      .post("/api/tests")
      .set("Authorization", `Bearer ${token}`)
      .send({
        projectId,
        name: "Test login ok",
        testType: "INTEGRATION",
        status: "PASSED",
      });
    expect(tt1.status).toBe(201);
    t1 = tt1.body.data;

    const tt2 = await request(app)
      .post("/api/tests")
      .set("Authorization", `Bearer ${token}`)
      .send({
        projectId,
        name: "Test reporte pendiente",
        testType: "FUNCTIONAL",
        status: "PENDING",
      });
    expect(tt2.status).toBe(201);
    t2 = tt2.body.data;

    // Enlaces (equivalente a bulk-link usando el endpoint /link)
    await linkPairs(token, projectId, [
      { requirementId: req1.id, testId: t1.id },
      { requirementId: req1.id, testId: t2.id },
      { requirementId: req2.id, testId: t1.id },
    ]);
  });

  test("GET /api/traceability?projectId=...&format=csv devuelve CSV", async () => {
    const res = await request(app)
      .get("/api/traceability")
      .set("Authorization", `Bearer ${token}`)
      .set("Accept", "text/csv")
      .query({ projectId, format: "csv" });

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/csv/i);

    const text = res.text || "";
    const lines = text.split(/\r?\n/).filter(Boolean);
    expect(lines.length).toBeGreaterThan(1);

    // cabecera
    const header = lines[0].replace("\uFEFF", "");
    expect(header).toContain("Código requisito");
    expect(header).toContain("Título requisito");
    expect(header).toContain("Nombre prueba");
    expect(header).toContain("Estado prueba");
    expect(header).toContain("Cobertura (%)");
    expect(header).toContain("Creado");
    expect(header).toContain("Actualizado");

    // contenido plausible (códigos/nombres)
    const body = lines.slice(1).join("\n");
    expect(body).toContain("REQ-C1");
    expect(body).toContain("Login");
    expect(body).toContain("Test login ok");
  });

  test("GET /api/traceability?format=csv sin projectId -> 400", async () => {
    const bad = await request(app)
      .get("/api/traceability")
      .set("Authorization", `Bearer ${token}`)
      .set("Accept", "text/csv")
      .query({ format: "csv" });
    expect(bad.status).toBe(400);
  });
});
