import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { ModelOutputSchema, type InformationModel } from "./modelAgent";

// SERVER ONLY. Needs an API key, so never import this from Front End code: the
// browser bundle must not contain credentials. It lives here until server/ exists.

/**
 * CLAUDE.md asks for a small model for extraction; Haiku is Anthropic's smallest
 * and fastest. Override with the `model` option.
 */
export const DEFAULT_INFORMATION_MODEL = "claude-haiku-5-5";

export function createAnthropicInformationModel(
  options: { client?: Anthropic; model?: string } = {},
): InformationModel {
  // new Anthropic() reads ANTHROPIC_API_KEY (or an `ant auth login` profile).
  const client = options.client ?? new Anthropic({ maxRetries: 1 });
  const model = options.model ?? DEFAULT_INFORMATION_MODEL;

  return {
    async classify({ system, user, repairNote }, signal) {
      const response = await client.messages.parse(
        {
          model,
          max_tokens: 2048,
          system,
          messages: [
            {
              role: "user",
              content: repairNote ? `${user}\n\n${repairNote}` : user,
            },
          ],
          // Classification is a simple task; low effort keeps latency down.
          output_config: { format: zodOutputFormat(ModelOutputSchema), effort: "low" },
        },
        { signal },
      );
      // A refusal or truncated answer has no usable output; the agent's validator
      // turns null into an invalid-output result.
      if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
      return response.parsed_output;
    },
  };
}
