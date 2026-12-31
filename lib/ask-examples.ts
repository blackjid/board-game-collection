/** Questions to begin with, for who does not know what to ask */
import { getPlayerLabels } from "./player-labels";
import { getPlayerIdOfUser, listPlayers } from "./players";

export async function getExampleQuestions(userId: string): Promise<string[]> {
  const [players, labels, you] = await Promise.all([listPlayers(), getPlayerLabels(), getPlayerIdOfUser(userId)]);
  const [first, second] = players
    .filter(({ id, playCount }) => id !== you && playCount)
    .sort((a, b) => (b.playCount ?? 0) - (a.playCount ?? 0))
    .map(({ id, displayName }) => labels.get(id) ?? displayName);
  return [
    "What can five of us play in an hour?",
    "What have we not played this year?",
    second ? `Something new for ${first} and ${second}?` : "Which game is quick to learn?",
  ];
}
