// What e2e/seed.ts puts in the database. All invented.
export const ADMIN = {
  email: "admin@example.test",
  password: "e2e-only-password",
  name: "Sam Example",
};

const game = (
  id: string,
  name: string,
  minPlayers: number,
  maxPlayers: number,
  playtime: number
) => ({ id, name, minPlayers, maxPlayers, minPlaytime: playtime, maxPlaytime: playtime });

export const GAMES = [
  game("900001", "Lantern Harbor", 2, 4, 30),
  game("900002", "Copper Orchard", 2, 4, 60),
  game("900003", "Moss and Meadow", 1, 2, 20),
  game("900004", "Clockwork Ferry", 3, 5, 90),
  game("900005", "Signal Peak", 5, 8, 45),
];
