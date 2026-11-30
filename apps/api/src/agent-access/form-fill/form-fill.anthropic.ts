import {
  generateText,
  jsonSchema,
  tool,
  type ModelMessage,
  type ToolSet,
} from "ai";
import type { LlmCall } from "../../ai/llm-model.factory";
import { toWellFormedText } from "../../ai/well-formed-text";

/**
 * The extension's in-page agent (page-agent) speaks OpenAI chat completions.
 * When the admin points `form_fill` at Claude, its request is translated here
 * for the Anthropic provider and the answer translated back, so the extension
 * never knows which model served it.
 */

type OpenAiToolCall = {
  id?: string;
  function?: { name?: string; arguments?: string };
};

type OpenAiMessage = {
  role?: string;
  content?: unknown;
  tool_calls?: OpenAiToolCall[];
  tool_call_id?: string;
  name?: string;
};

type OpenAiTool = {
  type?: string;
  function?: { name?: string; description?: string; parameters?: unknown };
};

export type OpenAiChatRequest = {
  messages?: unknown;
  tools?: unknown;
};

/** OpenAI content is a string or a list of parts; only text reaches Claude. */
function textOf(content: unknown): string {
  if (typeof content === "string") return toWellFormedText(content);
  if (!Array.isArray(content)) return "";
  return toWellFormedText(
    content
      .map((part) =>
        part && typeof part === "object" && "text" in part
          ? String((part as { text: unknown }).text ?? "")
          : "",
      )
      .filter(Boolean)
      .join("\n"),
  );
}

function parseArguments(raw: string | undefined): unknown {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/** Tool results carry the tool's name in AI SDK messages, not in OpenAI ones. */
function toolNamesById(messages: OpenAiMessage[]) {
  const names = new Map<string, string>();
  for (const message of messages) {
    for (const call of message.tool_calls ?? []) {
      if (call.id && call.function?.name)
        names.set(call.id, call.function.name);
    }
  }
  return names;
}

export function toAnthropicPrompt(request: OpenAiChatRequest): {
  system: string;
  messages: ModelMessage[];
} {
  const input = (
    Array.isArray(request.messages) ? request.messages : []
  ) as OpenAiMessage[];
  const names = toolNamesById(input);
  const system: string[] = [];
  const messages: ModelMessage[] = [];

  for (const message of input) {
    const text = textOf(message.content);
    switch (message.role) {
      case "system":
      case "developer":
        if (text) system.push(text);
        break;
      case "assistant": {
        const calls = (message.tool_calls ?? []).filter(
          (call) => call.function?.name,
        );
        messages.push({
          role: "assistant",
          content: [
            ...(text ? [{ type: "text" as const, text }] : []),
            ...calls.map((call, index) => ({
              type: "tool-call" as const,
              toolCallId: call.id ?? `call_${messages.length}_${index}`,
              toolName: call.function!.name!,
              input: parseArguments(call.function?.arguments),
            })),
          ],
        });
        break;
      }
      case "tool": {
        const toolCallId = message.tool_call_id ?? "";
        messages.push({
          role: "tool",
          content: [
            {
              type: "tool-result",
              toolCallId,
              toolName: names.get(toolCallId) ?? message.name ?? "tool",
              output: { type: "text", value: text },
            },
          ],
        });
        break;
      }
      default:
        messages.push({ role: "user", content: text });
    }
  }

  return { messages, system: system.join("\n\n") };
}

/** Declared without `execute`: the extension runs them, the model only asks. */
export function toAnthropicTools(tools: unknown): ToolSet | undefined {
  if (!Array.isArray(tools)) return undefined;
  const set: ToolSet = {};
  for (const entry of tools as OpenAiTool[]) {
    const name = entry.function?.name;
    if (!name) continue;
    set[name] = tool({
      description: entry.function?.description,
      inputSchema: jsonSchema(
        (entry.function?.parameters as object | undefined) ?? {
          type: "object",
          properties: {},
        },
      ),
    });
  }
  return Object.keys(set).length > 0 ? set : undefined;
}

export type AnthropicRelayResult = {
  body: unknown;
  promptTokens: number;
  completionTokens: number;
};

/**
 * One turn of the in-page agent on Claude. Tool choice stays `auto`: current
 * Claude models reject a forced one, so page-agent's `required` is dropped.
 */
export async function relayToAnthropic(
  call: LlmCall,
  model: string,
  request: OpenAiChatRequest,
): Promise<AnthropicRelayResult> {
  const { messages, system } = toAnthropicPrompt(request);
  const tools = toAnthropicTools(request.tools);
  const result = await generateText({
    ...call,
    maxRetries: 0,
    messages,
    ...(system && { system }),
    ...(tools && { toolChoice: "auto" as const, tools }),
  });

  const toolCalls = result.toolCalls.map((toolCall) => ({
    function: {
      arguments: JSON.stringify(toolCall.input ?? {}),
      name: toolCall.toolName,
    },
    id: toolCall.toolCallId,
    type: "function" as const,
  }));
  const promptTokens = result.usage.inputTokens ?? 0;
  const completionTokens = result.usage.outputTokens ?? 0;

  return {
    body: {
      choices: [
        {
          finish_reason: toolCalls.length > 0 ? "tool_calls" : "stop",
          index: 0,
          message: {
            content: result.text || null,
            role: "assistant",
            ...(toolCalls.length > 0 && { tool_calls: toolCalls }),
          },
        },
      ],
      created: Math.floor(Date.now() / 1000),
      id: `chatcmpl-${result.response.id ?? Date.now()}`,
      model,
      object: "chat.completion",
      usage: {
        completion_tokens: completionTokens,
        prompt_tokens: promptTokens,
        total_tokens: promptTokens + completionTokens,
      },
    },
    completionTokens,
    promptTokens,
  };
}
