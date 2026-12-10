import { INDEXNOW_KEY } from "../../../lib/indexnow";

export const dynamic = "force-static";

// The IndexNow key file. Engines fetch it at keyLocation
// (https://nightcoremaker.app/api/indexnow) to verify the key before
// accepting a submission; the body must be exactly the key, text/plain.
export async function GET(): Promise<Response> {
  return new Response(INDEXNOW_KEY, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
