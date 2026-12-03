import express, { type Request, Response, NextFunction } from "express";
import compression from "compression";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { pool } from "./db";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";

const app = express();
const httpServer = createServer(app);

const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret && process.env.NODE_ENV === "production") {
  throw new Error("SESSION_SECRET must be set in production.");
}

// Trust the single reverse proxy (nginx) in front of the app so req.ip and
// req.protocol reflect the real visitor.
app.set("trust proxy", 1);
const PgSession = connectPgSimple(session);
app.use(session({
  store: new PgSession({ pool: pool as any, tableName: "session", createTableIfMissing: true }),
  secret: sessionSecret || "dev-only-secret",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    // On Replit the preview runs the app in a cross-site iframe, so the
    // cookie must be SameSite=None + Secure or browsers drop it. On external
    // hosting the site is visited directly (same-site), where Lax is correct
    // and works even if the host's proxy doesn't forward the https protocol
    // (SameSite=None REQUIRES the Secure flag, which "auto" only sets when
    // the proxy forwards X-Forwarded-Proto: https).
    secure: "auto",
    sameSite: process.env.REPL_ID ? "none" : "lax",
    maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
  },
}));

app.use(compression());

// Large enough for overlay image uploads (base64 data URLs up to 12 MB).
app.use(express.json({ limit: "13mb" }));

app.use(express.urlencoded({ extended: false }));

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

// Log one short line per API request. Response bodies are deliberately not
// logged: they can be ~1 MB (the planet list) and include user data.
app.use((req, res, next) => {
  if (!req.path.startsWith("/api")) return next();
  const start = Date.now();
  res.on("finish", () => {
    log(`${req.method} ${req.path} ${res.statusCode} in ${Date.now() - start}ms`);
  });
  next();
});

(async () => {
  await registerRoutes(httpServer, app);

  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    console.error("Internal Server Error:", err);

    if (res.headersSent) {
      return next(err);
    }

    return res.status(status).json({ message });
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || "5000", 10);
  httpServer.listen(
    {
      port,
      host: "0.0.0.0",
      reusePort: true,
    },
    () => {
      log(`serving on port ${port}`);
    },
  );

  // Stop cleanly on `docker stop` / redeploy: finish in-flight requests, close
  // the DB pool, then exit (instead of being force-killed after 10 seconds).
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      log(`${signal} received, shutting down`);
      setTimeout(() => process.exit(0), 5000).unref();
      httpServer.close(() => {
        pool.end().finally(() => process.exit(0));
      });
      httpServer.closeIdleConnections();
    });
  }
})();
