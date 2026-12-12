/** Pure parser for the chat SSE stream (`data:` lines carrying JSON events). */
import { type ChatStreamEvent, chatStreamEventSchema } from '@iol-roundup/shared';

/** Splits the complete events off `buffer`; `rest` is the unfinished tail. */
export function parseSse(buffer: string): {
  events: ChatStreamEvent[];
  rest: string;
} {
  const blocks = buffer.replace(/\r\n/g, '\n').split('\n\n');
  const rest = blocks.pop() ?? '';
  const events = blocks.flatMap((block) => {
    const data = block
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n');
    if (!data) return [];
    try {
      const parsed = chatStreamEventSchema.safeParse(JSON.parse(data));
      return parsed.success ? [parsed.data] : [];
    } catch {
      return [];
    }
  });
  return { events, rest };
}
