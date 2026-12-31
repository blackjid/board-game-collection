// A player's colour, like a playing piece: the same in both themes
const COLORS = ["#f87171", "#fbbf24", "#34d399", "#60a5fa", "#f472b6", "#a3e635", "#e7e5e4"];

/** `index`: the player's place among all, oldest first. More players than colours share them */
export const playerColor = (index: number) => COLORS[index % COLORS.length];
