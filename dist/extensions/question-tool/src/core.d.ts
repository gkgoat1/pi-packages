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
export interface Question {
    id: string;
    title: string;
    body: string;
    recommendedAnswer?: string;
}
export interface Answer {
    questionId: string;
    text: string;
    submittedBy: string;
    submittedAt: number;
}
export interface BatchCreateRequest {
    context?: string;
    questions: Question[];
}
export interface BatchCreateResponse {
    id: string;
    expiresAt: number;
    runnerId?: string;
}
export interface AnswersResponse {
    answers: Answer[];
}
/** The transport seam: how a batch is created and answers polled. Injected so
 *  the core is runtime-agnostic (local fetch vs worker DO call). */
export interface QuestionTransport {
    /** Create a batch; resolves with the batch id + expiry. The optional
     *  `hint.taskId` tags the batch with the asking (parked) task so the worker's
     *  answer path can signal it — the cloud cross-DO wake wire. */
    createBatch(request: BatchCreateRequest, hint?: {
        taskId?: string;
    }): Promise<BatchCreateResponse>;
    /** Poll a batch's answers; resolves with the current answers (empty while open). */
    pollAnswers(batchId: string): Promise<Answer[]>;
    /** The batch's status; resolves undefined when the batch is gone. */
    batchStatus?(batchId: string): Promise<{
        status: string;
        expiresAt: number;
    } | undefined>;
}
/** Validate a question batch, fail-closed (mirrors the worker route's checks). */
export declare function validateBatch(request: BatchCreateRequest, maxQuestions?: number): string | undefined;
/** Build a validated batch from a tool's question args. */
export declare function buildBatch(questions: Array<{
    title: string;
    body: string;
    recommendedAnswer?: string;
}>, context?: string): BatchCreateRequest;
/** Map a batch's answers into the tool's result shape. */
export declare function answersToResult(questions: Question[], answers: Answer[]): Record<string, string>;
