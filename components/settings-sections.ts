import { Database, Info, MapPin, Palette, Play, Settings, User, UsersRound } from "lucide-react";

import { BggIcon } from "@/components/BggIcon";

/** The sections of the settings, for the sidebar and the phone's list of them */
export const SETTINGS_GROUPS = [
  {
    label: "Collection",
    sections: [
      { id: "general", label: "General", Icon: Settings },
      { id: "customization", label: "Customization", Icon: Palette },
      { id: "boardgamegeek", label: "BoardGameGeek", Icon: BggIcon },
      { id: "data", label: "Data", Icon: Database },
    ],
  },
  {
    label: "People and places",
    sections: [
      { id: "players", label: "Players", Icon: UsersRound },
      { id: "users", label: "Users", Icon: User },
      { id: "locations", label: "Locations", Icon: MapPin },
    ],
  },
  {
    label: "App",
    sections: [
      { id: "sessions", label: "Pick sessions", Icon: Play },
      { id: "about", label: "About", Icon: Info },
    ],
  },
];
