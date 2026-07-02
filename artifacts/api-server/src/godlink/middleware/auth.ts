import type { NextFunction, Request, Response } from "express";
import { config } from "../config";

export function godlinkAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers["authorization"];
  if (authHeader !== config.password) {
    res.status(401).json({
      timestamp: Date.now(),
      status: 401,
      error: "Unauthorized",
      message: "Missing or invalid Authorization header",
      path: req.path,
    });
    return;
  }
  next();
}
