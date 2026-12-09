/** Provider-neutral failures. Each provider translates its own errors into these. */
export class AiRefusal extends Error {
  constructor(category) { super("The model declined this request."); this.category = category || null; }
}
export class AiTruncated extends Error {
  constructor() { super("The model's answer was cut off."); }
}
export class AiBusy extends Error {}
export class AiAuth extends Error {}
export class AiTimeout extends Error {}
export class AiTooManySteps extends Error {}
