// Mod "Fizzi Chunk Loader": bloco que mantém os chunks em volta carregados (3×3) com você longe.
// Não gasta nada; o equilíbrio é o craft (diamantes + olho do Ender) e o limite de ligados por mundo.
// Pacote de comportamento (bloco, receita, script) + pacote de recursos (texturas).
// O código do jogo fica em mods/chunkloader/scripts/main.js.

import { strToU8 } from 'fflate';
import mainJs from '../../mods/chunkloader/scripts/main.js?raw';
import { VERSOES, json, packVersion, setConst, stamp, type ModDef, type ModValues, type PackOut } from './packs';
import { pixelArt } from './png';

const BP_UUID = 'cf2e817f-fcdd-4d76-8279-7605cdd00815';
const BP_DATA_UUID = '716732e3-780b-4885-a369-c1ec438260fe';
const BP_SCRIPT_UUID = '0446bdea-08f1-4606-b1aa-b1e57a4020dc';
const RP_UUID = '5e6a9f51-5c3e-43cf-8a2b-9b93fabeb0e4';
const RP_MODULE_UUID = '8c0e76ec-44a8-4fb4-8bb2-800ffd101262';

export const BLOCO = 'fizzi:chunk_loader';

type Cor = [number, number, number, number?];

const OBSIDIANA: Record<string, Cor> = {
  o: [14, 10, 24],
  d: [34, 22, 54],
  m: [58, 38, 92],
  l: [96, 64, 140],
  e: [20, 110, 90],
  g: [60, 200, 150],
  w: [190, 255, 220],
  k: [8, 8, 12],
};

/** Lado: obsidiana com um olho do Ender no meio. */
export function texturaLado(): Uint8Array {
  return pixelArt(
    [
      'oooooooooooooooo',
      'odddmddddddmdddo',
      'odmmmmmdmmmmmmdo',
      'odmlmmmmmmmmlmdo',
      'ommmmmmeemmmmmmo',
      'odmmmmeggemmmmdo',
      'odmmmegkkgemmmdo',
      'odmmeggkkggemmdo',
      'odmmeggkkggemmdo',
      'odmmmegkkgemmmdo',
      'odmmmmeggemmmmdo',
      'ommmmmmeemmmmmmo',
      'odmlmmmmmmmmlmdo',
      'odmmmmmmdmmmmmdo',
      'odddmddddddmdddo',
      'oooooooooooooooo',
    ],
    OBSIDIANA,
  );
}

/** Topo: anel de chunk (quadrado brilhante) em volta do núcleo. */
export function texturaTopo(): Uint8Array {
  return pixelArt(
    [
      'oooooooooooooooo',
      'oddddddddddddddo',
      'odggggggggggggdo',
      'odgmmmmmmmmmmgdo',
      'odgmddddddddmgdo',
      'odgmdmmmmmmdmgdo',
      'odgmdmeggemdmgdo',
      'odgmdmgwwgmdmgdo',
      'odgmdmgwwgmdmgdo',
      'odgmdmeggemdmgdo',
      'odgmdmmmmmmdmgdo',
      'odgmddddddddmgdo',
      'odgmmmmmmmmmmgdo',
      'odggggggggggggdo',
      'oddddddddddddddo',
      'oooooooooooooooo',
    ],
    OBSIDIANA,
  );
}

// ---------- pacotes ----------

const OPCOES = ['MAX_CARREGADORES'];

export function buildChunkLoader(values: ModValues): PackOut[] {
  const now = new Date();
  const version = packVersion(VERSOES.chunkloader, now);
  const st = stamp(VERSOES.chunkloader);

  let main = mainJs;
  for (const k of OPCOES) main = setConst(main, k, values[k]);

  const bp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Chunk Loader ${st.label}`, description: `Mantém os chunks em volta funcionando com você longe. Feito no FIZZI MINE. Versão ${st.num}.`, uuid: BP_UUID, version, min_engine_version: [1, 21, 90] },
      modules: [
        { type: 'data', uuid: BP_DATA_UUID, version },
        { type: 'script', language: 'javascript', uuid: BP_SCRIPT_UUID, version, entry: 'scripts/main.js' },
      ],
      dependencies: [
        { module_name: '@minecraft/server', version: '2.0.0' },
        { module_name: '@minecraft/server-ui', version: '2.0.0' },
        { uuid: RP_UUID, version },
      ],
    }),
    'scripts/main.js': strToU8(main),
    'blocks/chunk_loader.json': json({
      format_version: '1.21.80',
      'minecraft:block': {
        description: { identifier: BLOCO, menu_category: { category: 'items' } },
        components: {
          'minecraft:destructible_by_mining': { seconds_to_destroy: 4 },
          'minecraft:destructible_by_explosion': { explosion_resistance: 1200 },
          'minecraft:light_emission': 7,
          'minecraft:map_color': '#3a265c',
          // desde o 1.21.80, quem usa material_instances precisa dizer a geometria também
          'minecraft:geometry': 'minecraft:geometry.full_block',
          'minecraft:material_instances': {
            '*': { texture: 'fizzi_chunk_loader_lado', render_method: 'opaque' },
            up: { texture: 'fizzi_chunk_loader_topo', render_method: 'opaque' },
            down: { texture: 'fizzi_chunk_loader_topo', render_method: 'opaque' },
          },
        },
      },
    }),
    // olho do Ender no meio, diamantes nos lados, obsidiana nos cantos
    'recipes/chunk_loader.json': json({
      format_version: '1.20.10',
      'minecraft:recipe_shaped': {
        description: { identifier: BLOCO },
        tags: ['crafting_table'],
        pattern: ['ODO', 'DED', 'ODO'],
        key: {
          O: { item: 'minecraft:obsidian' },
          D: { item: 'minecraft:diamond' },
          E: { item: 'minecraft:ender_eye' },
        },
        unlock: [{ item: 'minecraft:ender_eye' }],
        result: { item: BLOCO },
      },
    }),
  };

  const lang = `tile.${BLOCO}.name=Chunk Loader\n`;
  const rp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Chunk Loader (recursos) ${st.label}`, description: `Texturas do Chunk Loader. Versão ${st.num}.`, uuid: RP_UUID, version, min_engine_version: [1, 21, 90] },
      modules: [{ type: 'resources', uuid: RP_MODULE_UUID, version }],
    }),
    'blocks.json': json({ format_version: '1.21.40', [BLOCO]: { sound: 'stone' } }),
    'textures/terrain_texture.json': json({
      resource_pack_name: 'fizzi_chunk_loader',
      texture_name: 'atlas.terrain',
      texture_data: {
        fizzi_chunk_loader_lado: { textures: 'textures/blocks/fizzi_chunk_loader_lado' },
        fizzi_chunk_loader_topo: { textures: 'textures/blocks/fizzi_chunk_loader_topo' },
      },
    }),
    'textures/blocks/fizzi_chunk_loader_lado.png': texturaLado(),
    'textures/blocks/fizzi_chunk_loader_topo.png': texturaTopo(),
    'texts/languages.json': json(['pt_BR', 'en_US']),
    'texts/pt_BR.lang': strToU8(lang),
    'texts/en_US.lang': strToU8(lang),
  };

  return [
    { name: `FizziChunkLoader_${st.file}.mcpack`, files: bp },
    { name: `FizziChunkLoader_Recursos_${st.file}.mcpack`, files: rp },
  ];
}

export const chunkloader: ModDef = {
  id: 'chunkloader',
  icon: '🔷',
  name: 'Fizzi Chunk Loader',
  description: 'Mantém os chunks em volta funcionando com você longe, para a Quarry e as fazendas não pararem.',
  features: [
    'Craft: olho do Ender no meio, 4 diamantes nos lados e 4 obsidianas nos cantos.',
    'Mantém 3×3 chunks (48×48 blocos, a altura toda) funcionando com você longe. Não gasta nada.',
    'Já liga ao ser colocado e mostra a área por 10 s; clique para ligar, desligar ou ver a área de novo.',
    'A Quarry não cava o chunk loader: coloque no meio da área dela (uma Quarry 32×32 fica toda coberta).',
    'Limite de chunk loaders ligados por mundo, para não pesar no Realm (o Bedrock aceita até 10). Só funciona com o Realm aberto, com alguém jogando.',
  ],
  addon: true,
  ready: true,
  options: [
    { key: 'MAX_CARREGADORES', label: 'Chunk loaders ligados ao mesmo tempo no mundo', type: 'number', default: 4, min: 1, max: 10 },
  ],
  build: (values: ModValues) => buildChunkLoader(values),
};
