// extensions/classifier-hooks/durable.ts
import { defineExtension, hook, section, ToolTask } from "@earendil-works/pi-durable";
var MEMO_PREFIX = "classifier-hooks:";
function memoizeVerdict(allow, reason) {
  const value = { allow };
  if (reason !== void 0) value.reason = reason;
  return value;
}
function readMemoizedVerdict(value) {
  if (!value || typeof value.allow !== "boolean") return void 0;
  return { allow: value.allow, ...typeof value.reason === "string" ? { reason: value.reason } : {} };
}
function isAlwaysSafe(tool, alwaysSafe) {
  for (const entry of alwaysSafe) {
    if (entry.endsWith("*")) {
      if (tool.startsWith(entry.slice(0, -1))) return true;
    } else if (tool === entry) {
      return true;
    }
  }
  return false;
}
function createClassifierHooksExtension(options = {}) {
  const enabled = options.enabled === true;
  const failClosed = options.failClosed !== false;
  const alwaysSafe = options.alwaysSafe ?? [];
  const emit = (entry, api, context) => {
    try {
      options.onDecision?.(entry, api.conversationId, context);
    } catch {
    }
  };
  const extension = defineExtension({
    name: "classifier-hooks",
    sections: [
      section("classifier-hooks", () => {
        if (!enabled) return void 0;
        const lines = [
          "Tool calls are reviewed by a decision classifier before they run. A call the classifier denies, or cannot clearly allow, is blocked."
        ];
        if (alwaysSafe.length > 0) {
          lines.push(`Tools exempt from review: ${alwaysSafe.join(", ")}.`);
        }
        lines.push("A blocked call stays blocked for this task; do not retry the same tool expecting a different outcome.");
        return lines.join("\n");
      })
    ],
    hooks: [
      hook(ToolTask, {
        beforeTool: async (call, api, context) => {
          if (!enabled) return void 0;
          if (isAlwaysSafe(call.name, alwaysSafe)) {
            emit({ tool: call.name, timestamp: Date.now(), outcome: "skipped", nested: call.parent !== void 0 }, api, context);
            return void 0;
          }
          const memoKey = `${MEMO_PREFIX}${call.name}`;
          const memoized = readMemoizedVerdict(await api.memo(memoKey, context));
          if (memoized) {
            emit(
              { tool: call.name, timestamp: Date.now(), outcome: memoized.allow ? "allowed" : "denied", reason: memoized.reason, nested: call.parent !== void 0 },
              api,
              context
            );
            if (memoized.allow) return void 0;
            return { block: `Classifier Hooks: ${call.name} was denied for this task: ${memoized.reason ?? "no reason given"}` };
          }
          const decider = options.decide;
          if (!decider) {
            const reason2 = "no decision classifier configured";
            if (!failClosed) {
              emit({ tool: call.name, timestamp: Date.now(), outcome: "allowed", reason: reason2, nested: call.parent !== void 0 }, api, context);
              return void 0;
            }
            await api.memo(memoKey, memoizeVerdict(false, reason2), context);
            emit({ tool: call.name, timestamp: Date.now(), outcome: "blocked", reason: reason2, nested: call.parent !== void 0 }, api, context);
            return { block: `Classifier Hooks: ${call.name} blocked \u2014 ${reason2} (fail-closed).` };
          }
          const info = options.describeTool?.(call.name);
          const declaration = {
            tool: call.name,
            description: info?.description,
            parameters: info?.parameters,
            nested: call.parent !== void 0
          };
          let verdict;
          try {
            verdict = await decider(declaration, api, context);
          } catch (error) {
            const reason2 = `classifier failed: ${error instanceof Error ? error.message : String(error)}`;
            if (!failClosed) {
              emit({ tool: call.name, timestamp: Date.now(), outcome: "allowed", reason: reason2, nested: call.parent !== void 0 }, api, context);
              return void 0;
            }
            await api.memo(memoKey, memoizeVerdict(false, reason2), context);
            emit({ tool: call.name, timestamp: Date.now(), outcome: "blocked", reason: reason2, nested: call.parent !== void 0 }, api, context);
            return { block: `Classifier Hooks: ${call.name} blocked \u2014 ${reason2} (fail-closed).` };
          }
          if (verdict.decision === "allow") {
            await api.memo(memoKey, memoizeVerdict(true, verdict.reason), context);
            emit({ tool: call.name, timestamp: Date.now(), outcome: "allowed", reason: verdict.reason, nested: call.parent !== void 0 }, api, context);
            return void 0;
          }
          if (verdict.decision === "deny") {
            await api.memo(memoKey, memoizeVerdict(false, verdict.reason), context);
            emit({ tool: call.name, timestamp: Date.now(), outcome: "denied", reason: verdict.reason, nested: call.parent !== void 0 }, api, context);
            return { block: `Classifier Hooks: ${call.name} denied by the decision classifier: ${verdict.reason}` };
          }
          const reason = "classifier returned an ambiguous verdict";
          if (!failClosed) {
            emit({ tool: call.name, timestamp: Date.now(), outcome: "allowed", reason, nested: call.parent !== void 0 }, api, context);
            return void 0;
          }
          await api.memo(memoKey, memoizeVerdict(false, reason), context);
          emit({ tool: call.name, timestamp: Date.now(), outcome: "blocked", reason, nested: call.parent !== void 0 }, api, context);
          return { block: `Classifier Hooks: ${call.name} blocked \u2014 ${reason} (fail-closed).` };
        }
      })
    ]
  });
  return extension;
}
var durable_default = createClassifierHooksExtension;
export {
  createClassifierHooksExtension,
  durable_default as default
};
