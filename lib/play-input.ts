import { check, isObject, isOptionalText, isText } from "./api-route";

/** Types and sizes of a play body; the routes check what is required */
export function checkPlayInput(body: Record<string, unknown>) {
  const { playedAt, location, savedLocationId, duration, notes, players, expansionIds, sessionCode } = body;

  check(isOptionalText(playedAt, 40), "Invalid date");
  check(isOptionalText(location, 200), "Location must be at most 200 characters");
  check(isOptionalText(savedLocationId, 64), "Invalid savedLocationId");
  check(isOptionalText(sessionCode, 16), "Invalid sessionCode");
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
            (p.isWinner === undefined || typeof p.isWinner === "boolean")
        )),
    "Invalid players"
  );
  check(
    expansionIds === undefined ||
      (Array.isArray(expansionIds) && expansionIds.length <= 100 &&
        expansionIds.every((id) => isText(id, 64))),
    "Invalid expansionIds"
  );
}
