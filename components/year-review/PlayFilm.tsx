"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import { YearFilm } from "@/components/year-review/film/YearFilm";
import type { FilmScript } from "@/lib/year-film";

/** On the picture of the most played game: the year as a film */
export function PlayFilm({ film }: { film: FilmScript }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="absolute right-3 bottom-3 z-10 flex h-11 cursor-pointer items-center gap-2 rounded-full bg-stone-950/75 pr-5 pl-4 text-[15px] font-semibold text-stone-50 outline-none hover:bg-stone-950/90 focus-visible:ring-[3px] focus-visible:ring-ring print:hidden"
      >
        <Play className="size-4 fill-current" aria-hidden />
        Play <span className="sr-only">{film.year} as a film</span>
      </button>
      {open && <YearFilm film={film} onClose={() => setOpen(false)} />}
    </>
  );
}
