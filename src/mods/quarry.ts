// Mod "Fizzi Quarry": bloco que cava uma área sozinho (até 32×32 e 150 de profundidade) e guarda tudo num baú.
// Gasta carvão; módulos (todos com netherite no craft) aceleram, economizam ou dão fortuna, sempre com um custo.
// Pacote de comportamento (bloco, módulos, receitas, script) + pacote de recursos (texturas).
// O código do jogo fica em mods/quarry/scripts/main.js.

import { strToU8 } from 'fflate';
import mainJs from '../../mods/quarry/scripts/main.js?raw';
import { VERSOES, json, packVersion, setConst, stamp, type ModDef, type ModValues, type PackOut } from './packs';
import { pixelArt } from './png';

const BP_UUID = '2faa2350-f90d-49a5-b0c4-37dcead80866';
const BP_DATA_UUID = 'd8fcef39-0657-4c48-9cf3-4df440c6a4a6';
const BP_SCRIPT_UUID = 'c32ef781-0f99-46b4-9a0d-6911a4c6de69';
const RP_UUID = '641084c4-6f06-4cb4-9616-8b2f68f1736a';
const RP_MODULE_UUID = 'dd357487-4601-45fb-83a6-7fdb8c3a581a';

const BLOCO = 'fizzi:quarry';

type Cor = [number, number, number, number?];
interface Modulo {
  key: 'velocidade' | 'eficiencia' | 'fortuna';
  nome: string;
  /** Em volta da netherite: cantos (A) e lados (B). */
  a: string;
  b: string;
  cor: Cor;
  claro: Cor;
}

export const MODULOS: Modulo[] = [
  { key: 'velocidade', nome: '⚡ Módulo de velocidade', a: 'minecraft:gold_ingot', b: 'minecraft:redstone', cor: [200, 40, 40], claro: [255, 120, 90] },
  { key: 'eficiencia', nome: '🍃 Módulo de eficiência', a: 'minecraft:iron_ingot', b: 'minecraft:lapis_lazuli', cor: [40, 150, 60], claro: [130, 230, 120] },
  { key: 'fortuna', nome: '💎 Módulo de fortuna', a: 'minecraft:diamond', b: 'minecraft:lapis_lazuli', cor: [40, 170, 200], claro: [150, 240, 250] },
];

// ---------- texturas ----------

const FERRO: Record<string, Cor> = {
  o: [40, 40, 44],
  d: [92, 92, 98],
  m: [140, 140, 146],
  l: [196, 196, 200],
  y: [232, 182, 30],
  k: [30, 30, 30],
  r: [190, 30, 30],
  c: [70, 200, 220],
};

/** Lado: chapa de ferro com faixa de aviso amarela e preta. */
export function texturaLado(): Uint8Array {
  return pixelArt(
    [
      'oooooooooooooooo',
      'ollllllllllllllo',
      'olmmmmmmmmmmmmdo',
      'olmdmmmmmmmmdmdo',
      'olmmmmmmmmmmmmdo',
      'oyykkyykkyykkyyo',
      'okyykkyykkyykkyo',
      'okkyykkyykkyykko',
      'oykkyykkyykkyyko',
      'olmmmmmmmmmmmmdo',
      'olmmmrmmmmmmmmdo',
      'olmmmmmmmmmmmmdo',
      'olmdmmmmmmmmdmdo',
      'olmmmmmmmmmmmmdo',
      'oddddddddddddddo',
      'oooooooooooooooo',
    ],
    FERRO,
  );
}

/** Topo: broca no meio. */
export function texturaTopo(): Uint8Array {
  return pixelArt(
    [
      'oooooooooooooooo',
      'oyykkyykkyykkyyo',
      'okmmmmmmmmmmmmko',
      'oymmmddddddmmmyo',
      'oymmdllllllddmyo',
      'okmdlccmmccldmko',
      'okmdlcmllmcldmko',
      'oymdlmlkklmldmyo',
      'oymdlmlkklmldmyo',
      'okmdlcmllmcldmko',
      'okmdlccmmccldmko',
      'oymmdllllllddmyo',
      'oymmmddddddmmmyo',
      'okmmmmmmmmmmmmko',
      'oyykkyykkyykkyyo',
      'oooooooooooooooo',
    ],
    FERRO,
  );
}

/** Embaixo: chapa simples. */
export function texturaBaixo(): Uint8Array {
  return pixelArt(
    Array.from({ length: 16 }, (_, y) =>
      y === 0 || y === 15 ? 'oooooooooooooooo' : y % 5 === 2 ? 'odmmmmmmmmmmmmdo' : 'oddddddddddddddo',
    ),
    FERRO,
  );
}

const PLACA = (meio: string[]) => [
  '................',
  '................',
  '..oooooooooooo..',
  '.ooddddddddddoo.',
  '.odmmmmmmmmmmdo.',
  ...meio,
  '.odmmmmmmmmmmdo.',
  '.ooddddddddddoo.',
  '..oyyoyyoyyoyo..',
  '..o.yo.yo.yo.o..',
  '................',
];

/** Ícone do módulo: placa com um chip colorido no meio. */
export function iconeModulo(m: Modulo): Uint8Array {
  return pixelArt(
    PLACA(['.odmkkkkkkkkmdo.', '.odmkcccccckmdo.', '.odmkcwwwwckmdo.', '.odmkcwwwwckmdo.', '.odmkcccccckmdo.', '.odmkkkkkkkkmdo.']),
    { ...FERRO, c: m.cor, w: m.claro },
  );
}

/** Ícone da carcaça: a placa de netherite vazia, sem chip. */
export function iconeCarcaca(): Uint8Array {
  return pixelArt(PLACA(['.odmkkkkkkkkmdo.', '.odmk......kmdo.', '.odmk......kmdo.', '.odmk......kmdo.', '.odmk......kmdo.', '.odmkkkkkkkkmdo.']), {
    ...FERRO,
    o: [30, 26, 28],
    d: [66, 56, 60],
    m: [98, 86, 90],
    '.': [20, 20, 20, 0],
  });
}

const CARCACA = 'fizzi:carcaca_modulo';

// ---------- pacotes ----------

const OPCOES = ['SEGUNDOS_POR_BLOCO', 'BLOCOS_POR_CARVAO', 'MAX_MODULOS', 'AREA_PADRAO', 'PROFUNDIDADE_PADRAO', 'TAMPAR_LIQUIDOS'];

export function buildQuarry(values: ModValues): PackOut[] {
  const now = new Date();
  const version = packVersion(VERSOES.quarry, now);
  const st = stamp(VERSOES.quarry);

  let main = mainJs;
  for (const k of OPCOES) main = setConst(main, k, values[k]);

  const bp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Quarry ${st.label}`, description: `Quarry que cava uma área sozinha e guarda tudo num baú. Feito no FIZZI MINE. Versão ${st.num}.`, uuid: BP_UUID, version, min_engine_version: [1, 21, 90] },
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
    'blocks/quarry.json': json({
      format_version: '1.21.80',
      'minecraft:block': {
        description: { identifier: BLOCO, menu_category: { category: 'items' } },
        components: {
          'minecraft:destructible_by_mining': { seconds_to_destroy: 3 },
          'minecraft:destructible_by_explosion': { explosion_resistance: 30 },
          'minecraft:map_color': '#8c8c92',
          // desde o 1.21.80, quem usa material_instances precisa dizer a geometria também
          'minecraft:geometry': 'minecraft:geometry.full_block',
          'minecraft:material_instances': {
            '*': { texture: 'fizzi_quarry_lado', render_method: 'opaque' },
            up: { texture: 'fizzi_quarry_topo', render_method: 'opaque' },
            down: { texture: 'fizzi_quarry_baixo', render_method: 'opaque' },
          },
        },
      },
    }),
    'recipes/quarry.json': json({
      format_version: '1.20.10',
      'minecraft:recipe_shaped': {
        description: { identifier: BLOCO },
        tags: ['crafting_table'],
        pattern: ['IRI', 'FPF', 'IRI'],
        key: {
          I: { item: 'minecraft:iron_block' },
          R: { item: 'minecraft:redstone_block' },
          F: { item: 'minecraft:furnace' },
          P: { item: 'minecraft:diamond_pickaxe' },
        },
        unlock: [{ item: 'minecraft:diamond_pickaxe' }],
        result: { item: BLOCO },
      },
    }),
  };

  const rp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Quarry (recursos) ${st.label}`, description: `Texturas da Quarry e dos módulos. Versão ${st.num}.`, uuid: RP_UUID, version, min_engine_version: [1, 21, 90] },
      modules: [{ type: 'resources', uuid: RP_MODULE_UUID, version }],
    }),
    'blocks.json': json({ format_version: '1.21.40', [BLOCO]: { sound: 'metal' } }),
    'textures/terrain_texture.json': json({
      resource_pack_name: 'fizzi_quarry',
      texture_name: 'atlas.terrain',
      texture_data: {
        fizzi_quarry_lado: { textures: 'textures/blocks/fizzi_quarry_lado' },
        fizzi_quarry_topo: { textures: 'textures/blocks/fizzi_quarry_topo' },
        fizzi_quarry_baixo: { textures: 'textures/blocks/fizzi_quarry_baixo' },
      },
    }),
    'textures/item_texture.json': json({
      resource_pack_name: 'fizzi_quarry',
      texture_name: 'atlas.items',
      texture_data: {
        ...Object.fromEntries(MODULOS.map((m) => [`fizzi_modulo_${m.key}`, { textures: `textures/items/fizzi_modulo_${m.key}` }])),
        fizzi_carcaca_modulo: { textures: 'textures/items/fizzi_carcaca_modulo' },
      },
    }),
    'textures/blocks/fizzi_quarry_lado.png': texturaLado(),
    'textures/blocks/fizzi_quarry_topo.png': texturaTopo(),
    'textures/blocks/fizzi_quarry_baixo.png': texturaBaixo(),
    'texts/languages.json': json(['pt_BR', 'en_US']),
    'textures/items/fizzi_carcaca_modulo.png': iconeCarcaca(),
  };
  // carcaça: 1 netherite no meio e 8 ferros em volta rendem 4 carcaças
  bp['items/carcaca_modulo.json'] = json({
    format_version: '1.21.40',
    'minecraft:item': {
      description: { identifier: CARCACA, menu_category: { category: 'items' } },
      components: { 'minecraft:icon': 'fizzi_carcaca_modulo', 'minecraft:max_stack_size': 64, 'minecraft:display_name': { value: 'Carcaça de módulo' } },
    },
  });
  bp['recipes/carcaca_modulo.json'] = json({
    format_version: '1.20.10',
    'minecraft:recipe_shaped': {
      description: { identifier: CARCACA },
      tags: ['crafting_table'],
      pattern: ['III', 'INI', 'III'],
      key: { I: { item: 'minecraft:iron_ingot' }, N: { item: 'minecraft:netherite_ingot' } },
      unlock: [{ item: 'minecraft:netherite_ingot' }],
      result: { item: CARCACA, count: 4 },
    },
  });
  const lang =
    `tile.${BLOCO}.name=Quarry\nitem.${CARCACA}=Carcaça de módulo\n` + MODULOS.map((m) => `item.fizzi:modulo_${m.key}=${m.nome}`).join('\n') + '\n';
  rp['texts/pt_BR.lang'] = strToU8(lang);
  rp['texts/en_US.lang'] = strToU8(lang);

  for (const m of MODULOS) {
    const id = `fizzi:modulo_${m.key}`;
    bp[`items/modulo_${m.key}.json`] = json({
      format_version: '1.21.40',
      'minecraft:item': {
        description: { identifier: id, menu_category: { category: 'items' } },
        components: { 'minecraft:icon': `fizzi_modulo_${m.key}`, 'minecraft:max_stack_size': 16, 'minecraft:display_name': { value: m.nome } },
      },
    });
    // todo módulo leva uma carcaça no meio
    bp[`recipes/modulo_${m.key}.json`] = json({
      format_version: '1.20.10',
      'minecraft:recipe_shaped': {
        description: { identifier: id },
        tags: ['crafting_table'],
        pattern: ['ABA', 'BCB', 'ABA'],
        key: { A: { item: m.a }, B: { item: m.b }, C: { item: CARCACA } },
        unlock: [{ item: CARCACA }],
        result: { item: id },
      },
    });
    rp[`textures/items/fizzi_modulo_${m.key}.png`] = iconeModulo(m);
  }

  return [
    { name: `FizziQuarry_${st.file}.mcpack`, files: bp },
    { name: `FizziQuarry_Recursos_${st.file}.mcpack`, files: rp },
  ];
}

export const quarry: ModDef = {
  id: 'quarry',
  icon: '⛏️',
  name: 'Fizzi Quarry',
  description: 'Cava para baixo ou para a frente, sozinha, e guarda tudo num baú. Só gasta carvão.',
  features: [
    'Craft: picareta de diamante no meio, 4 blocos de ferro, 2 blocos de redstone e 2 fornalhas.',
    'Encoste um baú: o carvão sai dele e os itens vão para ele. Pausa se faltar carvão ou o baú encher.',
    'Para baixo (até 32×32, até 150 de fundo) ou para a frente (túnel de até 32×32, até 150 de distância), direção e “Mostrar a área” antes de ligar.',
    'Carcaça de módulo: 1 netherite no meio e 8 ferros em volta rendem 4 carcaças.',
    'Até 16 módulos (carcaça no meio): ⚡ velocidade (ouro + redstone; +10% de carvão), 🍃 eficiência (ferro + lápis; −20% de carvão, um pouco mais lenta), 💎 fortuna (diamante + lápis; só 1).',
    'Ao quebrar a Quarry, os módulos instalados caem como itens e a última configuração (modo, área, profundidade e direção) fica guardada: a próxima Quarry colocada já nasce com ela, para mudar de lugar sem configurar tudo de novo.',
    'Não quebra baús, fornalhas, spawners nem bedrock; tampa água e lava com pedregulho. Só cava com alguém por perto ou com um Fizzi Chunk Loader.',
  ],
  addon: true,
  ready: true,
  options: [
    { key: 'SEGUNDOS_POR_BLOCO', label: 'Segundos por bloco, sem módulos', type: 'number', default: 2, min: 1, max: 10 },
    { key: 'BLOCOS_POR_CARVAO', label: 'Blocos que 1 carvão rende, sem módulos', type: 'number', default: 32, min: 2, max: 128 },
    { key: 'MAX_MODULOS', label: 'Máximo de módulos por Quarry', type: 'number', default: 16, min: 0, max: 16 },
    { key: 'AREA_PADRAO', label: 'Tamanho da área ao colocar', type: 'number', default: 16, min: 1, max: 32 },
    { key: 'PROFUNDIDADE_PADRAO', label: 'Profundidade ao colocar', type: 'number', default: 64, min: 1, max: 150 },
    { key: 'TAMPAR_LIQUIDOS', label: 'Tampar água e lava com pedregulho do baú', type: 'boolean', default: true },
  ],
  build: (values: ModValues) => buildQuarry(values),
};
