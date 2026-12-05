declare module "cloudflare:workers" {
  export const env: {
    FITNESS_API?: { fetch(url: string, init: RequestInit): Promise<Response> };
  };
}
