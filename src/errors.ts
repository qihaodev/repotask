export class TaskError extends Error {
  public constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** Signals an already-rendered non-zero task result, not a new diagnostic. */
export class TaskFailedError extends TaskError {}
