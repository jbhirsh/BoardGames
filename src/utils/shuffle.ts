/** `items` in a random order. `random` returns [0, 1). */
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [present(out[j]), present(out[i])];
  }
  return out;
}
import { present } from '../../shared/must';
