import { ChartColumn, History, Library } from "lucide-react";

/**
 * The app's sections, for the sidebar and the phone's tab bar: who gets which,
 * and which one is on screen.
 */
export function navEntries(signedIn: boolean, pathname: string) {
  const games = {
    href: "/",
    label: "Games",
    short: "Games",
    Icon: Library,
    active: pathname === "/" || pathname.startsWith("/game/"),
  };
  // Play data is for signed-in users
  if (!signedIn) return [games];
  return [
    games,
    { href: "/plays", label: "Plays", short: "Plays", Icon: History, active: pathname === "/plays" },
    {
      href: "/stats",
      label: "Statistics",
      short: "Stats",
      Icon: ChartColumn,
      active: /^\/stats(\/|$)/.test(pathname) || pathname.startsWith("/players/"),
    },
  ];
}
