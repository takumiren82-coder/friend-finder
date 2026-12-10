// Minimal ambient types for the "cloudflare:workers" builtin module.
// The full types ship with @cloudflare/workers-types / wrangler, which are
// not dependencies of this project; this declares only what
// src/lib/workers-ai.ts uses. At runtime the import is resolved by the
// Cloudflare Workers runtime itself (nitro keeps "cloudflare:workers"
// external in the cloudflare-module build).
declare module "cloudflare:workers" {
  export const env: {
    AI?: {
      run: (model: string, inputs: Record<string, unknown>) => Promise<unknown>;
    };
    [key: string]: unknown;
  };
}
