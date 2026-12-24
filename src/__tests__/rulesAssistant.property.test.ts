// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { buildMessages, type ChatHistoryEntry } from '../../api/_lib/rulesAssistant';

// History comes from the browser (only shape and size are checked): any
// text, even blank.

const entry: fc.Arbitrary<ChatHistoryEntry> = fc.record({
  role: fc.constantFrom('user' as const, 'model' as const),
  content: fc.oneof(fc.string(), fc.constantFrom('', ' ', '\n\t ')),
});

/** Every text a message carries, whether as a string or as text blocks. */
const texts = (content: unknown): string[] =>
  typeof content === 'string' ? [content] : (content as { text: string }[]).map((block) => block.text);

describe('buildMessages, for any history', () => {
  it('never throws, starts with the rules and ends with the question, as the user', async () => {
    await fc.assert(
      fc.property(fc.string(), fc.array(entry, { maxLength: 12 }), fc.string({ minLength: 1 }), (rules, history, q) => {
        const messages = buildMessages(rules, history, q);
        expect(messages[0].role).toBe('user');
        expect(texts(messages[0].content)[0]).toContain(rules);
        expect(messages.at(-1)).toEqual({ role: 'user', content: q });
      }),
    );
  });

  it('sends no empty or blank text block from the history, which the API refuses', async () => {
    await fc.assert(
      fc.property(fc.array(entry, { maxLength: 12 }), (history) => {
        const sent = buildMessages('R', history, 'q').slice(1, -1);
        for (const message of sent) {
          for (const text of texts(message.content)) expect(text.trim()).not.toBe('');
        }
        expect(sent).toHaveLength(history.filter((e) => e.content.trim() !== '').length);
      }),
    );
  });

  it("keeps the history's order and maps the page's model turns to the assistant's", async () => {
    await fc.assert(
      fc.property(fc.array(entry, { maxLength: 12 }), (history) => {
        const kept = history.filter((e) => e.content.trim() !== '');
        expect(buildMessages('R', history, 'q').slice(1, -1)).toEqual(
          kept.map((e) => ({ role: e.role === 'model' ? 'assistant' : 'user', content: e.content })),
        );
      }),
    );
  });
});
