import { BatchQueue } from "@/components/converter/BatchQueue";
import { CompareInspector } from "@/components/converter/CompareInspector";
import { ControlRibbon } from "@/components/converter/ControlRibbon";
import { UploadZone } from "@/components/converter/UploadZone";

export default function ConverterPage() {
  return (
    <div className="mx-auto max-w-[1120px] space-y-4 sm:space-y-5">
      <UploadZone />
      <ControlRibbon />
      <CompareInspector />
      <BatchQueue />
    </div>
  );
}
