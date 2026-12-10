// The owner's write-up drafts (#391), through client/graphql.ts: the saved
// draft read back, a new one drafted, the owner's edit published as the
// game's write-up, and the draft discarded. Each is a JSON POST the API
// keeps to the owner. Every failure resolves to the API's own message (it
// words each refusal for the owner: no rulebook or description, the Claude
// spend cap reached, the model refusing or taking too long) and its code,
// never a throw into React.

import {
  DiscardWriteUpDocument,
  DraftWriteUpDocument,
  PublishWriteUpDocument,
  WriteUpDraftDocument,
} from '../gql/graphql';
import type { DraftFragment } from '../gql/graphql';
import { request, type Result } from './graphql';

/** A drafted section, with the numbers and names in it that none of its sources hold, for the owner to check. */
export interface DraftSection {
  heading: string;
  body: string;
  unsourced: string[];
}

/** What a call comes to: its data, or the API's message and code for why not. */
export type WriteUpResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };

export const failed = (result: Extract<Result<unknown>, { ok: false }>): WriteUpResult<never> => ({
  ok: false,
  error: result.error,
  code: result.code,
});

const sectionsOf = (draft: DraftFragment): DraftSection[] =>
  draft.sections.map(({ heading, body, unsourced }) => ({ heading, body, unsourced }));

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
      sections: sections.map(({ heading, body, unsourced }) => ({ heading, body, unsourced })),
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
