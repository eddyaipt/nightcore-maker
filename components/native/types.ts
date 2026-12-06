import type { Route, SiteConfig } from "../../lib/site-config";
import type { PageContent } from "../../lib/content";

/** Shapes the renderer passes to every native page. */
export type PageProps = {
  route: Route;
  content: Omit<PageContent, "title"> & { title?: string };
  config: SiteConfig;
};

export type TableSpec = {
  caption?: string;
  columns: string[];
  rows: { cells: string[]; recordKey?: string }[];
  lastCheckedAt?: string;
};
