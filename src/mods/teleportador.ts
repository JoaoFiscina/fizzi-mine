// Mod "Fizzi Teleportador": dois blocos ligados em par; clique, escolha "Teleportar" e vá para o outro.
// Equilíbrio: cada viagem gasta Ender Fuel (pérola do Ender = 250; 1 por bloco de distância), o craft pede pérola,
// olho do Ender e obsidiana, e só funciona na mesma dimensão.
// O código do jogo fica em mods/teleportador/scripts/main.js.

import { strToU8 } from 'fflate';
import mainJs from '../../mods/teleportador/scripts/main.js?raw';
import { VERSOES, json, packVersion, setConst, stamp, type ModDef, type ModValues, type PackOut } from './packs';
import { pixelArt } from './png';

const BP_UUID = 'd112b3ae-b8d9-413d-9120-fed1c22c48df';
const BP_DATA_UUID = '2419ee2a-734a-4121-9ffb-60238f820098';
const BP_SCRIPT_UUID = 'a34e047a-cb80-4938-95a6-53c8c2271650';
const RP_UUID = 'bb883c69-a264-4cdc-a260-cf49f5e602db';
const RP_MODULE_UUID = 'be924cac-cd11-46f9-b25e-21de0c9f8fb2';

export const TELEPORTADOR = 'fizzi:teleportador';

type Cor = [number, number, number, number?];
const CORES: Record<string, Cor> = {
  o: [16, 10, 26],
  d: [36, 22, 56],
  m: [64, 36, 100],
  l: [110, 60, 170],
  p: [170, 90, 230],
  w: [235, 200, 255],
  i: [150, 150, 160],
  I: [200, 200, 210],
  e: [20, 110, 90],
  g: [60, 200, 150],
};

/** Lado: obsidiana com moldura de ferro e uma faixa roxa. */
export function texturaLado(): Uint8Array {
  return pixelArt(
    [
      'iIiiiiiiiiiiiiIi',
      'Ioddddmddddmddoi',
      'idmmmmmmmmmmmmdi',
      'idmlmmmmmmmmlmdi',
      'idmmmmmmmmmmmmdi',
      'iddddddddddddddi',
      'ilppplpppplpppli',
      'ipwppppwpppppwpi',
      'ipppwppppwpppppi',
      'ilppplpppplpppli',
      'iddddddddddddddi',
      'idmmmmmmmmmmmmdi',
      'idmlmmmmmmmmlmdi',
      'idmmmmmmmmmmmmdi',
      'Ioddddmddddmddoi',
      'iIiiiiiiiiiiiiIi',
    ],
    CORES,
  );
}

/** Topo: portal roxo com um olho do Ender no meio. */
export function texturaTopo(): Uint8Array {
  const meio = ['pppppppppp', 'pwppppppwp', 'pppllllppp', 'ppleeeelpp', 'ppleggelpp', 'ppleggelpp', 'ppleeeelpp', 'pppllllppp', 'pwppppppwp', 'pppppppppp'];
  const borda = ['iIiiiiiiiiiiiiIi', 'Iooooooooooooooi', 'iolllllllllllloi'];
  return pixelArt([...borda, ...meio.map((m) => `iol${m}loi`), ...[...borda].reverse()], CORES);
}

// ---------- pacotes ----------

const OPCOES = ['ENDER_FUEL_POR_PEROLA'];

export function buildTeleportador(values: ModValues): PackOut[] {
  const now = new Date();
  const version = packVersion(VERSOES.teleportador, now);
  const st = stamp(VERSOES.teleportador);

  let main = mainJs;
  for (const k of OPCOES) main = setConst(main, k, values[k]);

  const bp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Teleportador ${st.label}`, description: `Teleportadores ligados em par, movidos a pérola do Ender. Feito no FIZZI MINE. Versão ${st.num}.`, uuid: BP_UUID, version, min_engine_version: [1, 21, 90] },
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
    'blocks/teleportador.json': json({
      format_version: '1.21.80',
      'minecraft:block': {
        description: { identifier: TELEPORTADOR, menu_category: { category: 'items' } },
        components: {
          'minecraft:destructible_by_mining': { seconds_to_destroy: 4 },
          'minecraft:destructible_by_explosion': { explosion_resistance: 1200 },
          'minecraft:light_emission': 6,
          'minecraft:map_color': '#4a2a7a',
          'minecraft:geometry': 'minecraft:geometry.full_block',
          'minecraft:material_instances': {
            '*': { texture: 'fizzi_teleportador_lado', render_method: 'opaque' },
            up: { texture: 'fizzi_teleportador_topo', render_method: 'opaque' },
            down: { texture: 'fizzi_teleportador_lado', render_method: 'opaque' },
          },
        },
      },
    }),
    // pérola em cima, olho do Ender no meio com ferro dos lados, obsidiana em volta
    'recipes/teleportador.json': json({
      format_version: '1.20.10',
      'minecraft:recipe_shaped': {
        description: { identifier: TELEPORTADOR },
        tags: ['crafting_table'],
        pattern: ['OPO', 'IEI', 'OOO'],
        key: {
          O: { item: 'minecraft:obsidian' },
          P: { item: 'minecraft:ender_pearl' },
          I: { item: 'minecraft:iron_ingot' },
          E: { item: 'minecraft:ender_eye' },
        },
        unlock: [{ item: 'minecraft:ender_pearl' }],
        result: { item: TELEPORTADOR },
      },
    }),
  };

  const lang = `tile.${TELEPORTADOR}.name=Teleportador\n`;
  const rp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Teleportador (recursos) ${st.label}`, description: `Texturas do Teleportador. Versão ${st.num}.`, uuid: RP_UUID, version, min_engine_version: [1, 21, 90] },
      modules: [{ type: 'resources', uuid: RP_MODULE_UUID, version }],
    }),
    'blocks.json': json({ format_version: '1.21.40', [TELEPORTADOR]: { sound: 'stone' } }),
    'textures/terrain_texture.json': json({
      resource_pack_name: 'fizzi_teleportador',
      texture_name: 'atlas.terrain',
      texture_data: {
        fizzi_teleportador_lado: { textures: 'textures/blocks/fizzi_teleportador_lado' },
        fizzi_teleportador_topo: { textures: 'textures/blocks/fizzi_teleportador_topo' },
      },
    }),
    'textures/blocks/fizzi_teleportador_lado.png': texturaLado(),
    'textures/blocks/fizzi_teleportador_topo.png': texturaTopo(),
    'texts/languages.json': json(['pt_BR', 'en_US']),
    'texts/pt_BR.lang': strToU8(lang),
    'texts/en_US.lang': strToU8(lang),
  };

  return [
    { name: `FizziTeleportador_${st.file}.mcpack`, files: bp },
    { name: `FizziTeleportador_Recursos_${st.file}.mcpack`, files: rp },
  ];
}

export const teleportador: ModDef = {
  id: 'teleportador',
  icon: '🌀',
  name: 'Fizzi Teleportador',
  description: 'Dois teleportadores ligados em par: clique, escolha "Teleportar" e vá para o outro, gastando Ender Fuel.',
  features: [
    'Craft: pérola do Ender em cima, olho do Ender no meio com barras de ferro dos lados, obsidiana em volta. Precisa de 2 para o par.',
    'Ligar: clique num → "Ligar com outro" → vá até o outro sem pressa (pode ser longe) → clique nele → "Ligar com ...". Mesma dimensão.',
    'Viajar: clique → "Teleportar". São 3 segundos de animação (fique parado) e você aparece em cima do outro.',
    'Combustível: clique com uma pérola do Ender e ela vira 250 de Ender Fuel (ou "Colocar todas as pérolas"). O fuel é do par: serve para ir e voltar. Cada viagem gasta 1 de fuel por bloco de distância. O tanque não tem limite.',
    'Dá para dar nome (Casa, Mina…). Quebrar devolve as pérolas inteiras do tanque.',
  ],
  addon: true,
  ready: true,
  options: [{ key: 'ENDER_FUEL_POR_PEROLA', label: 'Ender Fuel por pérola (1 fuel = 1 bloco)', type: 'number', default: 250, min: 50, max: 1000 }],
  build: (values: ModValues) => buildTeleportador(values),
};
