import { check, isObject, isOptionalText, isText } from "./api-route";
import { MAX_SCORE, MAX_TEAM_LENGTH, OUTCOMES } from "./play-result";

/** Types and sizes of a play body; the routes check what is required */
export function checkPlayInput(body: Record<string, unknown>) {
  const { playedAt, location, savedLocationId, duration, notes, players, expansionIds, sessionCode, outcome, clientId, loggedBy } = body;

  check(isOptionalText(playedAt, 40), "Invalid date");
  check(isOptionalText(location, 200), "Location must be at most 200 characters");
  check(isOptionalText(savedLocationId, 64), "Invalid savedLocationId");
  check(isOptionalText(sessionCode, 16), "Invalid sessionCode");
  check(isOptionalText(clientId, 64), "Invalid clientId");
  check(isOptionalText(loggedBy, 64), "Invalid loggedBy");
  check(isOptionalText(notes, 5000), "Notes must be at most 5000 characters");
  check(
    duration === undefined || duration === null ||
      (Number.isInteger(duration) && (duration as number) <= 100_000),
    "Duration must be a whole number of minutes"
  );
  check(
    players === undefined ||
      (Array.isArray(players) && players.length <= 50 &&
        players.every(
          (p) => isObject(p) && isText(p.name, 100) && isOptionalText(p.playerId, 64) &&
            (p.isWinner === undefined || typeof p.isWinner === "boolean") &&
            (p.score === undefined || p.score === null ||
              (Number.isFinite(p.score) && Math.abs(p.score as number) <= MAX_SCORE)) &&
            isOptionalText(p.team, MAX_TEAM_LENGTH)
        )),
    "Invalid players"
  );
  check(
    outcome === undefined || outcome === null || OUTCOMES.includes(outcome as never),
    "Invalid result type"
  );
  if (outcome !== undefined) {
    // The winners follow the result type, so they come together
    check(Array.isArray(players), "Send the players with the result type");
    check(
      outcome === "team" || !(players as { team?: unknown }[]).some((p) => p.team),
      "Teams need the team result type"
    );
  }
  check(
    expansionIds === undefined ||
      (Array.isArray(expansionIds) && expansionIds.length <= 100 &&
        expansionIds.every((id) => isText(id, 64))),
    "Invalid expansionIds"
  );
}
