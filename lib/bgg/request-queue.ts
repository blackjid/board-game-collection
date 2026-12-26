interface Lane {
  busy: boolean;
  waiting: (() => void)[];
}

/**
 * Requests to BoardGameGeek start at least `gapMs` apart. Background ones run one
 * at a time; so do urgent ones (someone is waiting), which do not wait for a
 * background request to finish: at most one of each is in flight.
 */
export class RequestQueue {
  private lastStart = 0;
  private readonly urgent: Lane = { busy: false, waiting: [] };
  private readonly background: Lane = { busy: false, waiting: [] };

  constructor(private readonly gapMs: number) {}

  /** Throws if the turn has not come by `deadline` */
  async run<T>(
    task: () => Promise<T>,
    { urgent = false, deadline }: { urgent?: boolean; deadline: number }
  ): Promise<T> {
    const lane = urgent ? this.urgent : this.background;
    await this.turn(lane, deadline);
    try {
      // Reserve the start before waiting, so the other lane keeps its distance
      const start = Math.max(Date.now(), this.lastStart + this.gapMs);
      this.lastStart = start;
      const wait = start - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      return await task();
    } finally {
      const next = lane.waiting.shift();
      if (next) next();
      else lane.busy = false;
    }
  }

  private turn(lane: Lane, deadline: number): Promise<void> {
    if (!lane.busy) {
      lane.busy = true;
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const start = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        lane.waiting.splice(lane.waiting.indexOf(start), 1);
        reject(new Error("timed out waiting for other BoardGameGeek requests"));
      }, Math.max(deadline - Date.now(), 0));
      lane.waiting.push(start);
    });
  }
}
