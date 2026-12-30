// The rules chat's bubbles and the words read out from an answer.
import { replaceLinks } from '../../shared/markup';

/** An answer's words without its Markdown marks, for reading out. */
export function plainWords(markdown: string): string {
  return replaceLinks(markdown, (label) => label, { images: true }).replace(/[*`#]+/g, '');
}

// Bubbles: the visitor's blue at right, the assistant's grey at left, near bottom corner squared.
// The Markdown answer is spaced here; citations are link blue.
const bubbleBaseClass =
  'rules-chat-bubble max-w-[80%] rounded-[14px] px-3.5 py-2.5 text-[14px] leading-normal wrap-break-word [&_:is(ol,ul)]:mt-1 [&_:is(ol,ul)]:mb-2 [&_:is(ol,ul)]:pl-5 [&_a]:text-blue [&_a]:underline [&_a]:underline-offset-2 [&_code]:rounded-[3px] [&_code]:bg-code-bg [&_code]:px-1 [&_code]:py-px [&_code]:font-[monospace] [&_code]:text-[14px] [&_li]:mb-0.5 [&_ol]:list-decimal [&_p]:mb-2 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_ul]:list-disc';

export function bubbleClass(role: 'user' | 'assistant'): string {
  return `${bubbleBaseClass} ${role === 'user' ? 'rounded-br-sm bg-blue-fill whitespace-pre-wrap text-on-fill' : 'rounded-bl-sm bg-bg2 text-text'}`;
}
