# 0009: The assistant uses Google Gemini instead of OpenAI

Status: accepted, 2026-12-06. Replaces the choice of provider in decision 0004; how the key is kept and used stands.

## Context

Decision 0004 put the assistant on OpenAI, which charges for every request; the API has no free tier and a ChatGPT subscription does not cover it. The owner wants the assistant free to use. The options compared on 2026-12-06:

- **Google Gemini (Flash):** a free tier with daily limits large enough for one person (roughly 1,500 requests a day reported), good tool use, and an OpenAI-compatible chat endpoint. On the free tier Google may use what is sent to improve its products.
- **OpenAI GPT-5 mini or nano, DeepSeek, Claude Haiku:** a few dollars a month or less; not free.
- **Ollama on the Mac:** free and private, but only small models fit in 16 GB, and their tool use is too weak for planning.
- **Groq, OpenRouter free models, Mistral's free plan:** limits too small for requests that carry 40-odd tool descriptions, or terms no better than Gemini's.

## Decision

The assistant uses Google Gemini (`gemini-3.8-flash`, set as `ASSISTANT_MODEL` in `packages/core/src/openai.ts`) through its OpenAI-compatible endpoint, `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`.

- The request format stays OpenAI's chat completions (`openai.ts`), so the engine and the tools do not change.
- Gemini attaches a thought signature to each tool call (`extra_content`) and refuses the tool's result unless it comes back with the call. `ToolCall.extra` keeps it as is and sends it back.
- Native code (`src-tauri/src/assistant.rs`) sends to that one address only. The key is kept in the keychain under a new name, `gemini-api-key`; an OpenAI key saved before is no longer read.
- Settings says that the key is free from aistudio.google.com, that the free tier has daily limits, and that Google may use what is sent on it.

## Consequences

- The assistant costs nothing within the free limits. Past them Gemini answers 429, which the app explains; nothing is billed unless the owner turns on billing in Google's console.
- Tasks, schedule and the text of documents the assistant reads go to Google, and on the free tier may be used by Google. Switching to a paid Gemini key, or back to another provider, is a change of address, key name and model in the two files above.
