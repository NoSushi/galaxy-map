import express, { type Express } from "express";
import { createHash } from "node:crypto";
import { mkdir, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { storage } from "./storage";
import { convertImageToWebP, ImageConversionError } from "./image-conversion";

/**
 * Editor image uploads (planet markers, planet pictures, fleet markers).
 *
 * Images are converted to WebP, named by a hash of their content (so the same
 * picture uploaded twice is stored once), and written to UPLOAD_DIR, which
 * lives outside the Docker image so uploads survive redeploys.
 */
export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || "uploads");

const KINDS = {
  marker: { folder: "markers", maxSize: 512 },
  planet: { folder: "planets", maxSize: 1600 },
} as const;

export function registerUploads(app: Express) {
  // Content-addressed files never change, so browsers can cache them forever.
  app.use(
    "/uploads",
    express.static(UPLOAD_DIR, { immutable: true, maxAge: "1y", fallthrough: false, index: false }),
  );

  app.post("/api/uploads", async (req, res) => {
    const userId = req.session?.userId;
    const user = userId ? await storage.getUser(userId) : undefined;
    if (!user) return res.status(401).json({ error: "Authentication required" });
    if (!user.isAdmin && !user.canEditPlanets && !user.canEditFleets && !user.canEditWarzones) {
      return res.status(403).json({ error: "Permission denied" });
    }

    const { kind, imageData } = req.body ?? {};
    const spec = KINDS[kind as keyof typeof KINDS];
    if (!spec) return res.status(400).json({ error: "Unknown upload type" });
    if (typeof imageData !== "string" || !imageData.startsWith("data:image/")) {
      return res.status(400).json({ error: "Choose a PNG, JPEG or WebP image" });
    }

    let webp: string;
    try {
      webp = await convertImageToWebP(imageData, { maxSize: spec.maxSize, quality: 90 });
    } catch (error) {
      if (error instanceof ImageConversionError) return res.status(error.status).json({ error: error.message });
      throw error;
    }

    const bytes = Buffer.from(webp.slice(webp.indexOf(",") + 1), "base64");
    const name = `${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}.webp`;
    const dir = path.join(UPLOAD_DIR, spec.folder);
    const file = path.join(dir, name);
    await mkdir(dir, { recursive: true });
    try {
      await access(file); // identical image already stored
    } catch {
      await writeFile(file, bytes);
    }
    res.status(201).json({ url: `/uploads/${spec.folder}/${name}` });
  });
}
