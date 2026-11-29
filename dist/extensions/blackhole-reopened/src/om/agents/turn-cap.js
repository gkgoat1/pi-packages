/**
 * Turn cap a loop spreads into its `AgentLoopConfig` when `maxTurns` is configured.
 *
 * @param maxTurns Completed turns allowed before the cap ends the run. Must be a
 *   positive integer: `0`/`-1` would end the run on its first turn and `NaN`
 *   would disable the cap entirely, so callers omit the cap instead of passing
 *   a non-positive value. Resolved config already guarantees the contract
 *   (`positiveInt` normalization of `agentMaxTurns`), so this only fires on a
 *   programming error.
 * @throws {RangeError} When `maxTurns` is not a positive integer.
 */
export function createTurnCap(maxTurns) {
    if (!Number.isInteger(maxTurns) || maxTurns <= 0) {
        throw new RangeError(`createTurnCap requires a positive integer turn cap, got ${maxTurns}`);
    }
    let legacyTurns = 0;
    let finishTurns = 0;
    let exhausted = false;
    const hardExited = (context) => {
        const stopReason = context.message?.stopReason;
        return stopReason === "error" || stopReason === "aborted";
    };
    // A turn that produced no tool results is a model that stopped on its own,
    // not pending work the cap truncated. Pi 0.87 always sends `toolResults`
    // (possibly empty); a host that omits the field predates the distinction,
    // so assume work to preserve the previous behavior there.
    const didToolWork = (context) => {
        if (!("toolResults" in context) || context.toolResults === undefined)
            return true;
        return context.toolResults.length > 0;
    };
    return {
        shouldStopAfterTurn: (context) => {
            if (hardExited(context))
                return false;
            legacyTurns++;
            if (legacyTurns < maxTurns)
                return false;
            if (didToolWork(context))
                exhausted = true;
            return true;
        },
        finishTurn: (context) => {
            if (hardExited(context))
                return undefined;
            finishTurns++;
            if (finishTurns < maxTurns)
                return undefined;
            if (didToolWork(context))
                exhausted = true;
            return { action: "end" };
        },
        get exhausted() {
            return exhausted;
        },
    };
}
