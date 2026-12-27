import type { Metadata } from "next";
import { Picker } from "@/components/picker/Picker";

export const metadata: Metadata = { title: "Game Picker" };

export default function GamePickerPage() {
  return <Picker />;
}
