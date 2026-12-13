// Minimal Deno globals so the Edge Functions can be type-checked with tsc (tsconfig.functions.json).
declare namespace Deno {
  const env: {
    get(key: string): string | undefined;
    toObject(): Record<string, string>;
  };
  function serve(handler: (req: Request) => Response | Promise<Response>): unknown;
}
