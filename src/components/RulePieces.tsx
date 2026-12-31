import { useMemo, type ReactNode } from 'react';
import { RulePiecesContext } from '../context/rulePiecesValue';
import { RULE_PIECES } from '../data/rulePieces';
import { RULE_WORDS } from '../data/ruleWords';
import { useRulePictures } from '../hooks/useRulePictures';
import { phrasesOf } from '../utils/markPieces';

/** Rules whose pieces open their pictures (#836). A game with none, or whose pictures don't load, reads as only words. */
export default function RulePieces({
  slug,
  part,
  wanted = true,
  children,
}: {
  slug: string;
  part: string | undefined;
  /** False until anything that shows them is opened, so no picture is asked for before. */
  wanted?: boolean;
  children: ReactNode;
}) {
  const words = RULE_WORDS[`${slug}/${part}`] ?? RULE_WORDS[slug];
  const names = useMemo(() => (wanted ? [...new Set(words?.flatMap((entry) => entry.pieces))] : []), [words, wanted]);
  const loaded = useRulePictures(names);
  const value = useMemo(() => {
    if (!words) return null;
    const pictures = new Map(
      names.flatMap((name) => {
        const picture = loaded.get(name);
        return picture ? [[name, { ...picture, size: RULE_PIECES[name] }] as const] : [];
      }),
    );
    // A piece with no picture still keeps its words from being read as another's.
    const list = words.map((e) => (e.pieces.every((p) => pictures.has(p)) ? e : { ...e, pieces: [] }));
    return { list, phrases: phrasesOf(list), named: phrasesOf(words), pictures };
  }, [words, names, loaded]);
  return <RulePiecesContext value={value}>{children}</RulePiecesContext>;
}
