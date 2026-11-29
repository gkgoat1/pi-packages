import type { NormalizedBlock } from "../types.js";
/** Total goal lines kept per summary section (shared with the merge cap). */
export declare const MAX_GOALS = 8;
export declare const extractGoals: (blocks: NormalizedBlock[]) => string[];
