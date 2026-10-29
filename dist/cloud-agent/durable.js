// extensions/cloud-agent/env-tokens.ts
var TOKEN_PREFIX = "gkgoat-env";
var HEX_64 = /^[0-9a-f]{64}$/;
function base64url(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function sha256hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function storageKey(tokenId) {
  return `envtoken:${tokenId}`;
}
async function mintEnvToken(storage, options) {
  const tokenId = base64url(crypto.getRandomValues(new Uint8Array(12)));
  const secret = base64url(crypto.getRandomValues(new Uint8Array(24)));
  const token = `${TOKEN_PREFIX}.${tokenId}.${secret}`;
  const record = {
    tokenId,
    envId: options.envId,
    readOnly: options.readOnly === true,
    ...options.jailRoot !== void 0 ? { jailRoot: options.jailRoot } : {},
    createdAt: Date.now(),
    hash: await sha256hex(token)
  };
  await storage.put(storageKey(tokenId), record);
  return { tokenId, token };
}
async function revokeEnvToken(storage, tokenId) {
  const record = await storage.get(storageKey(tokenId));
  if (!record || record.revokedAt !== void 0) return false;
  await storage.put(storageKey(tokenId), { ...record, revokedAt: Date.now() });
  return true;
}
async function listEnvTokens(storage) {
  const entries = await storage.list({ prefix: "envtoken:" });
  return [...entries.values()].map(({ hash: _hash, ...meta }) => meta);
}
async function verifyEnvToken(storage, token) {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX) return void 0;
  const tokenId = parts[1];
  if (!/^[A-Za-z0-9_-]{8,32}$/.test(tokenId)) return void 0;
  const record = await storage.get(storageKey(tokenId));
  if (!record || record.revokedAt !== void 0) return void 0;
  const presented = await sha256hex(token);
  if (!HEX_64.test(presented) || presented !== record.hash) return void 0;
  const { hash: _hash, ...meta } = record;
  return meta;
}

// extensions/cloud-agent/interobject.ts
import { defineExtension, defineTool } from "@earendil-works/pi-durable";
import { Type } from "@earendil-works/pi-ai";
var AGENT_NAME = /^[a-z0-9-]{1,64}$/;
var DEPTH_PREFIX = "interobject-depth:";
function parseCloudInterobjectConfig(raw) {
  if (!raw || raw.trim().length === 0) return void 0;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return void 0;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return void 0;
  const record = parsed;
  if (record.enabled !== true) return void 0;
  if (typeof record.maxDepth !== "number" || !Number.isSafeInteger(record.maxDepth) || record.maxDepth < 1 || record.maxDepth > 16)
    return void 0;
  return { enabled: true, maxDepth: record.maxDepth };
}
async function readInterobjectDepth(storage, conversationId) {
  const value = await storage.get(`${DEPTH_PREFIX}${String(conversationId)}`);
  if (!value || typeof value.depth !== "number" || typeof value.fromAgent !== "string") return void 0;
  return value;
}
async function writeInterobjectDepth(storage, conversationId, stamp) {
  await storage.put(`${DEPTH_PREFIX}${String(conversationId)}`, stamp);
}
function createInterobjectExtension(options) {
  if (!options.enabled) return void 0;
  const delegate = defineTool({
    name: "agent_delegate",
    description: "Delegate a task to another cloud agent by name and wait for its answer. The call carries this agent's identity and a bounded delegation depth.",
    parameters: Type.Object({
      agent: Type.String({ description: "The target cloud agent's name" }),
      prompt: Type.String({ description: "The task for the target agent" }),
      operationId: Type.Optional(Type.String({ description: "Idempotency key for the delegation; a fresh one is minted when omitted" }))
    }),
    execute: async (args, api, context) => {
      if (!AGENT_NAME.test(args.agent)) {
        return { isError: true, output: [{ type: "text", text: `invalid agent name: ${args.agent}` }] };
      }
      const stamp = await options.readDepth(api.conversationId, context);
      const depth = stamp?.depth ?? 0;
      const childDepth = depth + 1;
      if (childDepth > options.maxDepth) {
        return {
          isError: true,
          output: [
            {
              type: "text",
              text: `agent_delegate refused: delegation depth ${childDepth} would exceed the bound ${options.maxDepth} (this conversation is at depth ${depth}).`
            }
          ]
        };
      }
      const operationId = args.operationId ?? crypto.randomUUID();
      const target = options.namespace.get(options.namespace.idFromName(args.agent));
      let result;
      try {
        result = await target.submitInterobject({
          fromAgent: options.agentName,
          depth: childDepth,
          prompt: args.prompt,
          operationId
        });
      } catch (error) {
        return {
          isError: true,
          output: [{ type: "text", text: `agent_delegate to ${args.agent} failed: ${error instanceof Error ? error.message : String(error)}` }]
        };
      }
      return {
        output: [
          {
            type: "text",
            text: `agent ${args.agent} (session ${result.session}) answered with status ${result.status}:
${result.answer ?? "(no answer)"}`
          }
        ]
      };
    }
  });
  return defineExtension({
    name: "interobject",
    tools: [delegate]
  });
}
export {
  createInterobjectExtension,
  listEnvTokens,
  mintEnvToken,
  parseCloudInterobjectConfig,
  readInterobjectDepth,
  revokeEnvToken,
  verifyEnvToken,
  writeInterobjectDepth
};
