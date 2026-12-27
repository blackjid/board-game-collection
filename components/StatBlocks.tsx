import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** The page's headline numbers: large, no boxes, the label under each */
export function StatNumbers({
  items,
}: {
  items: { value: React.ReactNode; label: React.ReactNode }[];
}) {
  return (
    <ul className="flex flex-wrap gap-6">
      {items.map((item, i) => (
        <li key={i} className="flex-1 basis-32">
          <p className="break-words text-[44px] font-semibold leading-none tracking-tight tabular-nums">
            {item.value}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">{item.label}</p>
        </li>
      ))}
    </ul>
  );
}

export function StatSection({
  title,
  aside,
  className,
  children,
}: {
  title: string;
  /** At the right of the heading: what the numbers are sorted or limited by */
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("min-w-0", className)}>
      <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {aside && <p className="text-sm text-muted-foreground">{aside}</p>}
      </div>
      {children}
    </section>
  );
}

/** A small cover, never cropped */
export function Cover({ src }: { src: string | null }) {
  return (
    <span className="flex size-11 shrink-0 items-center justify-center">
      {src && (
        <Image
          src={src}
          alt=""
          width={44}
          height={44}
          className="h-auto max-h-11 w-auto max-w-11 rounded-[3px]"
        />
      )}
    </span>
  );
}

/** A game in a list: its cover, name and figures */
export function GameLine({
  id,
  name,
  image,
  detail,
  meta,
}: {
  id: string;
  name: string;
  image: string | null;
  detail?: string;
  meta: React.ReactNode;
}) {
  return (
    <li>
      <Link
        href={`/game/${id}`}
        className="-mx-2.5 flex items-center gap-3.5 rounded-lg px-2.5 py-2 hover:bg-muted/60"
      >
        <Cover src={image} />
        <span className="min-w-0 flex-1">
          <span className="block break-words font-medium">{name}</span>
          {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
        </span>
        <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{meta}</span>
      </Link>
    </li>
  );
}
