// Loads a picker's scene: its script and styles from public/campaign, and its pictures from the database. The castle
// loads once its picker opens, and the dungeon with its capsule, which shows its faces. The castle's Heroes are drawn by
// a script of their own, which its capsule needs at once.
import { useEffect, useState } from 'react';
import { query } from '../client/graphql';
import { CampaignPicturesDocument } from '../gql/graphql';
import type { Mode } from '../utils/campaignPicker';
import type { Hero } from '../utils/campaignPicker';

/** What the dungeon is to show. */
export interface DungeonView {
  mode: Mode;
  floor: number;
  /** Floors won, in a campaign. */
  cleared: number;
  who: Record<'carl' | 'donut', boolean>;
}

/** The dungeon, as public/campaign/dcc.js makes it in one element. */
export interface Shaft {
  open: () => void;
  stop: () => void;
  draw: (view: DungeonView) => void;
  onpick: (pick: (floor: number) => void) => void;
}
export interface DccScene {
  make: (host: HTMLElement) => Shaft;
  /** Each crawler's faces, by name. */
  faces: Record<'carl' | 'donut', Record<string, string>>;
}

/** The castle's visitors and heroes, as public/campaign/hogwarts.js makes them. */
export interface HogwartsScene {
  duel: (svg: SVGSVGElement) => {
    open: () => void;
    at: (game: number, spot: [number, number], won: boolean) => void;
    calm: () => void;
    front: () => void;
    tick: (seconds: number) => void;
  };
  clock: (host: Element, frame: (seconds: number) => void) => { start: () => void; stop: () => void };
  enchant: (svg: SVGSVGElement) => void;
}

/** Each Hero's face, as the SVG public/campaign/heroes.js draws. */
export type HeroFaces = Record<Hero, string>;

interface Scenes {
  dcc: DccScene;
  hogwarts: HogwartsScene;
}

declare global {
  interface Window {
    gameRoomScenes?: { [K in keyof Scenes]?: (pictures: Record<string, string>) => Scenes[K] };
    gameRoomHeroes?: HeroFaces;
  }
}

const loading = new Map<string, Promise<boolean>>();

function loadScript(src: string): Promise<boolean> {
  const known = loading.get(src);
  if (known) return known;
  const started = new Promise<boolean>((done) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = () => done(true);
    script.onerror = () => {
      script.remove();
      loading.delete(src);
      done(false);
    };
    document.head.append(script);
  });
  loading.set(src, started);
  return started;
}

function loadStyles() {
  if (document.querySelector('link[data-scene]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/campaign/scene.css';
  link.dataset.scene = '';
  document.head.append(link);
}

/** Where each scene's pictures are in the database. */
const PICTURES: Record<keyof Scenes, string> = { dcc: 'delve', hogwarts: 'cast' };

/** Each scene's pictures, asked once: they are too many to fetch at every opening, or twice at once. */
const fetched = new Map<keyof Scenes, Promise<Record<string, string> | null>>();

async function askPictures(name: keyof Scenes) {
  const answer = await query(CampaignPicturesDocument, { scene: PICTURES[name] });
  // With no pictures the scene would be empty boxes: the picker goes without it, and asks again next time.
  if (!answer.ok || answer.data.campaignPictures.length === 0) {
    fetched.delete(name);
    return null;
  }
  return Object.fromEntries(answer.data.campaignPictures.map((p) => [`img/${p.name}.webp`, p.image]));
}

function picturesOf(name: keyof Scenes) {
  const asked = fetched.get(name) ?? askPictures(name);
  fetched.set(name, asked);
  return asked;
}

async function load<K extends keyof Scenes>(name: K): Promise<Scenes[K] | null> {
  loadStyles();
  const [ready, pictures] = await Promise.all([loadScript(`/campaign/${name}.js`), picturesOf(name)]);
  const make = window.gameRoomScenes?.[name];
  return ready && make && pictures ? make(pictures) : null;
}

/** The Heroes' faces, or null while they load or where they can't. */
export function useHeroFaces(): HeroFaces | null {
  const [faces, setFaces] = useState<HeroFaces | null>(() => window.gameRoomHeroes ?? null);
  useEffect(() => {
    let live = true;
    loadStyles();
    void loadScript('/campaign/heroes.js').then(() => {
      if (live) setFaces(window.gameRoomHeroes ?? null);
    });
    return () => {
      live = false;
    };
  }, []);
  return faces;
}

/** The scene, or null while it loads or where it can't. */
export function useScene<K extends keyof Scenes>(name: K): Scenes[K] | null {
  const [scene, setScene] = useState<{ made: Scenes[K] | null }>({ made: null });
  useEffect(() => {
    let live = true;
    void load(name).then((made) => {
      if (live) setScene({ made });
    });
    return () => {
      live = false;
    };
  }, [name]);
  return scene.made;
}
