import { BaseUrlProvider } from "@/components/BaseUrlProvider";
import { getBaseUrl } from "@/lib/base-url";

// BASE_URL is read per request, not at build time
export const dynamic = "force-dynamic";

export default function SessionLayout({ children }: { children: React.ReactNode }) {
  return <BaseUrlProvider value={getBaseUrl()}>{children}</BaseUrlProvider>;
}
