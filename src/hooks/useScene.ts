// Loads a picker's scene: its script and styles from public/campaign, and its pictures from the database. All only
// once a picker opens.
import { useEffect, useState } from 'react';
import { query } from '../client/graphql';
import { CampaignPicturesDocument } from '../gql/graphql';

/** The dungeon shaft, as public/campaign/dcc.js makes it. */
export interface Shaft {
  open: (floor: number) => void;
  stop: () => void;
  draw: (view: { floor: number; camp: boolean; nx: number; status: string[] }) => void;
  onpick: (pick: (floor: number) => void) => void;
}
export interface DccScene {
  make: (host: HTMLElement) => Shaft;
  carl: string | undefined;
  donut: string | undefined;
}

/** The castle's visitors and heroes, as public/campaign/hogwarts.js makes them. */
export interface HogwartsScene {
  duel: (svg: SVGSVGElement) => {
    open: () => void;
    at: (game: number, spot: [number, number], won: boolean) => void;
    front: () => void;
    tick: (seconds: number) => void;
  };
  clock: (host: Element, frame: (seconds: number) => void) => { start: () => void; stop: () => void };
  enchant: (svg: SVGSVGElement) => void;
  harry: string | undefined;
}

interface Scenes {
  dcc: DccScene;
  hogwarts: HogwartsScene;
}

declare global {
  interface Window {
    gameRoomScenes?: { [K in keyof Scenes]?: (pictures: Record<string, string>) => Scenes[K] };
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

async function load<K extends keyof Scenes>(name: K): Promise<Scenes[K] | null> {
  loadStyles();
  const [ready, answer] = await Promise.all([
    loadScript(`/campaign/${name}.js`),
    query(CampaignPicturesDocument, { scene: name }),
  ]);
  const make = window.gameRoomScenes?.[name];
  // With no pictures the scene would be empty boxes: the picker goes without it.
  if (!ready || !make || !answer.ok || answer.data.campaignPictures.length === 0) return null;
  return make(Object.fromEntries(answer.data.campaignPictures.map((p) => [`img/${p.name}.webp`, p.image])));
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
