const request = require("supertest");
const app = require("../app");

describe("Rate limit (auth) - login/register/reset", () => {
  const LOGIN_POINTS = 10;
  const REGISTER_POINTS = 5;
  const RESET_POINTS = 8;

  const expectNotRateLimited = (res) => {
    expect(res.status).not.toBe(429);
  };

  const expectRateLimited = (res) => {
    expect(res.status).toBe(429);
    const ra = res.headers["retry-after"];
    expect(ra).toBeDefined();
    const secs = Number(ra);
    expect(Number.isFinite(secs)).toBe(true);
    expect(secs).toBeGreaterThanOrEqual(1);

    expect(res.body && res.body.message).toMatch(/Demasiados intentos/i);
  };

  describe("POST /api/auth/login", () => {
    const hit = () =>
      request(app)
        .post("/api/auth/login")
        .send({ email: "nope@example.com", password: "wrong" });

    it("debe limitar después del umbral (429 + Retry-After)", async () => {
      for (let i = 0; i < LOGIN_POINTS; i++) {
        const res = await hit();
        expectNotRateLimited(res);
      }
      const limited = await hit();
      expectRateLimited(limited);
    });
  });

  describe("POST /api/auth/register", () => {
    const hit = () =>
      request(app)
        .post("/api/auth/register")
        .send({ email: "not-an-email", password: "" });

    it("debe limitar después del umbral (429 + Retry-After)", async () => {
      for (let i = 0; i < REGISTER_POINTS; i++) {
        const res = await hit();
        expectNotRateLimited(res);
      }
      const limited = await hit();
      expectRateLimited(limited);
    });
  });

  describe("POST /api/auth/request-reset", () => {
    const hit = () =>
      request(app)
        .post("/api/auth/request-reset")
        .send({ email: "someone@example.com" });

    it("debe limitar después del umbral (429 + Retry-After)", async () => {
      for (let i = 0; i < RESET_POINTS; i++) {
        const res = await hit();
        expectNotRateLimited(res);
      }
      const limited = await hit();
      expectRateLimited(limited);
    });
  });
});
