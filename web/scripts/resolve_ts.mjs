// Lets extensionless "./format" and "@/lib/x" imports resolve to .ts/.tsx,
// so the real source files can be tested without a bundler.
import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import path from "node:path";
const ROOT = path.resolve(import.meta.dirname, "..", "src");
export function resolve(spec, ctx, next) {
  let s = spec;
  if (s.startsWith("@/")) s = pathToFileURL(path.join(ROOT, s.slice(2))).href;
  const base = s.startsWith("file:") ? s : null;
  const tryUrl = (u) => {
    for (const ext of ["", ".ts", ".tsx", "/index.ts"]) {
      const cand = u + ext;
      if (existsSync(new URL(cand))) return cand;
    }
    return null;
  };
  if (base) {
    const hit = tryUrl(base);
    if (hit) return next(hit, ctx);
  }
  if (s.startsWith("./") || s.startsWith("../")) {
    const abs = new URL(s, ctx.parentURL).href;
    const hit = tryUrl(abs);
    if (hit) return next(hit, ctx);
  }
  return next(spec, ctx);
}
