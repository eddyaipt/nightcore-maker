import refund from "@/content/refund.json";

import type { NativeRouteProps } from "./registry";
import { LegalPage } from "./LegalPage";

/** One refund page, one route: /refunds/ is the address the footer, the body
 *  links and this component render. The old plural slug is not a second route
 *  over this copy (the registry may claim a content key once); the Worker
 *  moves /refunds/ to /refunds/ with a permanent redirect instead. */
export function RefundPage({ route }: Partial<NativeRouteProps>) {
  return <LegalPage doc={refund} currentPath={route?.path ?? "/refunds/"} />;
}
