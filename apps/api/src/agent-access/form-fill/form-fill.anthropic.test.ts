import { describe, expect, it } from "vitest";
import { toAnthropicPrompt, toAnthropicTools } from "./form-fill.anthropic";

describe("form fill OpenAI → Claude translation", () => {
  it("splits the system prompt and keeps tool calls paired with their results", () => {
    const { messages, system } = toAnthropicPrompt({
      messages: [
        { content: "Tu remplis un formulaire.", role: "system" },
        { content: [{ text: "Page: Nom ?", type: "text" }], role: "user" },
        {
          content: null,
          role: "assistant",
          tool_calls: [
            {
              function: {
                arguments: '{"index":3,"text":"Ana"}',
                name: "input_text",
              },
              id: "call_1",
              type: "function",
            },
          ],
        },
        { content: "done", role: "tool", tool_call_id: "call_1" },
      ],
    });

    expect(system).toBe("Tu remplis un formulaire.");
    expect(messages).toEqual([
      { content: "Page: Nom ?", role: "user" },
      {
        content: [
          {
            input: { index: 3, text: "Ana" },
            toolCallId: "call_1",
            toolName: "input_text",
            type: "tool-call",
          },
        ],
        role: "assistant",
      },
      {
        content: [
          {
            output: { type: "text", value: "done" },
            toolCallId: "call_1",
            toolName: "input_text",
            type: "tool-result",
          },
        ],
        role: "tool",
      },
    ]);
  });

  it("drops half emojis and keeps malformed arguments from failing the turn", () => {
    const { messages } = toAnthropicPrompt({
      messages: [
        { content: "Paris 🔥".slice(0, 7), role: "user" },
        {
          role: "assistant",
          tool_calls: [
            { function: { arguments: "{oops", name: "done" }, id: "c" },
          ],
        },
      ],
    });
    expect(messages[0]).toEqual({ content: "Paris ", role: "user" });
    expect(messages[1]).toMatchObject({
      content: [{ input: {}, toolName: "done" }],
    });
  });

  it("declares the extension's tools without running them", () => {
    const tools = toAnthropicTools([
      {
        function: {
          description: "Click an element",
          name: "click",
          parameters: {
            properties: { index: { type: "number" } },
            type: "object",
          },
        },
        type: "function",
      },
      { type: "function" },
    ]);
    expect(Object.keys(tools ?? {})).toEqual(["click"]);
    expect(tools?.click?.execute).toBeUndefined();
    expect(toAnthropicTools(undefined)).toBeUndefined();
  });
});
