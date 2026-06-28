import { app } from "./app.js";
import { config, validateConfig } from "./config.js";
import { connectDatabase } from "./db.js";
import { closeRateLimitStore } from "./middleware/rateLimiter.middleware.js";

let server;

validateConfig();
await connectDatabase();

server = app.listen(config.port, () => {
  console.log(`Express backend running on http://127.0.0.1:${config.port}`);
  console.log(`AI service URL: ${config.aiServiceUrl}`);
});

const shutdown = (signal) => {
  console.log(`${signal} received. Shutting down Express backend.`);
  server.close(async () => {
    await closeRateLimitStore();
    process.exit(0);
  });
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
