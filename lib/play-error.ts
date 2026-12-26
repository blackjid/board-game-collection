import { HttpError } from "./http-error";

/** A play that cannot be saved as submitted. The message is shown to the user. */
export class PlayError extends HttpError {
  constructor(message: string, status: 400 | 409) {
    super(message, status);
    this.name = "PlayError";
  }
}
