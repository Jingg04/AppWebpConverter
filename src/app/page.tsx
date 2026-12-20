import { BatchQueue } from "@/components/converter/BatchQueue";
import { CompareInspector } from "@/components/converter/CompareInspector";
import { ControlRibbon } from "@/components/converter/ControlRibbon";
import { HandBrakeBanner } from "@/components/converter/HandBrakeBanner";
import { UploadZone } from "@/components/converter/UploadZone";

export default function ConverterPage() {
  return (
    <div className="space-y-5">
      <HandBrakeBanner />
      <ControlRibbon />
      <UploadZone />
      <CompareInspector />
      <BatchQueue />
    </div>
  );
}
