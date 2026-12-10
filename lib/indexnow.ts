// IndexNow (https://www.indexnow.org) shared key. Fixed on purpose: search
// engines verify ownership by fetching the key file at keyLocation, so the
// value must be stable across builds and deploys.
export const INDEXNOW_KEY = "f1f5ec493036865a9e7fe716e358f111";

/** Public path serving the key as plain text (app/api/indexnow/route.ts GET). */
export const INDEXNOW_KEY_LOCATION = "/api/indexnow";
