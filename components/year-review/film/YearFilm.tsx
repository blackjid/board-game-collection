"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Pause, Play, RotateCcw, X } from "lucide-react";
import { usePlayerPiece } from "@/components/PlayerPiece";
import { cn } from "@/lib/utils";
import type { FilmScript } from "@/lib/year-film";
import type { Stage } from "./stage";

/** Frames slower than this, one after another, mean the device cannot keep up */
const SLOW_FRAME = 0.028;
const SLOW_FRAMES = 40;
/** The seek bar's; its last one may be just before the end */
const STEP = 0.05;

const LARGE = "block font-semibold leading-[1.08] tracking-tight text-balance text-[clamp(30px,5.4vw,60px)]";
const TOP = "absolute inset-x-0 top-[calc(max(28px,var(--safe-top))+3vh)] px-6 max-md:pr-20 md:px-14 md:text-center";
const LOW = "absolute inset-x-0 bottom-[calc(96px+env(safe-area-inset-bottom))] px-6 md:px-14 md:text-center";

/** The year as a film, drawn live over the whole screen. Always dark, like a cinema */
export function YearFilm({ film, onClose }: { film: FilmScript; onClose: () => void }) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const piece = usePlayerPiece();
  const words = useRef<HTMLDivElement>(null);
  const seek = useRef<HTMLInputElement>(null);
  const stage = useRef<Stage | null>(null);
  const time = useRef(0);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);

  const show = useCallback(
    (at: number) => {
      time.current = at;
      stage.current?.draw(at);
      if (!seek.current) return;
      seek.current.value = String(at);
      seek.current.style.setProperty("--at", `${((at / film.length) * 100).toFixed(2)}%`);
    },
    [film.length]
  );

  useEffect(() => {
    if (!canvas) return;
    const stop = new AbortController();
    let built: Stage | null = null;
    (async () => {
      const { setStage } = await import("./stage");
      stop.signal.throwIfAborted();
      built = await setStage(canvas, words.current!, film, piece, stop.signal);
      stage.current = built;
      setState("ready");
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        // The whole year standing still; it moves only if asked to
        show(film.length);
        setEnded(true);
      } else {
        show(0);
        setPlaying(true);
      }
    })().catch((error) => {
      if (stop.signal.aborted) return;
      console.error("The film could not be drawn", error);
      setState("failed");
    });

    const resized = new ResizeObserver(() => {
      if (!stage.current) return;
      stage.current.resize();
      stage.current.draw(time.current);
    });
    resized.observe(canvas);
    const hidden = () => document.hidden && setPlaying(false);
    document.addEventListener("visibilitychange", hidden);
    const lost = () => {
      setPlaying(false);
      setState("failed");
    };
    canvas.addEventListener("webglcontextlost", lost);

    return () => {
      stop.abort();
      resized.disconnect();
      document.removeEventListener("visibilitychange", hidden);
      canvas.removeEventListener("webglcontextlost", lost);
      stage.current = null;
      built?.dispose();
    };
  }, [canvas, film, piece, show]);

  useEffect(() => {
    if (!playing) return;
    let last = 0;
    let slow = 0;
    let frame = requestAnimationFrame(function step(now) {
      const passed = last ? (now - last) / 1000 : 0;
      last = now;
      // One late frame means nothing, and a long gap is not the drawing
      slow = passed > SLOW_FRAME && passed < 0.2 ? slow + 1 : Math.max(0, slow - 1);
      if (slow >= SLOW_FRAMES) stage.current?.easeOff();
      show(Math.min(film.length, time.current + Math.min(passed, 0.1)));
      if (time.current >= film.length) {
        setPlaying(false);
        setEnded(true);
      } else frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, film.length, show]);

  const toggle = () => {
    if (state !== "ready") return;
    if (!playing && time.current > film.length - STEP) show(0);
    setEnded(false);
    setPlaying(!playing);
  };

  const summary = film.captions.at(-1)!;

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Popup
          aria-label={`${film.year} as a film`}
          className="dark fixed inset-0 z-50 overflow-hidden bg-background text-foreground tabular-nums outline-none select-none print:hidden"
          onKeyDown={(event) => {
            if (event.key !== " " || (event.target as HTMLElement).closest("button, input")) return;
            event.preventDefault();
            toggle();
          }}
        >
          <canvas
            ref={setCanvas}
            role="img"
            aria-label={`Game boxes on a shelf. ${summary.title}`}
            onClick={toggle}
            className={cn("absolute inset-0 size-full cursor-pointer transition-opacity duration-700", state !== "ready" && "opacity-0")}
          />
          {state !== "ready" && (
            <p role="status" className="absolute inset-0 grid place-items-center px-8 text-center text-muted-foreground">
              {state === "loading" ? "Setting the table…" : "This device could not draw the film. The page has everything that is in it."}
            </p>
          )}

          <div className={cn("pointer-events-none absolute inset-0", state !== "ready" && "invisible")}>
            <div className="absolute inset-x-0 top-0 h-[34%] bg-linear-to-b from-background/90 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 h-[32%] bg-linear-to-t from-background/90 to-transparent" />
            <div ref={words} aria-hidden className="absolute inset-0 [text-shadow:0_1px_14px_#0c0a09cc]">
              <p data-month className={cn(TOP, "opacity-0")}>
                <span className={LARGE} />
                <span className="mt-1.5 block text-lg text-foreground/80" />
              </p>
              {film.captions.map((caption, i) => (
                <p key={i} data-caption className={cn(caption.at === "top" ? TOP : LOW, "opacity-0")}>
                  <span className={cn(LARGE, caption.at === "low" && "text-[clamp(24px,3vw,36px)]", "line-clamp-2")}>
                    {caption.title}
                  </span>
                  <span className="mt-1 block text-[17px] text-foreground/80 md:text-lg">{caption.detail}</span>
                </p>
              ))}
              {film.people?.rows.map((row, i) => (
                <p key={i} data-person className="absolute top-0 left-0 w-max opacity-0">
                  <span className="line-clamp-2 text-[clamp(16px,1.7vw,24px)] leading-tight font-semibold">{row.name}</span>
                  <span className="block text-sm md:text-base">{row.plays}</span>
                  <span className="line-clamp-3 text-[13px] leading-snug text-foreground/80 md:text-[15px]">{row.detail}</span>
                </p>
              ))}
              {film.pair?.people.map(({ name }, i) => (
                <p key={i} data-two className="absolute top-0 left-0 line-clamp-2 w-max text-center text-[clamp(17px,1.9vw,26px)] leading-tight font-semibold opacity-0">
                  {name}
                </p>
              ))}
              {film.places?.rows.map((row, i) => (
                <p key={i} data-place className="absolute top-0 left-0 flex max-w-[86vw] items-baseline gap-2.5 whitespace-nowrap opacity-0">
                  <span className="truncate text-[clamp(18px,1.7vw,24px)] font-semibold">{row.name}</span>
                  <span className="text-[15px] text-foreground/80" />
                </p>
              ))}
            </div>
          </div>

          <Dialog.Close
            aria-label="Close"
            className="absolute top-[calc(max(12px,var(--safe-top))+4px)] right-4 grid size-11 place-items-center rounded-full bg-secondary/80 outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <X className="size-5" aria-hidden />
          </Dialog.Close>

          {state === "ready" && (
            <>
              <div className="absolute inset-x-0 bottom-0 mx-auto flex max-w-[760px] items-center gap-3 px-5 pb-[calc(20px+env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  aria-label={playing ? "Pause" : ended ? "Play again" : "Play"}
                  onClick={toggle}
                  className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-secondary/80 outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  {playing ? <Pause className="size-5 fill-current" aria-hidden />
                    : ended ? <RotateCcw className="size-5" aria-hidden />
                    : <Play className="size-5 fill-current" aria-hidden />}
                </button>
                <input
                  ref={seek}
                  type="range"
                  min={0}
                  max={film.length}
                  step={STEP}
                  defaultValue={0}
                  aria-label="Place in the film"
                  className="film-seek h-11 min-w-0 flex-1 rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                  onChange={(event) => {
                    const at = Number(event.target.value);
                    show(at);
                    setEnded(!playing && at > film.length - STEP);
                  }}
                />
              </div>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
