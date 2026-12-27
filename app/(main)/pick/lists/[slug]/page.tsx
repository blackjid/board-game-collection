import type { Metadata } from "next";
import { Picker } from "@/components/picker/Picker";
import { loadList } from "@/lib/load-list";
import { pageMetadata } from "@/lib/page-metadata";

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ token?: string }>;
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const { token } = await searchParams;
  const { collection } = await loadList(slug, token);

  if (!collection) return { title: "Game Picker" };

  return pageMetadata({
    title: `Pick a game: ${collection.name}`,
    path: token ? undefined : `/pick/lists/${slug}`,
  });
}

export default async function ListPickerPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const { token } = await searchParams;

  return <Picker list={{ slug, token: token ?? null }} />;
}
