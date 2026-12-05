import type { NativeRouteProps } from "./registry";
import { LegalPage } from "./LegalPage";

/** Two live routes, one document: /refund/ and /refunds/ both render the full
 *  refund page (no redirect between them), each self-canonical. The loader
 *  content/refunds.json carries the identical copy of content/refund.json,
 *  so there is a single document to maintain; each route renders the document
 *  its page loaded and passes in as `content`. */
export function RefundPage({ route, content }: NativeRouteProps) {
  return <LegalPage doc={content} currentPath={route?.path ?? "/refunds/"} />;
}
