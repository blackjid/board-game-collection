"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PLAYER_OPTIONS, TIME_RANGES, playersLabel, type TimeRange } from "@/lib/picker";
import { Icons } from "./icons";
import { ScrollScreen } from "./ScrollScreen";
import type { PickerState } from "./usePicker";

const TIME_ICONS: Record<TimeRange, ReactNode> = {
  quick: Icons.lightning,
  medium: Icons.clockMedium,
  long: Icons.clockLong,
  epic: Icons.castle,
};

function WizardScreen({
  children,
  title,
  subtitle,
}: {
  children: ReactNode;
  title: string;
  subtitle?: string;
}) {
  return (
    <ScrollScreen>
      <div className="max-w-2xl w-full text-center animate-in fade-in slide-in-from-bottom-4 duration-500">
        <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-white mb-3">{title}</h1>
        {subtitle && <p className="text-stone-400 text-lg mb-8">{subtitle}</p>}
        <div>{children}</div>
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
  return (
    <>
        {/* ==================== WELCOME ==================== */}
        {step === "welcome" && (
          <WizardScreen
            title={title}
            subtitle={subtitle}
          >
            {/* Name input for collaborative mode */}
            {picker.otherCount > 0 && (
              <div className="flex items-center justify-center gap-3 mb-6">
                <Switch
                  id="include-others"
                  checked={picker.includeOthers}
                  onCheckedChange={picker.toggleOthers}
                />
                <Label htmlFor="include-others" className="text-stone-400 font-normal">
                  Include games from other lists ({picker.otherCount})
                </Label>
              </div>
            )}

            {picker.showNameInput ? (
              <form
                className="max-w-sm mx-auto mb-8"
                onSubmit={(e) => {
                  e.preventDefault();
                  picker.continueTogether();
                }}
              >
                <p className="text-stone-400 text-sm mb-3">Enter your name to start</p>
                <input
                  type="text"
                  value={picker.hostName}
                  onChange={(e) => picker.setHostName(e.target.value)}
                  placeholder="Your name"
                  aria-label="Your name"
                  autoComplete="nickname"
                  className="w-full bg-stone-900 border border-stone-700 rounded-xl px-4 py-3 text-lg text-white text-center placeholder:text-stone-600 focus:outline-none focus:border-amber-500 transition-colors mb-4"
                  maxLength={30}
                  autoFocus
                />
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={picker.cancelTogether}
                    className="flex-1 bg-stone-800 hover:bg-stone-700 text-stone-300 py-3 rounded-full font-medium transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!picker.hostName.trim()}
                    className="flex-1 bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-400 hover:to-purple-500 disabled:from-stone-700 disabled:to-stone-700 text-white disabled:text-stone-500 py-3 rounded-full font-bold transition-all"
                  >
                    Continue
                  </button>
                </div>
              </form>
            ) : (
              <>
                {/* Solo mode button */}
                <button
                  onClick={picker.startSolo}
                    disabled={picker.games.length === 0}
                  className="disabled:opacity-40 disabled:pointer-events-none w-full max-w-xs bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-black px-10 py-5 rounded-full text-xl font-black transition-all transform hover:scale-105 active:scale-95 shadow-lg shadow-amber-500/30 flex items-center justify-center gap-3 mx-auto"
                >
                  Let&apos;s Find Out <span className="text-amber-900 w-8 h-8">{Icons.dice}</span>
                </button>

                {/* Collaborative mode button */}
                <div className="mt-4">
                  <button
                    onClick={picker.startTogether}
                    disabled={picker.games.length === 0}
                    className="disabled:opacity-40 disabled:pointer-events-none w-full max-w-xs bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-400 hover:to-purple-500 text-white px-10 py-5 rounded-full text-xl font-black transition-all transform hover:scale-105 active:scale-95 shadow-lg shadow-blue-500/30 flex items-center justify-center gap-3 mx-auto"
                  >
                    Pick Together <span className="text-blue-200 w-8 h-8">{Icons.userGroup}</span>
                  </button>
                  <p className="text-stone-600 text-xs mt-2">
                    Let everyone pick and find a game you all want to play
                  </p>
                </div>

                {/* Lucky button */}
                <div className="mt-6">
                  <button
                    onClick={picker.feelingLucky}
                    disabled={picker.games.length === 0}
                    className="disabled:opacity-40 disabled:pointer-events-none text-stone-500 hover:text-amber-400 transition-colors text-sm flex items-center gap-2 mx-auto"
                  >
                    <span className="w-4 h-4">{Icons.dice}</span>
                    Feeling lucky? Pick random
                  </button>
                </div>

                {/* Join session link */}
                <div className="mt-4">
                  <Link
                    href="/pick/join"
                    className="text-stone-600 hover:text-blue-400 transition-colors text-sm"
                  >
                    Have a session code? Join here
                  </Link>
                </div>
              </>
            )}
          </WizardScreen>
        )}

        {/* ==================== PLAYER COUNT ==================== */}
        {step === "players" && (
          <WizardScreen title="How many players?">
            <div className="flex flex-wrap justify-center gap-3 max-w-lg mx-auto mb-6">
              {PLAYER_OPTIONS.map((n) => (
                <button
                  key={n}
                  onClick={() => picker.choosePlayers(n)}
                  className="w-16 h-16 sm:w-20 sm:h-20 bg-white/5 hover:bg-amber-500 border border-white/20 hover:border-amber-500 rounded-full flex items-center justify-center transition-all hover:scale-110 group"
                >
                  <span className="text-2xl sm:text-3xl font-black text-white group-hover:text-black">
                    {playersLabel(n)}
                  </span>
                </button>
              ))}
            </div>
            <button
              onClick={() => picker.choosePlayers(null)}
              className="bg-white/10 hover:bg-white/20 border border-white/20 px-8 py-3 rounded-full text-lg font-medium transition-all"
            >
              Any number
            </button>
          </WizardScreen>
        )}

        {/* ==================== KIDS PLAYING ==================== */}
        {step === "kids" && (
          <WizardScreen
            title="Any kids playing?"
            subtitle="We'll find age-appropriate games"
          >
            <div className="flex flex-col sm:flex-row gap-4 justify-center mb-6">
              <button
                onClick={() => picker.chooseKids(true)}
                className="bg-white/10 hover:bg-emerald-500/20 border-2 border-transparent hover:border-emerald-500 rounded-2xl px-12 py-8 transition-all hover:scale-105"
              >
                <span className="text-emerald-400 flex justify-center mb-2 w-12 h-12 mx-auto">{Icons.child}</span>
                <span className="text-xl font-bold block">Yes</span>
                <span className="text-stone-400 text-sm block">Age 10 and under</span>
              </button>
              <button
                onClick={() => picker.chooseKids(false)}
                className="bg-white/10 hover:bg-amber-500/20 border-2 border-transparent hover:border-amber-500 rounded-2xl px-12 py-8 transition-all hover:scale-105"
              >
                <span className="text-amber-400 flex justify-center mb-2 w-12 h-12 mx-auto">{Icons.adults}</span>
                <span className="text-xl font-bold block">No</span>
                <span className="text-stone-400 text-sm block">Adults only</span>
              </button>
            </div>
            <button
              onClick={() => picker.chooseKids(null)}
              className="bg-white/10 hover:bg-white/20 border border-white/20 px-8 py-3 rounded-full text-lg font-medium transition-all"
            >
              Any age
            </button>
          </WizardScreen>
        )}

        {/* ==================== TIME AVAILABLE ==================== */}
        {step === "time" && (
          <WizardScreen title="How much time do you have?">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-2xl mx-auto mb-6">
              {(Object.entries(TIME_RANGES) as [TimeRange, typeof TIME_RANGES.quick][]).map(([key, value]) => (
                <button
                  key={key}
                  onClick={() => picker.chooseTime(key)}
                  className="bg-white/10 hover:bg-amber-500/20 border-2 border-transparent hover:border-amber-500 rounded-2xl px-6 py-6 transition-all hover:scale-105"
                >
                  <span className="flex justify-center mb-2"><span className="text-amber-400 w-10 h-10">{TIME_ICONS[key]}</span></span>
                  <span className="text-lg font-bold block">{value.label}</span>
                  <span className="text-stone-400 text-sm">{value.sublabel}</span>
                </button>
              ))}
            </div>
            <button
              onClick={() => picker.chooseTime(null)}
              className="bg-white/10 hover:bg-white/20 border border-white/20 px-8 py-3 rounded-full text-lg font-medium transition-all"
            >
              Any duration
            </button>
          </WizardScreen>
        )}

        {/* ==================== MOOD / CATEGORY ==================== */}
        {step === "mood" && (
          <WizardScreen
            title="What are you in the mood for?"
            subtitle="Select one or more categories"
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-2xl mx-auto mb-6">
              {picker.availableCategories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => picker.toggleCategory(cat)}
                  aria-pressed={filters.categories.includes(cat)}
                  className={`px-4 py-3 rounded-xl text-sm font-medium transition-all flex items-center justify-center gap-2 ${
                    filters.categories.includes(cat)
                      ? "bg-amber-500 text-black"
                      : "bg-white/10 hover:bg-white/20 text-white"
                  }`}
                >
                  {filters.categories.includes(cat) && <span className="w-5 h-5">{Icons.check}</span>}
                  {cat}
                </button>
              ))}
            </div>
            <button
              onClick={picker.confirmMood}
              className="bg-gradient-to-r from-amber-500 to-orange-600 text-black px-8 py-3 rounded-full font-bold transition-all hover:scale-105"
            >
              {filters.categories.length > 0 ? "Continue" : "Surprise Me!"}
            </button>
          </WizardScreen>
        )}

        {/* ==================== EXPANSIONS ==================== */}
        {step === "expansions" && (
          <WizardScreen
            title="Include expansions?"
          >
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <button
                onClick={() => picker.chooseExpansions(true)}
                className="bg-white/10 hover:bg-purple-500/20 border-2 border-transparent hover:border-purple-500 rounded-2xl px-12 py-8 transition-all hover:scale-105"
              >
                <span className="text-purple-400 flex justify-center mb-2 w-12 h-12 mx-auto">{Icons.package}</span>
                <span className="text-xl font-bold block">Yes</span>
                <span className="text-stone-400 text-sm block">Show everything</span>
              </button>
              <button
                onClick={() => picker.chooseExpansions(false)}
                className="bg-white/10 hover:bg-amber-500/20 border-2 border-transparent hover:border-amber-500 rounded-2xl px-12 py-8 transition-all hover:scale-105"
              >
                <span className="text-amber-400 flex justify-center mb-2 w-12 h-12 mx-auto">{Icons.play}</span>
                <span className="text-xl font-bold block">No</span>
                <span className="text-stone-400 text-sm block">Base games only</span>
              </button>
            </div>
          </WizardScreen>
        )}
    </>
  );
}
