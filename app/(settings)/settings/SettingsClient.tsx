"use client";

import { createContext, useContext } from "react";
import { useSearchParams } from "next/navigation";

import { GeneralSection } from "./sections/GeneralSection";
import { CustomizationSection } from "./sections/CustomizationSection";
import { BoardGameGeekSection } from "./sections/BoardGameGeekSection";
import { SessionsSection } from "./sections/SessionsSection";
import { UsersSection } from "./sections/UsersSection";
import { PlayersSection } from "./sections/PlayersSection";
import { LocationsSection } from "./sections/LocationsSection";
import { AboutSection } from "./sections/AboutSection";
import { DataSection } from "./sections/DataSection";
import { SettingsIndex } from "./SettingsIndex";

// ============================================================================
// Types and Context
// ============================================================================

interface CurrentUser {
  id: string;
  email: string;
  name: string | null;
  role: string;
}

interface SettingsContextType {
  currentUser: CurrentUser | null;
}

export const SettingsContext = createContext<SettingsContextType>({
  currentUser: null,
});

export function useSettings() {
  return useContext(SettingsContext);
}

// ============================================================================
// Section Configuration
// ============================================================================

export const SECTION_COMPONENTS = {
  general: GeneralSection,
  customization: CustomizationSection,
  boardgamegeek: BoardGameGeekSection,
  sessions: SessionsSection,
  users: UsersSection,
  players: PlayersSection,
  locations: LocationsSection,
  data: DataSection,
  about: AboutSection,
};

export type SectionId = keyof typeof SECTION_COMPONENTS;

// ============================================================================
// Main Settings Client Component
// ============================================================================

/** The layout lets only admins in, and page.tsx passes who it is */
export function SettingsClient({ currentUser }: { currentUser: CurrentUser }) {
  const section = useSearchParams().get("section");
  const Section = SECTION_COMPONENTS[section as SectionId] ?? GeneralSection;

  return (
    <SettingsContext.Provider value={{ currentUser }}>
      {section ? (
        <Section />
      ) : (
        <>
          <div className="md:hidden">
            <SettingsIndex />
          </div>
          {/* Wider windows have the list in the sidebar, and start with its first */}
          <div className="max-md:hidden">
            <GeneralSection />
          </div>
        </>
      )}
    </SettingsContext.Provider>
  );
}
