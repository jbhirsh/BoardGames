// The owner's write-up drafts (#391): read, draft, publish, discard.
// Failures resolve to the API's message and code, never throw.

import {
  DiscardWriteUpDocument,
  DraftWriteUpDocument,
  PublishWriteUpDocument,
  WriteUpDraftDocument,
} from '../gql/graphql';
import type { DraftFragment } from '../gql/graphql';
import { request, type Result } from './graphql';

/** A drafted section, with numbers and names absent from sources, and what is over a writing limit, to check. */
export interface DraftSection {
  heading: string;
  body: string;
  unsourced: string[];
  tooLong: string[];
}

/** What a call comes to: its data, or the API's message and code for why not. */
export type WriteUpResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };

export const failed = (result: Extract<Result<unknown>, { ok: false }>): WriteUpResult<never> => ({
  ok: false,
  error: result.error,
  code: result.code,
});

const sectionsOf = (draft: DraftFragment): DraftSection[] =>
  draft.sections.map(({ heading, body, unsourced, tooLong }) => ({ heading, body, unsourced, tooLong }));

/** The game's saved draft, or null when it has none. */
export async function loadDraft(id: string, signal?: AbortSignal): Promise<WriteUpResult<DraftSection[] | null>> {
  const result = await request(WriteUpDraftDocument, { id }, signal);
  if (!result.ok) return failed(result);
  const draft = result.data.writeUpDraft;
  return { ok: true, data: draft ? sectionsOf(draft) : null };
}

/** A new draft: its sections, and the one-line description Claude wrote with it (or why there is none). */
export interface NewDraft {
  sections: DraftSection[];
  short: string | null;
  shortNote: string | null;
}

/** Has Claude draft the game's write-up and one-line description, replacing any earlier draft; answers the new one. */
export async function draftWriteUp(id: string): Promise<WriteUpResult<NewDraft>> {
  const result = await request(DraftWriteUpDocument, { id });
  if (!result.ok) return failed(result);
  const { sections, short, shortNote } = result.data.draftWriteUp;
  return {
    ok: true,
    data: {
      sections: sectionsOf({ sections }),
      short: short ?? null,
      shortNote: shortNote ?? null,
    },
  };
}

/** Publishes `sections` as the game's write-up, which deletes its draft. */
export async function publishWriteUp(
  id: string,
  sections: readonly { heading: string; body: string }[],
): Promise<WriteUpResult<undefined>> {
  const result = await request(PublishWriteUpDocument, {
    id,
    sections: sections.map(({ heading, body }) => ({ heading, body })),
  });
  return result.ok ? { ok: true, data: undefined } : failed(result);
}

/** Deletes the game's draft. */
export async function discardWriteUp(id: string): Promise<WriteUpResult<undefined>> {
  const result = await request(DiscardWriteUpDocument, { id });
  return result.ok ? { ok: true, data: undefined } : failed(result);
}
