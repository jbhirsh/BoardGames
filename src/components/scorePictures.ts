// The score pads' pictures: our drawings, and squares of the games' own art.
import cardStack from '../assets/score-icons/card-stack.svg';
import carolBear from '../assets/score-icons/carol-bear.webp';
import minus1 from '../assets/score-icons/minus1.svg';
import noStick from '../assets/score-icons/no-stick.svg';
import plus1 from '../assets/score-icons/plus1.svg';
import plus3 from '../assets/score-icons/plus3.svg';
import squeaker from '../assets/score-icons/squeaker.svg';
import type { PictureName } from '../data/pads';

interface Picture {
  src: string;
  /** A square of painted art, which takes a border as a cover crop does. */
  framed?: boolean;
}

export const PICTURES: Readonly<Record<PictureName, Picture>> = {
  plus1: { src: plus1 },
  plus3: { src: plus3 },
  minus1: { src: minus1 },
  'no-stick': { src: noStick },
  'card-stack': { src: cardStack },
  squeaker: { src: squeaker },
  'carol-bear': { src: carolBear, framed: true },
};
