import type { Metadata } from "next";
import { DocsView } from "@/components/docs/DocsView";

export const metadata: Metadata = {
  title: "Docs & Zero-Trust Architecture — Lucky Convertor",
  description:
    "Explore Lucky Convertor's zero-trust client-side architecture, optimization guides, and frequently asked questions.",
};

export default function DocsPage() {
  return <DocsView />;
}
