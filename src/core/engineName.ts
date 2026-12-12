/** Names of well-known chess engines (and Lucas Chess's own opponents), at the start of a PGN player name. */
const ENGINES =
  /^(stockfish|houdini|komodo|dragon|lc0|leela|maia|alphazero|torch|berserk|ethereal|rubichess|igel|fire|critter|rybka|fritz|shredder|junior|hiarcs|crafty|gnuchess|arasan|senpai|laser|koivisto|caissa|clover|viridithas|obsidian|tcec|kaissa)\b/i;

/** True when a PGN player name looks like a chess engine, so there is no human to ask "is this you?" about. */
export function looksLikeEngine(name: string): boolean {
  return ENGINES.test(name.trim());
}
