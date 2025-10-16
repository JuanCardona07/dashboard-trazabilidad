const supertest = require("supertest");
const app = require("../app");

function extractToken(payload) {
  if (!payload || typeof payload !== "object") return null;
  for (const k of ["token", "accessToken", "jwt"]) {
    if (typeof payload[k] === "string" && payload[k]) return payload[k];
  }
  if (payload.data) return extractToken(payload.data);
  return null;
}

async function authAndProject(request) {
  const email = `u${Date.now()}_${Math.random()
    .toString(36)
    .slice(2)}@test.com`;
  const password = "pass1234";

  const reg = await request.post("/api/auth/register").send({
    email,
    password,
    firstName: "Test",
    lastName: "User",
  });
  expect(reg.status).toBe(201);

  const login = await request.post("/api/auth/login").send({ email, password });
  expect(login.status).toBe(200);
  const token = extractToken(login.body);
  expect(token).toBeTruthy();

  const createProj = await request
    .post("/api/projects")
    .set("Authorization", `Bearer ${token}`)
    .send({
      name: "Proyecto CSV Import",
      description: "e2e traceability import",
    });
  expect(createProj.status).toBe(201);

  const projectId = createProj.body?.data?.id || createProj.body?.id;
  expect(projectId).toBeTruthy();

  return { token, projectId };
}

async function createRequirement(request, token, projectId, code, title) {
  const r = await request
    .post("/api/requirements")
    .set("Authorization", `Bearer ${token}`)
    .send({ projectId, code, title, description: "" });
  expect(r.status).toBe(201);
  return r.body.data || r.body;
}

async function createTest(request, token, projectId, name, status = "PENDING") {
  const r = await request
    .post("/api/tests")
    .set("Authorization", `Bearer ${token}`)
    .send({ projectId, name, status, description: "" });
  expect(r.status).toBe(201);
  return r.body.data || r.body;
}

describe("Traceability CSV Import", () => {
  const request = supertest(app);

  test("Importa CSV con requirementCode y testName (override por estado de test)", async () => {
    const { token, projectId } = await authAndProject(request);

    // Se crean 2 requisitos y 2 pruebas
    const r1 = await createRequirement(
      request,
      token,
      projectId,
      "REQ-001",
      "Login OK"
    );
    const r2 = await createRequirement(
      request,
      token,
      projectId,
      "REQ-002",
      "Reporte"
    );
    const t1 = await createTest(request, token, projectId, "Test A", "PASSED");
    const t2 = await createTest(request, token, projectId, "Test B", "FAILED");

    const csv = [
      "requirementCode,testName,notes,coveragePercentage",
      "REQ-001,Test A,nota A,0",
      "REQ-002,Test B,nota B,100",
    ].join("\n");

    const res = await request
      .post("/api/traceability/import")
      .set("Authorization", `Bearer ${token}`)
      .field("projectId", projectId)
      .attach("file", Buffer.from(csv, "utf8"), "links.csv");

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.inserted).toBe(2);
    expect(res.body.skipped).toBeGreaterThanOrEqual(0);

    const list = await request
      .get(`/api/traceability?projectId=${projectId}`)
      .set("Authorization", `Bearer ${token}`);
    expect(list.status).toBe(200);
    const items = list.body.data || [];
    expect(items.length).toBeGreaterThanOrEqual(2);

    // Export CSV
    const listCsv = await request
      .get(`/api/traceability?projectId=${projectId}&format=csv`)
      .set("Authorization", `Bearer ${token}`);
    expect(listCsv.status).toBe(200);
    expect(listCsv.headers["content-type"]).toContain("text/csv");
    expect(listCsv.text).toContain("Código requisito");
  });

  test("Salta duplicados dentro del mismo CSV y filas inválidas", async () => {
    const { token, projectId } = await authAndProject(request);

    const r1 = await createRequirement(
      request,
      token,
      projectId,
      "REQ-010",
      "R-10"
    );
    const r2 = await createRequirement(
      request,
      token,
      projectId,
      "REQ-011",
      "R-11"
    );
    const t1 = await createTest(request, token, projectId, "Test X", "PASSED");

    const csv = [
      "requirementCode,testName,notes",
      "REQ-010,Test X,ok",
      "REQ-010,Test X,duplicado",
      "REQ-011,NoExiste,mal",
    ].join("\n");

    const res = await request
      .post("/api/traceability/import")
      .set("Authorization", `Bearer ${token}`)
      .field("projectId", projectId)
      .attach("file", Buffer.from(csv, "utf8"), "links.csv");

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.inserted).toBe(1);
    expect(res.body.invalid).toBeGreaterThanOrEqual(1);
  });

  test("Falla si falta projectId", async () => {
    const { token } = await authAndProject(request);
    const csv = "requirementCode,testName\nREQ-001,Test A";

    const res = await request
      .post("/api/traceability/import")
      .set("Authorization", `Bearer ${token}`)
      .attach("file", Buffer.from(csv, "utf8"), "no-id.csv");

    expect(res.status).toBe(400);
  });

  test("Falla si CSV no tiene columnas de identificación", async () => {
    const { token, projectId } = await authAndProject(request);
    const csv = "foo,bar\n1,2";

    const res = await request
      .post("/api/traceability/import")
      .set("Authorization", `Bearer ${token}`)
      .field("projectId", projectId)
      .attach("file", Buffer.from(csv, "utf8"), "bad.csv");

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/CSV debe incluir columnas/i);
  });

  test("401 si no envío Authorization", async () => {
    const csv = "requirementCode,testName\nREQ-001,Test A";
    const res = await request
      .post("/api/traceability/import")
      .field("projectId", "fake")
      .attach("file", Buffer.from(csv, "utf8"), "links.csv");
    expect(res.status).toBe(401);
  });
});
