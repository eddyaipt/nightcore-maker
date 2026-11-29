import privacy from "@/content/privacy.json";

import { LegalPage } from "./LegalPage";

export function PrivacyPage() {
  return <LegalPage doc={privacy} currentPath="/privacy/" />;
}
