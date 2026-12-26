"use client";

import { use } from "react";
import { useSearchParams } from "next/navigation";
import { Picker } from "@/components/picker/Picker";

export default function ListPickerPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const token = useSearchParams().get("token");

  return <Picker list={{ slug, token }} />;
}
