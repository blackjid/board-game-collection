"use client";

import { useCallback, useEffect, useRef, type ReactNode, type Ref } from "react";
import Link from "next/link";
import {
  Baby,
  Check,
  Clock,
  Hourglass,
  Layers,
  Package,
  Timer,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  PLAYER_OPTIONS,
  TIME_LIMITS,
  WEIGHTS,
  playersLabel,
  timeLabel,
  type Weight,
} from "@/lib/picker";
import { cn } from "@/lib/utils";
import { BIG_BUTTON, ScrollScreen } from "./ScrollScreen";
import type { PickerState } from "./usePicker";

/** One per time limit */
const TIME_ICONS = [Zap, Timer, Clock, Hourglass];

const TILE =
  "h-auto flex-col gap-1 whitespace-normal rounded-xl px-2 py-5 text-base font-semibold hover:border-primary";
const ANY = "h-12 rounded-xl px-8 text-base";
const LINK = "h-11 text-foreground";

function Choice({
  icon: Icon,
  title,
  hint,
  onClick,
}: {
  icon?: LucideIcon;
  title: string;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <Button variant="outline" onClick={onClick} className={TILE}>
      {Icon && <Icon className="mb-1 size-8 text-muted-foreground" strokeWidth={1.5} />}
      <span>{title}</span>
      {hint && <span className="text-sm font-normal text-muted-foreground">{hint}</span>}
    </Button>
  );
}

function WizardScreen({
  children,
  title,
  subtitle,
  headingRef,
}: {
  children: ReactNode;
  title: string;
  subtitle?: ReactNode;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  return (
    <ScrollScreen>
      <div className="max-w-xl w-full text-center animate-in fade-in slide-in-from-bottom-4 duration-500">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-3xl sm:text-4xl font-semibold tracking-tight text-balance mb-3 outline-none!"
        >
          {title}
        </h1>
        {subtitle && <p className="text-muted-foreground text-lg mb-6">{subtitle}</p>}
        <div className="pt-3">{children}</div>
      </div>
    </ScrollScreen>
  );
}

/** The questions before the swipe deck */
export function Wizard({
  picker,
  title,
  subtitle,
}: {
  picker: PickerState;
  /** Heading of the first screen */
  title: string;
  subtitle: string;
}) {
  const { step, filters } = picker;

  // A new question takes focus, so it is announced; the first screen leaves it be
  const loaded = useRef(false);
  useEffect(() => {
    loaded.current = true;
  }, []);
  const headingRef = useCallback((heading: HTMLHeadingElement | null) => {
    if (loaded.current) heading?.focus({ preventScroll: true });
  }, []);
  return (
    <>
        {/* ==================== WELCOME ==================== */}
        {step === "welcome" && (
          <ScrollScreen>
            {/* The solid halo keeps the covers away from the text */}
            <div className="relative isolate w-full max-w-sm text-center animate-in fade-in slide-in-from-bottom-4 duration-500 before:absolute before:inset-0 before:-z-10 before:rounded-[8rem] before:bg-background before:shadow-[0_0_180px_100px_var(--background)]">
              <h1
                ref={headingRef}
                tabIndex={-1}
                className="text-4xl sm:text-[52px] font-semibold leading-[1.04] tracking-tight text-balance outline-none!"
              >
                {title}
              </h1>
              <p className="mt-4 mb-8 short:mb-5 text-[17px] text-foreground/85 text-balance">
                A few questions, then swipe through what fits. <span>{subtitle}</span>.
              </p>

              {picker.otherCount > 0 && (
                <div className="flex items-center justify-center gap-3 mb-5">
                  <Switch
                    id="include-others"
                    checked={picker.includeOthers}
                    onCheckedChange={picker.toggleOthers}
                  />
                  <Label htmlFor="include-others" className="min-h-10 font-normal">
                    Include games from other lists ({picker.otherCount})
                  </Label>
                </div>
              )}

              {picker.showNameInput ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    picker.continueTogether();
                  }}
                >
                  <p className="mb-3 text-sm">Enter your name to start</p>
                  <Input
                    type="text"
                    value={picker.hostName}
                    onChange={(e) => picker.setHostName(e.target.value)}
                    placeholder="Your name"
                    aria-label="Your name"
                    autoComplete="nickname"
                    className="h-14 rounded-xl bg-background text-center text-lg md:text-lg"
                    maxLength={30}
                    autoFocus
                  />
                  <Button
                    type="submit"
                    disabled={!picker.hostName.trim()}
                    className={cn(BIG_BUTTON, "mt-3 w-full")}
                  >
                    Continue
                  </Button>
                  <Button type="button" variant="ghost" onClick={picker.cancelTogether} className={cn(LINK, "mt-3")}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <>
                  <Button
                    onClick={picker.startSolo}
                    disabled={picker.games.length === 0}
                    className={cn(BIG_BUTTON, "w-full")}
                  >
                    Pick for the table
                  </Button>
                  <Button
                    variant="outline"
                    onClick={picker.startTogether}
                    disabled={picker.games.length === 0}
                    className={cn(BIG_BUTTON, "mt-3 w-full border-input font-medium")}
                  >
                    <Users className="size-5" /> Everyone picks on their phone
                  </Button>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <Button
                      variant="ghost"
                      onClick={picker.feelingLucky}
                      disabled={picker.games.length === 0}
                      className={LINK}
                    >
                      Surprise me
                    </Button>
                    <Button variant="ghost" render={<Link href="/pick/join" />} className={LINK}>
                      Join with a code
                    </Button>
                  </div>
                </>
              )}
            </div>
          </ScrollScreen>
        )}

        {/* ==================== PLAYER COUNT ==================== */}
        {step === "players" && (
          <WizardScreen headingRef={headingRef} title="How many players?">
            {/* Without poll data the switch could only empty the deck */}
            {picker.games.some((g) => g.playerCounts) && (
              <div className="flex items-center justify-center gap-3 mb-6">
                <Switch id="best-only" checked={filters.bestOnly} onCheckedChange={picker.toggleBestOnly} />
                <Label htmlFor="best-only" className="min-h-10 font-normal">
                  Only games best with that many
                </Label>
              </div>
            )}
            <div className="grid grid-cols-4 gap-3 max-w-md mx-auto mb-4">
              {PLAYER_OPTIONS.map((n) => (
                <Button
                  key={n}
                  variant="outline"
                  onClick={() => picker.choosePlayers(n)}
                  className={cn(TILE, "h-20 px-0 text-3xl")}
                >
                  {playersLabel(n)}
                </Button>
              ))}
            </div>
            <Button variant="ghost" onClick={() => picker.choosePlayers(null)} className={ANY}>
              Any number
            </Button>
          </WizardScreen>
        )}

        {/* ==================== KIDS PLAYING ==================== */}
        {step === "kids" && (
          <WizardScreen
            headingRef={headingRef}
            title="Any kids playing?"
            subtitle="We'll find age-appropriate games"
          >
            <div className="grid grid-cols-2 gap-3 mb-4">
              <Choice icon={Baby} title="Yes" hint="Age 10 and under" onClick={() => picker.chooseKids(true)} />
              <Choice icon={Users} title="No" hint="Adults only" onClick={() => picker.chooseKids(false)} />
            </div>
            <Button variant="ghost" onClick={() => picker.chooseKids(null)} className={ANY}>
              Any age
            </Button>
          </WizardScreen>
        )}

        {/* ==================== TIME AVAILABLE ==================== */}
        {step === "time" && (
          <WizardScreen headingRef={headingRef} title="How much time do you have?">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
              {TIME_LIMITS.map((minutes, i) => (
                <Choice
                  key={minutes}
                  icon={TIME_ICONS[i]}
                  title={timeLabel(minutes)}
                  onClick={() => picker.chooseTime(minutes)}
                />
              ))}
            </div>
            <Button variant="ghost" onClick={() => picker.chooseTime(null)} className={ANY}>
              Any duration
            </Button>
          </WizardScreen>
        )}

        {/* ==================== WEIGHT ==================== */}
        {step === "weight" && (
          <WizardScreen headingRef={headingRef} title="How complex?">
            <div className="grid sm:grid-cols-3 gap-3 mb-4">
              {(Object.keys(WEIGHTS) as Weight[]).map((key) => (
                <Choice
                  key={key}
                  title={WEIGHTS[key].label}
                  hint={WEIGHTS[key].sublabel}
                  onClick={() => picker.chooseWeight(key)}
                />
              ))}
            </div>
            <Button variant="ghost" onClick={() => picker.chooseWeight(null)} className={ANY}>
              Any weight
            </Button>
          </WizardScreen>
        )}

        {/* ==================== MOOD / CATEGORY ==================== */}
        {step === "mood" && (
          <WizardScreen
            headingRef={headingRef}
            title="What are you in the mood for?"
            subtitle="Select one or more categories"
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
              {picker.availableCategories.map((cat) => {
                const chosen = filters.categories.includes(cat);
                return (
                  <Button
                    key={cat}
                    variant={chosen ? "default" : "outline"}
                    onClick={() => picker.toggleCategory(cat)}
                    aria-pressed={chosen}
                    className="h-auto min-h-12 whitespace-normal rounded-xl py-2"
                  >
                    {chosen && <Check />}
                    {cat}
                  </Button>
                );
              })}
            </div>
            <Button onClick={picker.confirmMood} className={cn(BIG_BUTTON, "w-full max-w-sm")}>
              {filters.categories.length > 0 ? "Continue" : "Surprise Me!"}
            </Button>
          </WizardScreen>
        )}

        {/* ==================== EXPANSIONS ==================== */}
        {step === "expansions" && (
          <WizardScreen
            headingRef={headingRef}
            title="Include expansions?"
          >
            <div className="grid grid-cols-2 gap-3">
              <Choice icon={Package} title="Yes" hint="Show everything" onClick={() => picker.chooseExpansions(true)} />
              <Choice icon={Layers} title="No" hint="Base games only" onClick={() => picker.chooseExpansions(false)} />
            </div>
          </WizardScreen>
        )}
    </>
  );
}
