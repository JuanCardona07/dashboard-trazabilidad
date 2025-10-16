const request = require("supertest");
const express = require("express");

jest.mock("../prismaClient", () => ({
  requirement: {
    findMany: jest.fn().mockResolvedValue([
      { id: "r1", code: "REQ-1", title: "Login", deletedAt: null },
      { id: "r2", code: "REQ-2", title: "Registro", deletedAt: null },
    ]),
  },
  test: {
    findMany: jest.fn().mockResolvedValue([
      { id: "t1", name: "Unit: login ok" },
      { id: "t2", name: "Unit: register ok" },
    ]),
  },
  traceability: {
    findMany: jest.fn().mockResolvedValue([
      { requirementId: "r1", testId: "t1" },
      { requirementId: "r2", testId: "t2" },
    ]),
  },
}));

jest.mock("../utils/permissions", () => ({
  ensureProjectRole: jest.fn().mockResolvedValue({ id: "p1", name: "Demo" }),
}));

jest.mock("../utils/pdf", () => ({
  ensureDir: jest.fn(),
  htmlToPdfBuffer: jest.fn().mockResolvedValue(Buffer.from("%PDF-1.4 MOCK")),
}));

const reportsCtrl = require("../controllers/reportsController");

function makeApp() {
  const app = express();
  app.get("/api/reports/export/matrix.pdf", reportsCtrl.exportMatrixPdf);
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ success: false, message: "Internal error" });
  });
  return app;
}

describe("reportsController.exportMatrixPdf", () => {
  it("devuelve un PDF (buffer) con 200 y headers correctos", async () => {
    const app = makeApp();
    const res = await request(app)
      .get("/api/reports/export/matrix.pdf?projectId=p1")
      .set("Authorization", "Bearer test")
      .expect(200);

    expect(res.headers["content-type"]).toMatch(/application\/pdf/);
    expect(res.headers["content-disposition"]).toMatch(/attachment; filename=matrix_p1\.pdf/);
    expect(res.body instanceof Buffer || res.body).toBeTruthy();
    expect(res.body.toString()).toContain("%PDF-1.4");
  });

  it("falla con 400 si falta projectId", async () => {
    const app = makeApp();
    const res = await request(app)
      .get("/api/reports/export/matrix.pdf")
      .expect(400);

    expect(res.body?.success).toBe(false);
  });
});
