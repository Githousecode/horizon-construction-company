"use strict";

const express = require("express");
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const siteFiles = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/styles.css", "styles.css"],
  ["/script.js", "script.js"],
  ["/horizon-logo.png", "horizon-logo.png"]
]);

const projectTypes = new Set([
  "Construction",
  "Rénovation",
  "Conception & Design",
  "Projet clé en main",
  "Autre"
]);

function getDatabasePath(configuredPath) {
  const requestedPath = configuredPath || process.env.CONTACT_DATABASE_PATH;
  if (requestedPath === ":memory:") return requestedPath;
  if (requestedPath) return path.resolve(requestedPath);

  const dataDirectory = process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "HorizonConstruction")
    : path.join(os.homedir(), ".horizon-construction");
  return path.join(dataDirectory, "inquiries.sqlite");
}

function validateInquiry(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "The request body must be a JSON object." };
  }

  const fields = {
    name: { label: "Name", maxLength: 120 },
    email: { label: "Email", maxLength: 254 },
    phone: { label: "Phone", maxLength: 40, optional: true },
    projectType: { label: "Project type", maxLength: 80 },
    message: { label: "Message", maxLength: 5000 }
  };
  const inquiry = {};

  for (const [field, rules] of Object.entries(fields)) {
    const value = body[field];
    if (rules.optional && (value === undefined || value === null || value === "")) {
      inquiry[field] = null;
      continue;
    }
    if (typeof value !== "string") {
      return { error: `${rules.label} must be text.` };
    }

    const normalized = value.trim();
    if (!normalized && !rules.optional) {
      return { error: `${rules.label} is required.` };
    }
    if (normalized.length > rules.maxLength) {
      return { error: `${rules.label} must be ${rules.maxLength} characters or fewer.` };
    }
    inquiry[field] = normalized || null;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inquiry.email)) {
    return { error: "Enter a valid email address." };
  }
  if (!projectTypes.has(inquiry.projectType)) {
    return { error: "Select a valid project type." };
  }

  return { inquiry };
}

function createApp(options = {}) {
  const databasePath = getDatabasePath(options.databasePath);
  if (databasePath !== ":memory:") {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }

  const database = new DatabaseSync(databasePath);
  database.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS inquiries (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT,
      project_type TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  const insertInquiry = database.prepare(`
    INSERT INTO inquiries (name, email, phone, project_type, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const app = express();
  app.disable("x-powered-by");
  app.locals.database = database;

  app.use((request, response, next) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "same-origin");
    response.setHeader("X-Frame-Options", "DENY");
    next();
  });
  app.use(express.json({ limit: "10kb" }));

  app.post("/api/contact", (request, response) => {
    const result = validateInquiry(request.body);
    if (result.error) {
      return response.status(400).json({ error: result.error });
    }

    const { name, email, phone, projectType, message } = result.inquiry;
    insertInquiry.run(name, email, phone, projectType, message, new Date().toISOString());
    return response.status(201).json({ success: true });
  });

  app.use("/api", (_request, response) => {
    response.status(404).json({ error: "API route not found." });
  });

  app.get([...siteFiles.keys()], (request, response, next) => {
    const fileName = siteFiles.get(request.path);
    response.sendFile(path.join(__dirname, fileName), (error) => {
      if (error) next(error);
    });
  });

  app.use((_request, response) => {
    response.status(404).send("Not found.");
  });

  app.use((error, _request, response, next) => {
    if (response.headersSent) return next(error);
    if (error.type === "entity.too.large") {
      return response.status(413).json({ error: "The request is too large." });
    }
    if (error.type === "entity.parse.failed") {
      return response.status(400).json({ error: "The request body contains invalid JSON." });
    }

    console.error("Horizon Construction request failed:", error);
    return response.status(500).json({ error: "The request could not be processed." });
  });

  return app;
}

if (require.main === module) {
  const app = createApp();
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  const server = app.listen(port, () => {
    console.log(`Horizon Construction is running at http://localhost:${port}`);
  });

  function shutdown() {
    server.close(() => {
      app.locals.database.close();
      process.exit(0);
    });
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

module.exports = { createApp };
