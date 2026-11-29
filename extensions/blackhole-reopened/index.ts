/**
 * pi-blackhole-reopened — local Pi extension entrypoint.
 *
 * The same deterministic compaction + observational memory as the durable
 * entrypoint (durable.ts), wired for the local pi-coding-agent host so the user
 * can `pi upgrade` and keep the SAME extension. Durable-worker hosting imports
 * the durable subpath instead.
 *
 * Deterministic compaction rides the local host's `session_before_compact`
 * hook: for an automatic compaction (threshold/overflow, no custom
 * instructions) it returns `{ compaction }` built from compile() — zero model
 * calls. FAIL-OPEN: any error, or a manual compaction carrying
 * customInstructions, defers to the stock LLM summarizer (the hook returns
 * nothing), so a blackhole bug never blocks a compaction.
 *
 * Node seams (createHash, ~/.pi/agent storage, git) are wired here; the durable
 * entrypoint injects workerd-safe equivalents.
 *
 * Like every extension in this package, it is DISABLED by default: the
 * compaction hook installs only when opted in via PI_BLACKHOLE_REOPENED=true
 * (or "1"/"yes"). Without the opt-in the extension is an inert no-op, so
 * installing/upgrading the package never silently changes compaction behavior.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { createHash } from "node:crypto";
import { compile } from "./src/core/summarize.js";
import { configureHashId } from "./src/om/ids.js";
import { configureTokenEstimators } from "./src/om/tokens.js";
import { calculateContextTokens, estimateTokens } from "@earendil-works/pi-coding-agent";
import { configureGitRunner } from "./src/extract/git-status.js";
import { execFileSync } from "node:child_process";

/** Truthy opt-in values for PI_BLACKHOLE_REOPENED. */
const OPT_IN = new Set(["1", "true", "yes"]);

export default function (pi: ExtensionAPI) {
	if (!OPT_IN.has((process.env.PI_BLACKHOLE_REOPENED ?? "").trim().toLowerCase())) return;

	// Wire the Node seams the shared core needs.
	configureHashId((content) => createHash("sha256").update(content).digest("hex"));
	configureTokenEstimators({
		calculateContextTokens: (u) => calculateContextTokens(u as never),
		estimateMessageTokens: (m) => estimateTokens(m as never),
	});
	configureGitRunner((args, cwd) =>
		execFileSync("git", args, {
			cwd,
			encoding: "utf-8",
			stdio: ["ignore", "pipe", "ignore"],
			timeout: 5000,
		}),
	);

	pi.on("session_before_compact", (event) => {
		// Manual compact("focus on X") carries customInstructions the structural
		// summary cannot honor — defer to the stock LLM path (fail-open).
		if (event.customInstructions !== undefined) return undefined;
		try {
			const { preparation } = event;
			const summary = compile({
				messages: preparation.messagesToSummarize as never,
				previousSummary: preparation.previousSummary,
			});
			if (!summary || summary.trim().length === 0) return undefined;
			return {
				compaction: {
					summary,
					firstKeptEntryId: preparation.firstKeptEntryId,
					tokensBefore: preparation.tokensBefore,
				},
			};
		} catch {
			// A blackhole bug must never block a compaction.
			return undefined;
		}
	});
}
