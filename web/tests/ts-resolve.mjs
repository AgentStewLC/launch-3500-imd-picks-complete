// Test-only resolve hook: lets Node's built-in TypeScript stripping load source files that import siblings without
// an extension (as Vite allows). Usage from web/: node --import ./tests/ts-resolve.mjs --test tests/v16.test.mjs
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  try { return await next(spec, ctx); }
  catch (e) { if (/^\\.\\.?\\//.test(spec) && !/\\.[cm]?[jt]sx?$/.test(spec)) return next(spec + ".ts", ctx); throw e; }
}`));
