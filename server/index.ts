import { existsSync } from "node:fs";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { openDatabase } from "./db";

const config = loadConfig();
const db = openDatabase(config.databasePath);
const app = createApp(db, config);

if (existsSync("dist")) {
  app.use("/assets/*", serveStatic({ root: "./dist" }));
  app.get("*", serveStatic({ path: "./dist/index.html" }));
}

serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.info(`Loopback listening on http://localhost:${info.port}`);
});
