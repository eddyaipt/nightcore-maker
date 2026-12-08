"use client";

import { useEffect } from "react";
import { track } from "@/lib/events";

/** Fired once when the pricing page's plans render (paid funnel contract):
 * price_view tells the owner and the conversion agent that prices were shown. */
export default function PriceView({ where }: { where: string }) {
  useEffect(() => {
    track("price_view", { where });
  }, [where]);
  return null;
}
