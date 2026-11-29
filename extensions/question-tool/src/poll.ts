/**
 * Answer polling — fail-soft, abort-aware, bounded.
 *
 * Local path (review point 2): blocks until answered, but NEVER hangs the
 * session unbounded — a poll timeout returns an explicit error result, and the
 * tool respects abort (Esc kills the call). The durable path parks instead of
 * polling (durable.ts); this helper is the local extension's blocking loop.
 */

import type { QuestionTransport, Answer } from "./core.js";

export interface PollOptions {
	/** Milliseconds between polls (default 2000). */
	intervalMs?: number;
	/** Overall deadline in ms (default 10 minutes); on expiry returns a timeout. */
	timeoutMs?: number;
	/** Abort signal (Esc kills the call). */
	signal?: AbortSignal;
	/** Injectable sleep (tests). */
	sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
	/** Injectable clock (tests). */
	now?: () => number;
}

export type PollOutcome =
	| { kind: "answered"; answers: Answer[] }
	| { kind: "timeout" }
	| { kind: "aborted" }
	| { kind: "gone" };

const defaultSleep = (ms: number, signal?: AbortSignal): Promise<void> =>
	new Promise((resolve, reject) => {
		const timer = setTimeout(resolve, ms);
		signal?.addEventListener("abort", () => {
			clearTimeout(timer);
			reject(new DOMException("aborted", "AbortError"));
		});
	});

/**
 * Poll a batch until answered, timed out, aborted, or the batch is gone.
 * Resolves with an explicit outcome — never throws on transport errors (they
 * degrade to a retry until the deadline).
 */
export async function pollUntilAnswered(
	transport: QuestionTransport,
	batchId: string,
	options: PollOptions = {},
): Promise<PollOutcome> {
	const interval = options.intervalMs ?? 2000;
	const timeout = options.timeoutMs ?? 10 * 60 * 1000;
	const sleep = options.sleep ?? defaultSleep;
	const now = options.now ?? Date.now;
	const deadline = now() + timeout;

	while (now() < deadline) {
		if (options.signal?.aborted) return { kind: "aborted" };
		try {
			const answers = await transport.pollAnswers(batchId);
			if (answers.length > 0) return { kind: "answered", answers };
		} catch {
			// Transport hiccup: keep polling until the deadline.
		}
		// If the batch vanished, stop.
		if (transport.batchStatus) {
			try {
				const status = await transport.batchStatus(batchId);
				if (!status) return { kind: "gone" };
				if (status.status !== "open" && status.status !== "handoff") return { kind: "gone" };
			} catch {
				// status check failure is non-fatal
			}
		}
		try {
			await sleep(interval, options.signal);
		} catch {
			return { kind: "aborted" };
		}
	}
	return { kind: "timeout" };
}
