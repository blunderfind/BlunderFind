import { translatableError } from './i18n';
import { openConfigured, type EngineConfig } from './engines';
import { gameLimit } from './game';
import type { UciEngine } from './uci';

/** Engine opened during a game: it stays alive between moves to make use of the search memory. */
export class GameSession {
  private constructor(
    private readonly motor: UciEngine,
    readonly cfg: EngineConfig,
    readonly nome: string,
  ) {}

  /** `elo` limits the strength of engines that declare UCI_Elo (Stockfish and similar); ignored in the others. */
  static async open(cfg: EngineConfig, elo?: number): Promise<GameSession> {
    const opcoes = { ...cfg.options };
    if (elo && cfg.family !== 'maia' && cfg.family !== 'lc0') {
      opcoes['UCI_LimitStrength'] = 'true';
      opcoes['UCI_Elo'] = String(Math.round(elo));
    }
    const { engine: motor, identidade } = await openConfigured({ ...cfg, options: opcoes });
    return new GameSession(motor, cfg, identidade.name);
  }

  /** Chooses the engine's move after `lances` (UCI notation) from the starting position or from `fenInicial`. */
  async chooseMove(lances: string[], fenInicial?: string): Promise<{ uci: string; cp?: number; mate?: number }> {
    const r = await this.motor.analyze({ fen: fenInicial, moves: lances }, gameLimit(this.cfg.family), undefined, 60_000);
    if (r.best === '(none)') throw translatableError('err.engine_nomove');
    return { uci: r.best, cp: r.info.cp, mate: r.info.mate };
  }

  async finish(): Promise<void> {
    await this.motor.finish().catch(() => undefined);
  }
}
