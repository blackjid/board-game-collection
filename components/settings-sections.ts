import {
  Database, Info, MapPin, MessageCircleQuestionMark, Palette, Play, Settings, User, UsersRound,
} from "lucide-react";

import { BggIcon } from "@/components/BggIcon";

/** The sections of the settings, for the sidebar and the phone's list of them */
const GROUPS = [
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
      { id: "ask", label: "Ask", Icon: MessageCircleQuestionMark },
      { id: "sessions", label: "Pick sessions", Icon: Play },
      { id: "about", label: "About", Icon: Info },
    ],
  },
];

/** "Ask" is only there when the server has a key for it (lib/ai-key.ts) */
export const settingsGroups = (askEnabled: boolean) =>
  GROUPS.map((group) => ({
    ...group,
    sections: group.sections.filter(({ id }) => id !== "ask" || askEnabled),
  }));
