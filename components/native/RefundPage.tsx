import refund from "@/content/refund.json";

import type { NativeRouteProps } from "./registry";
import { LegalPage } from "./LegalPage";

/** /refund/ is the link the design's footer carries; /refunds/ is the same
 *  document under the slug the search contract names. Both read from one copy. */
export function RefundPage({ route }: Partial<NativeRouteProps>) {
  return <LegalPage doc={refund} currentPath={route?.path ?? "/refund/"} />;
}
