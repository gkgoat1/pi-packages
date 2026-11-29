/**
 * Question batch model + the transport seam.
 *
 * The workerd-safe core of the question-tool: build a question batch, submit it
 * to the worker's question DO, and poll for answers. Transport is INJECTED (the
 * local Pi extension fetches over HTTPS with the agent's session credential; the
 * durable worker calls the DO directly) — no node: imports, no global fetch
 * assumption.
 *
 * The question/answer data model mirrors gkqa's shared models (the worker's
 * question DO + operator inbox card are unchanged by this fold).
 */
/** Validate a question batch, fail-closed (mirrors the worker route's checks). */
export function validateBatch(request, maxQuestions = 20) {
    if (!Array.isArray(request.questions) || request.questions.length === 0)
        return "Questions required";
    if (request.questions.length > maxQuestions)
        return "Too many questions";
    for (const q of request.questions) {
        if (typeof q.id !== "string" || q.id.length === 0)
            return "Invalid question id";
        if (typeof q.title !== "string" || typeof q.body !== "string")
            return "Invalid question";
    }
    return undefined;
}
let batchCounter = 0;
/** Build a validated batch from a tool's question args. */
export function buildBatch(questions, context) {
    return {
        questions: questions.map((q, i) => ({
            id: `q${++batchCounter}-${i}`,
            title: q.title,
            body: q.body,
            ...(q.recommendedAnswer !== undefined ? { recommendedAnswer: q.recommendedAnswer } : {}),
        })),
        ...(context !== undefined ? { context } : {}),
    };
}
/** Map a batch's answers into the tool's result shape. */
export function answersToResult(questions, answers) {
    const byId = new Map(answers.map((a) => [a.questionId, a.text]));
    const out = {};
    for (const q of questions) {
        const text = byId.get(q.id);
        if (text !== undefined)
            out[q.title] = text;
    }
    return out;
}
