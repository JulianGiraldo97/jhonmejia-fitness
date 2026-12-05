import { env } from "cloudflare:workers";

export function fetchWorker(url: string, init: RequestInit) {
  return env.FITNESS_API ? env.FITNESS_API.fetch(url, init) : fetch(url, init);
}
