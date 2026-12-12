export interface ActiveItem {
  id: string;
  /** positions analyzed so far and the game's total */
  done: number;
  total: number;
}

export interface QueueState {
  active: boolean;
  /** the games being analyzed now (several at once when the machine allows) */
  activeOnes: ActiveItem[];
  /** the one that has been under analysis the longest: the UI shows its name */
  current?: ActiveItem;
  /** how many are still waiting their turn (not counting those under analysis) */
  queued: number;
  completed: number;
  failures: { id: string; error: string }[];
}

export type RunItem = (
  id: string,
  aoProgresso: (feito: number, total: number) => void,
  cancelado: () => boolean,
) => Promise<void>;

/**
 * Background task queue (analyzing games), with progress and cancellation. It runs up to `simultaneas()` games at the
 * same time; the value is read each time a worker needs to start, so changing the setting takes effect in the next
 * round.
 */
export class AnalysisQueue {
  private ids: string[] = [];
  private activeOnes = new Map<string, ActiveItem>();
  private completed = 0;
  private failures: QueueState['failures'] = [];
  private rodando = false;
  private trabalhadores = 0;
  /** each cancellation opens a new epoch: only the games that were already running are interrupted */
  private epoca = 0;

  constructor(
    private readonly executar: RunItem,
    private readonly aoMudar: (e: QueueState) => void,
    private readonly simultaneas: () => number = () => 1,
  ) {}

  state(): QueueState {
    const ativas = [...this.activeOnes.values()].map((a) => ({ ...a }));
    return { active: this.rodando, activeOnes: ativas, current: ativas[0], queued: this.ids.length, completed: this.completed, failures: [...this.failures] };
  }

  /** Adds games (ignoring those already in the queue or under analysis) and starts if it is stopped. */
  add(novos: string[]): void {
    for (const id of novos) {
      if (!this.activeOnes.has(id) && !this.ids.includes(id)) this.ids.push(id);
    }
    if (!this.rodando) {
      if (this.ids.length === 0) return;
      this.rodando = true;
      this.completed = 0;
      this.failures = [];
    }
    this.aoMudar(this.state());
    this.fill();
  }

  /** Cancels the games under analysis and empties the queue. */
  cancel(): void {
    if (!this.rodando) return;
    this.epoca++;
    this.ids = [];
    this.aoMudar(this.state());
  }

  /** Starts workers up to the limit of simultaneous games, while there are games waiting. */
  private fill(): void {
    const maximo = Math.max(1, Math.floor(this.simultaneas()));
    while (this.trabalhadores < maximo && this.ids.length > 0) {
      this.trabalhadores++;
      void this.work();
    }
  }

  private async work(): Promise<void> {
    try {
      for (let id = this.ids.shift(); id !== undefined; id = this.ids.shift()) await this.analyze(id);
    } finally {
      this.trabalhadores--;
      if (this.trabalhadores === 0) {
        this.rodando = false;
        this.aoMudar(this.state());
      }
    }
  }

  private async analyze(id: string): Promise<void> {
    const epoca = this.epoca;
    this.activeOnes.set(id, { id, done: 0, total: 0 });
    this.aoMudar(this.state());
    try {
      await this.executar(
        id,
        (feito, total) => {
          if (!this.activeOnes.has(id)) return;
          this.activeOnes.set(id, { id, done: feito, total });
          this.aoMudar(this.state());
        },
        () => this.epoca !== epoca,
      );
      this.completed++;
    } catch (e) {
      const erro = e instanceof Error ? e.message : 'erro desconhecido';
      if (erro !== 'cancelado') this.failures.push({ id, error: erro });
    } finally {
      this.activeOnes.delete(id);
    }
  }
}
