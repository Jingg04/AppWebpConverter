import type { Metadata } from "next";
import { VideoStudio } from "@/components/video/VideoStudio";

export const metadata: Metadata = {
  title: "HandBrake Video Engine — Lucky Convertor",
  description:
    "Compress 1–2GB MP4 videos under 100MB in WebM VP9 or MP4 H.264/H.265 privately inside your browser.",
};

export default function VideoPage() {
  return <VideoStudio />;
}
