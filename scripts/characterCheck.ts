/**
 * Character Forge runtime 2.6.0 wardrobe. Run with:
 *   npx vite-node scripts/characterCheck.ts
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import CF from '../public/cf/2.6.0/cf-runtime.mjs';
import { outfitFromSaved, piecesForOutfit, recipeForOutfit } from '../src/characters/forge';
import { parseCharacterSettings } from '../src/ui/characterSettings';

function fail(message: string): never {
  throw new Error(message);
}

const manifest = JSON.parse(readFileSync('public/cf/kits/blitzball/blitzball.cfkit.json', 'utf8')) as {
  format: string;
  namespace: string;
  garments: Record<string, { hides?: string[]; dye?: { region: string; kind: string }[] }>;
  clips: Record<string, { file: string }>;
};
if (manifest.format !== 'cf-kit/1') fail(`kit format ${manifest.format}`);
if (manifest.namespace !== 'blitzball') fail('kit namespace');
for (const id of ['trunks', 'onepiece', 'boardshorts', 'boardshorts_asym']) {
  if (!manifest.garments[id]) fail(`missing garment ${id}`);
}
if (!manifest.clips.Swim || !manifest.clips.Tread || !manifest.clips.Float) fail('kit clips');
if (!manifest.clips.ThrowOverhand || !manifest.clips.KickDrop) fail('kit action clips');
if ((manifest as { version?: string }).version !== '1.3.1') fail('kit version');
const eventsOf = (name: string) =>
  (manifest.clips[name] as { events?: { name: string; time: number }[] }).events ?? [];
const throwRelease = eventsOf('ThrowOverhand').find((event) => event.name === 'release');
const kickDrop = eventsOf('KickDrop').find((event) => event.name === 'drop');
const kickContact = eventsOf('KickDrop').find((event) => event.name === 'contact');
if (!throwRelease || Math.abs(throwRelease.time - 0.56667) > 0.001) fail('ThrowOverhand release event');
if (!kickDrop || Math.abs(kickDrop.time - 0.3) > 0.001) fail('KickDrop drop event');
if (!kickContact || Math.abs(kickContact.time - 0.66667) > 0.001) fail('KickDrop contact event');

const clipJson = (file: string) =>
  JSON.parse(readFileSync(`public/cf/kits/blitzball/${file}`, 'utf8')) as {
    name: string;
    duration: number;
    tracks: { name: string; values: number[] }[];
  };
const swimClip = clipJson(manifest.clips.Swim.file);
const treadClip = clipJson(manifest.clips.Tread.file);
const floatClip = clipJson(manifest.clips.Float.file);
if (floatClip.name !== 'Float' || Math.abs(floatClip.duration - 2.4) > 0.05) fail('Float clip header');
const boneSet = (clip: typeof floatClip) => new Set(clip.tracks.map((track) => track.name.split('.')[0]));
if ([...boneSet(floatClip)].includes('Root')) fail('Float keys Root');
for (const bone of new Set([...boneSet(swimClip), ...boneSet(treadClip)])) {
  if (!boneSet(floatClip).has(bone)) fail(`Float is missing ${bone}`);
}
const quatOf = (clip: typeof floatClip, bone: string) =>
  clip.tracks.find((track) => track.name === `${bone}.quaternion`)?.values.slice(0, 4);
const treadTrans = quatOf(treadClip, 'Trans');
const floatTrans = quatOf(floatClip, 'Trans');
if (!treadTrans || !floatTrans) fail('Trans quaternion missing');
const transDot = Math.abs(
  treadTrans[0]! * floatTrans[0]! +
    treadTrans[1]! * floatTrans[1]! +
    treadTrans[2]! * floatTrans[2]! +
    treadTrans[3]! * floatTrans[3]!,
);
const transDeg = (2 * Math.acos(Math.min(1, transDot)) * 180) / Math.PI;
if (transDeg > 6) fail(`Float start is ${transDeg.toFixed(1)}° off Tread`);
if (!manifest.garments.boardshorts_asym?.hides?.includes('trunks:leg_L')) fail('asym hide');
if (manifest.garments.trunks?.dye?.[0]?.kind !== 'tint') fail('tint dye');

const runtime = CF as {
  init(o: { THREE: typeof THREE; baseUrl: string }): Promise<unknown>;
  loadKit(src: object, o?: { baseUrl?: string }): Promise<{ namespace: string; garments: string[]; clips: string[] }>;
  blankRecipe(race?: string): object;
  normalize(r: object): { outfit: Record<string, { id: string }>; dye: Record<string, Record<string, string>> };
  equip(r: object, slot: string, id: string): { recipe: { outfit: Record<string, { id: string }>; dye: Record<string, Record<string, string>> } };
  dye(r: object, id: string, region: string, value: string): { recipe: { outfit: Record<string, { id: string }>; dye: Record<string, Record<string, string>> } };
};

await runtime.init({ THREE, baseUrl: new URL('../public/cf/2.6.0/', import.meta.url).href });
const loaded = await runtime.loadKit(manifest, {
  baseUrl: new URL('../public/cf/kits/blitzball/', import.meta.url).href,
});
if (!loaded.garments.includes('blitzball/boardshorts')) fail(`garments ${loaded.garments.join(',')}`);
if (
  !loaded.clips.includes('Swim') ||
  !loaded.clips.includes('Tread') ||
  !loaded.clips.includes('Float') ||
  !loaded.clips.includes('ThrowOverhand') ||
  !loaded.clips.includes('KickDrop')
) {
  fail(`clips ${loaded.clips.join(',')}`);
}

const cf = runtime as unknown as Parameters<typeof recipeForOutfit>[0];
const board = recipeForOutfit(cf, 'boardshorts', '#1c6fe0');
if (board.outfit.legs?.id !== 'blitzball/boardshorts') fail('board shorts were not equipped');
if (board.dye['blitzball/boardshorts']?.team?.toLowerCase() !== '#1c6fe0') fail('team dye missing');
const asym = recipeForOutfit(cf, 'boardshorts_asym', '#f2642a');
if (asym.outfit.smallclothes?.id !== 'blitzball/trunks' || asym.outfit.legs?.id !== 'blitzball/boardshorts_asym') {
  fail('asymmetric shorts were not worn over trunks');
}
if (piecesForOutfit('onepiece')[0]?.[1] !== 'blitzball/onepiece') fail('one-piece id');

if (outfitFromSaved('blitzball/trunks') !== 'trunks') fail('prefixed save did not map');
if (outfitFromSaved('onepiece') !== 'onepiece') fail('old save did not map');
const saved = parseCharacterSettings('{"human":"blitzball/boardshorts","team":["trunks","boardshorts_asym"]}');
if (!saved || saved.human !== 'boardshorts' || saved.team[1] !== 'boardshorts_asym') fail('settings parse');
if (parseCharacterSettings('{"human":"cape","team":["trunks","trunks"]}') !== null) fail('unknown outfit parsed');

console.log('character checks passed');
