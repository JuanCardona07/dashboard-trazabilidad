const request = require("supertest");
const app = require("../app");

function randEmail() {
  const n = Math.random().toString(36).slice(2, 8);
  return `test_${n}@example.com`;
}

describe("Auth", () => {
  it("register + login + profile", async () => {
    const email = randEmail();
    const password = "123456";

    const reg = await request(app).post("/api/auth/register").send({
      email,
      password,
      firstName: "Test",
      lastName: "User",
    });
    expect(reg.status).toBe(201);
    expect(reg.body?.data?.token).toBeTruthy();

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email, password });
    expect(login.status).toBe(200);
    const token = login.body?.data?.token;
    expect(token).toBeTruthy();

    const prof = await request(app)
      .get("/api/auth/profile")
      .set("Authorization", `Bearer ${token}`);
    expect(prof.status).toBe(200);
    expect(prof.body?.data?.user?.email).toBe(email);
  });
});
