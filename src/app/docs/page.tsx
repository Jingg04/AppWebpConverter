import type { Metadata } from "next";
import { DocsView } from "@/components/docs/DocsView";

export const metadata: Metadata = {
  title: "Docs & Zero-Trust Architecture — FluxWebP Pro",
  description:
    "Explore FluxWebP Pro's zero-trust client-side architecture, optimization guides, and frequently asked questions.",
};

export default function DocsPage() {
  return <DocsView />;
}
