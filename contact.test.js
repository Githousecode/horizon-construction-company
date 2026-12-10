"use strict";

const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { createApp } = require("../server");

let app;
let server;
let baseUrl;

before(async () => {
  app = createApp({ databasePath: ":memory:" });
  server = await new Promise((resolve) => {
    const listener = app.listen(0, () => resolve(listener));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
  app.locals.database.close();
});

test("stores a valid contact inquiry", async () => {
  const inquiry = {
    name: "Alex Example",
    email: "alex@example.com",
    phone: "+242 060000000",
    projectType: "Construction",
    message: "I would like to discuss a new project."
  };

  const response = await fetch(`${baseUrl}/api/contact`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(inquiry)
  });

  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { success: true });

  const saved = app.locals.database.prepare(
    "SELECT name, email, phone, project_type, message FROM inquiries"
  ).get();
  assert.deepEqual({ ...saved }, {
    name: inquiry.name,
    email: inquiry.email,
    phone: inquiry.phone,
    project_type: inquiry.projectType,
    message: inquiry.message
  });
});

test("rejects invalid inquiry data without storing it", async () => {
  const response = await fetch(`${baseUrl}/api/contact`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Alex",
      email: "not-an-email",
      projectType: "Unknown",
      message: "A project inquiry."
    })
  });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "Enter a valid email address." });
  assert.equal(app.locals.database.prepare("SELECT COUNT(*) AS count FROM inquiries").get().count, 1);
});

test("serves the site but does not expose backend source files", async () => {
  const pageResponse = await fetch(`${baseUrl}/`);
  const response = await fetch(`${baseUrl}/server.js`);

  assert.equal(pageResponse.status, 200);
  assert.match(pageResponse.headers.get("content-type"), /text\/html/);
  assert.equal(response.status, 404);
});
