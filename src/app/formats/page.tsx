import type { Metadata } from "next";
import { ConversionHistory } from "@/components/formats/ConversionHistory";
import { FormatCatalog } from "@/components/formats/FormatCatalog";

export const metadata: Metadata = {
  title: "Supported Formats & History — Lucky Convertor",
  description:
    "Browse all 32 supported client-side image formats and review your local on-device conversion history.",
};

export default function FormatsPage() {
  return (
    <div className="space-y-6">
      <ConversionHistory />
      <FormatCatalog />
    </div>
  );
}
