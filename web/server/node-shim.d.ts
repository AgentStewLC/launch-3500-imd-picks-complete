// Minimal Node declarations for typechecking the indexer without adding @types/node to web/package.json
// (the manifest and lockfile are kept as they were). Only what server/*.ts uses is declared.
declare const process: { env: Record<string, string | undefined>; argv: string[]; pid: number; exit(code?: number): never };
declare module "node:fs" {
  export function readFileSync(p: string, enc: "utf8"): string;
  export function readFileSync(p: string): Uint8Array;
  export function writeFileSync(p: string, data: string | Uint8Array): void;
  export function mkdirSync(p: string, o?: { recursive?: boolean }): void;
  export function renameSync(a: string, b: string): void;
  export function existsSync(p: string): boolean;
  const fs: { readFileSync: typeof readFileSync; writeFileSync: typeof writeFileSync; mkdirSync: typeof mkdirSync; renameSync: typeof renameSync; existsSync: typeof existsSync };
  export default fs;
}
declare module "node:path" {
  const path: { dirname(p: string): string; join(...p: string[]): string; resolve(...p: string[]): string; basename(p: string): string };
  export default path;
}
declare module "node:http" {
  type Req = { url?: string };
  type Res = { writeHead(code: number, h: Record<string, string>): void; end(body?: string): void };
  const http: { createServer(fn: (req: Req, res: Res) => void | Promise<void>): { listen(port: number): void } };
  export default http;
}
