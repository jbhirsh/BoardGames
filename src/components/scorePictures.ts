// The score pads' pictures: our drawings, and squares of the games' own art.
import cardStack from '../assets/score-icons/card-stack.svg';
import carolBear from '../assets/score-icons/carol-bear.webp';
import minus1 from '../assets/score-icons/minus1.svg';
import noStick from '../assets/score-icons/no-stick.svg';
import plus1 from '../assets/score-icons/plus1.svg';
import plus3 from '../assets/score-icons/plus3.svg';
import squeaker from '../assets/score-icons/squeaker.svg';
import ticketMade from '../assets/score-icons/ticket-made.svg';
import longestPath from '../assets/score-icons/longest.svg';
import station from '../assets/score-icons/station.svg';
import estate from '../assets/score-icons/estate.webp';
import estateDark from '../assets/score-icons/estate-dark.webp';
import duchy from '../assets/score-icons/duchy.webp';
import duchyDark from '../assets/score-icons/duchy-dark.webp';
import province from '../assets/score-icons/province.webp';
import provinceDark from '../assets/score-icons/province-dark.webp';
import curse from '../assets/score-icons/curse.webp';
import curseDark from '../assets/score-icons/curse-dark.webp';
import gardens from '../assets/score-icons/gardens.webp';
import duke from '../assets/score-icons/duke.webp';
import harem from '../assets/score-icons/harem.webp';
import mill from '../assets/score-icons/mill.webp';
import nobles from '../assets/score-icons/nobles.webp';
import military from '../assets/score-icons/military.svg';
import treasury from '../assets/score-icons/treasury.svg';
import wonder from '../assets/score-icons/wonder.svg';
import civilian from '../assets/score-icons/civilian.svg';
import commerce from '../assets/score-icons/commerce.svg';
import guild from '../assets/score-icons/guild.svg';
import tablet from '../assets/score-icons/tablet.svg';
import compass from '../assets/score-icons/compass.svg';
import gear from '../assets/score-icons/gear.svg';
import scienceSet from '../assets/score-icons/science-set.svg';
import progress from '../assets/score-icons/progress.svg';
import azulTrack from '../assets/score-icons/azul-track.svg';
import azulRows from '../assets/score-icons/azul-rows.svg';
import azulColumns from '../assets/score-icons/azul-columns.svg';
import azulColors from '../assets/score-icons/azul-colors.svg';
import ahDoom from '../assets/score-icons/ah-doom.svg';
import ahTerror from '../assets/score-icons/ah-terror.svg';
import ahGate from '../assets/score-icons/ah-gate.svg';
import ahMonster from '../assets/score-icons/ah-monster.svg';
import ahSurvivor from '../assets/score-icons/ah-survivor.svg';
import ahReplaced from '../assets/score-icons/ah-replaced.svg';
import ahLoan from '../assets/score-icons/ah-loan.svg';
import ahSign from '../assets/score-icons/ah-sign.svg';
import caBear from '../assets/score-icons/ca-bear.svg';
import caElk from '../assets/score-icons/ca-elk.svg';
import caSalmon from '../assets/score-icons/ca-salmon.svg';
import caHawk from '../assets/score-icons/ca-hawk.svg';
import caFox from '../assets/score-icons/ca-fox.svg';
import caMountain from '../assets/score-icons/ca-mountain.svg';
import caForest from '../assets/score-icons/ca-forest.svg';
import caPrairie from '../assets/score-icons/ca-prairie.svg';
import caWetland from '../assets/score-icons/ca-wetland.svg';
import caRiver from '../assets/score-icons/ca-river.svg';
import caBonus from '../assets/score-icons/ca-bonus.svg';
import caToken from '../assets/score-icons/ca-token.svg';
import haTree from '../assets/score-icons/ha-tree.svg';
import haMountain from '../assets/score-icons/ha-mountain.svg';
import haField from '../assets/score-icons/ha-field.svg';
import haBuilding from '../assets/score-icons/ha-building.svg';
import haWater from '../assets/score-icons/ha-water.svg';
import haAnimal from '../assets/score-icons/ha-animal.svg';
import haSpirit from '../assets/score-icons/ha-spirit.svg';
import type { PictureName } from '../data/pads';

interface Picture {
  src: string;
  /** Shown instead on a dark page. */
  dark?: string;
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
  'ticket-made': { src: ticketMade },
  'longest-path': { src: longestPath },
  station: { src: station },
  estate: { src: estate, dark: estateDark },
  duchy: { src: duchy, dark: duchyDark },
  province: { src: province, dark: provinceDark },
  curse: { src: curse, dark: curseDark },
  gardens: { src: gardens, framed: true },
  duke: { src: duke, framed: true },
  harem: { src: harem, framed: true },
  mill: { src: mill, framed: true },
  nobles: { src: nobles, framed: true },
  military: { src: military },
  treasury: { src: treasury },
  wonder: { src: wonder },
  civilian: { src: civilian },
  commerce: { src: commerce },
  guild: { src: guild },
  tablet: { src: tablet },
  compass: { src: compass },
  gear: { src: gear },
  'science-set': { src: scienceSet },
  progress: { src: progress },
  'azul-track': { src: azulTrack },
  'azul-rows': { src: azulRows },
  'azul-columns': { src: azulColumns },
  'azul-colors': { src: azulColors },
  'ah-doom': { src: ahDoom },
  'ah-terror': { src: ahTerror },
  'ah-gate': { src: ahGate },
  'ah-monster': { src: ahMonster },
  'ah-survivor': { src: ahSurvivor },
  'ah-replaced': { src: ahReplaced },
  'ah-loan': { src: ahLoan },
  'ah-sign': { src: ahSign },
  'ca-bear': { src: caBear },
  'ca-elk': { src: caElk },
  'ca-salmon': { src: caSalmon },
  'ca-hawk': { src: caHawk },
  'ca-fox': { src: caFox },
  'ca-mountain': { src: caMountain },
  'ca-forest': { src: caForest },
  'ca-prairie': { src: caPrairie },
  'ca-wetland': { src: caWetland },
  'ca-river': { src: caRiver },
  'ca-bonus': { src: caBonus },
  'ca-token': { src: caToken },
  'ha-tree': { src: haTree },
  'ha-mountain': { src: haMountain },
  'ha-field': { src: haField },
  'ha-building': { src: haBuilding },
  'ha-water': { src: haWater },
  'ha-animal': { src: haAnimal },
  'ha-spirit': { src: haSpirit },
};
