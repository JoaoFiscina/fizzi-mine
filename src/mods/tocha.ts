// Mod "Fizzi Tocha": tocha que ilumina uma área muito maior que a comum (luzes invisíveis em volta, numa grade).
// Equilíbrio: o craft pede pó de glowstone (precisa ir ao Nether) e cobre; sai 2 por craft.
// Pacote de comportamento (bloco, item, receita, script) + pacote de recursos (modelo 3D, textura, ícone).
// O código do jogo fica em mods/tocha/scripts/main.js.

import { strToU8 } from 'fflate';
import mainJs from '../../mods/tocha/scripts/main.js?raw';
import { VERSOES, json, packVersion, setConst, stamp, type ModDef, type ModValues, type PackOut } from './packs';
import { pixelArt } from './png';

const BP_UUID = '820532f7-d6fd-44af-8620-7bd6604ed3fc';
const BP_DATA_UUID = 'ff13bdb0-3c7b-4b12-8bf3-9433f6c9f36f';
const BP_SCRIPT_UUID = '6e3b767c-440a-4305-bb69-b217bcfccd36';
const RP_UUID = '4264a3ff-e65d-468e-b26a-5b77a9ada3bc';
const RP_MODULE_UUID = 'd701f239-b145-4f47-a913-9e249fe59594';

export const TOCHA = 'fizzi:tocha';

type Cor = [number, number, number, number?];
const CORES: Record<string, Cor> = {
  '.': [0, 0, 0, 0],
  w: [255, 252, 220],
  y: [255, 222, 90],
  o: [245, 150, 40],
  c: [196, 108, 64],
  C: [150, 78, 46],
  b: [110, 76, 42],
  B: [78, 52, 28],
  g: [120, 120, 128],
  G: [80, 80, 88],
};

/** Textura do bloco: a tocha no meio (colunas 7–8) e o ferro do suporte de parede no canto. */
export function texturaTocha(): Uint8Array {
  return pixelArt(
    [
      'gG..............',
      'Gg..............',
      '................',
      '................',
      '................',
      '................',
      '.......wy.......',
      '.......yo.......',
      '.......oc.......',
      '.......cC.......',
      '.......bB.......',
      '.......bB.......',
      '.......bB.......',
      '.......bB.......',
      '.......bB.......',
      '.......bB.......',
    ],
    CORES,
  );
}

/** Ícone do item: tocha com brilho dourado em volta da chama. */
export function iconeTocha(): Uint8Array {
  return pixelArt(
    [
      '................',
      '......y..y......',
      '....y..ww..y....',
      '......wyyw......',
      '.....yywyyy.....',
      '......yooy......',
      '.......oc.......',
      '.......cC.......',
      '.......cC.......',
      '.......bB.......',
      '.......bB.......',
      '.......bB.......',
      '.......bB.......',
      '.......bB.......',
      '.......bB.......',
      '................',
    ],
    CORES,
  );
}

/** Cubo da tocha (2×10×2) com a textura das colunas 7–8. */
const cuboTocha = (origin: number[]) => ({
  origin,
  size: [2, 10, 2],
  uv: {
    north: { uv: [7, 6], uv_size: [2, 10] },
    south: { uv: [7, 6], uv_size: [2, 10] },
    east: { uv: [7, 6], uv_size: [2, 10] },
    west: { uv: [7, 6], uv_size: [2, 10] },
    up: { uv: [7, 6], uv_size: [2, 2] },
    down: { uv: [7, 14], uv_size: [2, 2] },
  },
});

/** Modelos: no chão (em pé no meio) e na parede (encostada no lado +z, presa num suporte de ferro). */
export function modeloTocha() {
  const ferro = { uv: [0, 0], uv_size: [2, 2] };
  const desc = (id: string) => ({ identifier: id, texture_width: 16, texture_height: 16, visible_bounds_width: 2, visible_bounds_height: 2, visible_bounds_offset: [0, 0.5, 0] });
  return {
    format_version: '1.12.0',
    'minecraft:geometry': [
      { description: desc('geometry.fizzi_tocha'), bones: [{ name: 'tocha', pivot: [0, 0, 0], cubes: [cuboTocha([-1, 0, -1])] }] },
      {
        description: desc('geometry.fizzi_tocha_parede'),
        bones: [
          {
            name: 'tocha',
            pivot: [0, 0, 0],
            cubes: [
              cuboTocha([-1, 3, 3]),
              { origin: [-1, 4, 5], size: [2, 1, 3], uv: { north: ferro, south: ferro, east: ferro, west: ferro, up: ferro, down: ferro } },
            ],
          },
        ],
      },
    ],
  };
}

// ---------- pacotes ----------

const OPCOES = ['ALCANCE'];
const face = (f: string) => `q.block_state('minecraft:block_face') == '${f}'`;

export function buildTocha(values: ModValues): PackOut[] {
  const now = new Date();
  const version = packVersion(VERSOES.tocha, now);
  const st = stamp(VERSOES.tocha);

  let main = mainJs;
  for (const k of OPCOES) main = setConst(main, k, values[k]);

  const bp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Tocha ${st.label}`, description: `Tocha que ilumina uma área muito maior que a comum. Feito no FIZZI MINE. Versão ${st.num}.`, uuid: BP_UUID, version, min_engine_version: [1, 21, 90] },
      modules: [
        { type: 'data', uuid: BP_DATA_UUID, version },
        { type: 'script', language: 'javascript', uuid: BP_SCRIPT_UUID, version, entry: 'scripts/main.js' },
      ],
      dependencies: [
        { module_name: '@minecraft/server', version: '2.0.0' },
        { uuid: RP_UUID, version },
      ],
    }),
    'scripts/main.js': strToU8(main),
    'blocks/tocha.json': json({
      format_version: '1.21.90',
      'minecraft:block': {
        description: {
          identifier: TOCHA,
          menu_category: { category: 'none' },
          traits: { 'minecraft:placement_position': { enabled_states: ['minecraft:block_face'] } },
        },
        components: {
          'minecraft:geometry': 'geometry.fizzi_tocha',
          'minecraft:material_instances': { '*': { texture: 'fizzi_tocha', render_method: 'alpha_test' } },
          'minecraft:light_emission': 15,
          'minecraft:light_dampening': 0,
          'minecraft:collision_box': false,
          'minecraft:selection_box': { origin: [-2, 0, -2], size: [4, 11, 4] },
          'minecraft:destructible_by_mining': { seconds_to_destroy: 0 },
          // só no chão ou na parede (como a tocha comum); cai sozinha se tirarem o bloco de apoio
          'minecraft:placement_filter': { conditions: [{ allowed_faces: ['up', 'side'] }] },
          // avisa o script quando a tocha é colocada (de qualquer jeito) para acender as luzes em volta
          'fizzi:tocha_luz': {},
        },
        permutations: [
          {
            condition: "q.block_state('minecraft:block_face') != 'up'",
            components: { 'minecraft:geometry': 'geometry.fizzi_tocha_parede', 'minecraft:selection_box': { origin: [-6, 2, -6], size: [12, 12, 12] } },
          },
          // o modelo de parede encosta no lado +z (colocada na face norte do bloco); gira para as outras faces
          { condition: face('south'), components: { 'minecraft:transformation': { rotation: [0, 180, 0] } } },
          { condition: face('west'), components: { 'minecraft:transformation': { rotation: [0, 90, 0] } } },
          { condition: face('east'), components: { 'minecraft:transformation': { rotation: [0, -90, 0] } } },
        ],
      },
    }),
    // o item coloca o bloco e tem o próprio ícone (o bloco fino ficaria quase invisível no inventário)
    'items/tocha.json': json({
      format_version: '1.21.60',
      'minecraft:item': {
        description: { identifier: TOCHA, menu_category: { category: 'items' } },
        components: {
          'minecraft:icon': 'fizzi_tocha_item',
          'minecraft:display_name': { value: 'Tocha Fizzi' },
          'minecraft:max_stack_size': 64,
          'minecraft:block_placer': { block: TOCHA, replace_block_item: true },
        },
      },
    }),
    // pó de glowstone em cima, tocha no meio, cobre embaixo: sai 2
    'recipes/tocha.json': json({
      format_version: '1.20.10',
      'minecraft:recipe_shaped': {
        description: { identifier: TOCHA },
        tags: ['crafting_table'],
        pattern: ['G', 'T', 'C'],
        key: {
          G: { item: 'minecraft:glowstone_dust' },
          T: { item: 'minecraft:torch' },
          C: { item: 'minecraft:copper_ingot' },
        },
        unlock: [{ item: 'minecraft:glowstone_dust' }],
        result: { item: TOCHA, count: 2 },
      },
    }),
  };

  const lang = `tile.${TOCHA}.name=Tocha Fizzi\nitem.${TOCHA}=Tocha Fizzi\n`;
  const rp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Tocha (recursos) ${st.label}`, description: `Modelo e textura da Tocha Fizzi. Versão ${st.num}.`, uuid: RP_UUID, version, min_engine_version: [1, 21, 90] },
      modules: [{ type: 'resources', uuid: RP_MODULE_UUID, version }],
    }),
    'blocks.json': json({ format_version: '1.21.40', [TOCHA]: { sound: 'wood' } }),
    'models/blocks/fizzi_tocha.geo.json': json(modeloTocha()),
    'textures/terrain_texture.json': json({
      resource_pack_name: 'fizzi_tocha',
      texture_name: 'atlas.terrain',
      texture_data: { fizzi_tocha: { textures: 'textures/blocks/fizzi_tocha' } },
    }),
    'textures/item_texture.json': json({
      resource_pack_name: 'fizzi_tocha',
      texture_name: 'atlas.items',
      texture_data: { fizzi_tocha_item: { textures: 'textures/items/fizzi_tocha' } },
    }),
    'textures/blocks/fizzi_tocha.png': texturaTocha(),
    'textures/items/fizzi_tocha.png': iconeTocha(),
    'texts/languages.json': json(['pt_BR', 'en_US']),
    'texts/pt_BR.lang': strToU8(lang),
    'texts/en_US.lang': strToU8(lang),
  };

  return [
    { name: `FizziTocha_${st.file}.mcpack`, files: bp },
    { name: `FizziTocha_Recursos_${st.file}.mcpack`, files: rp },
  ];
}

export const tocha: ModDef = {
  id: 'tocha',
  icon: '🔦',
  name: 'Fizzi Tocha',
  description: 'Tocha que ilumina uma área muito maior que a comum: uma só segura os monstros longe de um pedaço grande da mina ou da base.',
  features: [
    'Craft: pó de pedra luminosa em cima, tocha no meio e barra de cobre embaixo (sai 2).',
    'Ilumina até 50 blocos em volta (uma tocha comum: uns 13; dá para mudar nas opções), com luzes invisíveis espalhadas onde tem ar. Ao colocar, aparece quantas luzes acendeu.',
    'Vai no chão ou na parede, como a tocha comum. Quebrou, as luzes somem junto.',
    'Dá para construir por cima das luzes invisíveis normalmente.',
  ],
  addon: true,
  ready: true,
  options: [{ key: 'ALCANCE', label: 'Até onde ilumina (blocos)', type: 'number', default: 50, min: 16, max: 80, help: 'Quanto maior, mais luzes invisíveis por tocha.' }],
  build: (values: ModValues) => buildTocha(values),
};
