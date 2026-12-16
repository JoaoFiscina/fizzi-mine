// Mod "Fizzi Fornalha Industrial": máquina que funde sozinha o que está no baú da esquerda e guarda no baú da direita.
// O combustível é interno (1 de combustível = 1 item fundido) e os upgrades (ferro reforçado, ouro com blaze, diamante com
// redstone) a deixam de 3x (sem upgrade) até 12x mais rápida. O combustível guardado sai como "Combustível Concentrado" (16 cada).
// Pacote de comportamento (bloco, itens, receitas, script) + pacote de recursos (texturas).
// O código do jogo fica em mods/industrial/scripts/main.js.

import { strToU8 } from 'fflate';
import mainJs from '../../mods/industrial/scripts/main.js?raw';
import { VERSOES, json, packVersion, stamp, type ModDef, type ModValues, type PackOut } from './packs';
import { pixelArt } from './png';

const BP_UUID = '364ded49-7a45-482e-b30a-ac372d583f86';
const BP_DATA_UUID = 'aff60b43-4d6d-4aad-aabb-d55c4fea2492';
const BP_SCRIPT_UUID = '16af0b19-49b7-4859-a058-8a4d2b93f4b6';
const RP_UUID = 'a56dfd8c-ec99-4e78-844d-6beaab2c0c46';
const RP_MODULE_UUID = 'ab44c8e0-838b-434a-ae6d-70ba5b314635';

export const BLOCO = 'fizzi:fornalha_industrial';
export const CONCENTRADO = 'fizzi:combustivel_concentrado';

type Cor = [number, number, number, number?];
const CLARO: Cor = [0, 0, 0, 0];

export interface Upgrade {
  nivel: number;
  id: string;
  arquivo: string;
  nome: string;
  /** cores do ícone: placa, borda, detalhe */
  placa: Cor;
  borda: Cor;
  detalhe: Cor;
}

export const UPGRADES: Upgrade[] = [
  { nivel: 1, id: 'fizzi:industrial_upgrade_1', arquivo: 'industrial_upgrade_1', nome: 'Upgrade Industrial de Ferro Reforçado (4,5x)', placa: [205, 205, 212], borda: [70, 40, 110], detalhe: [38, 18, 62] },
  { nivel: 2, id: 'fizzi:industrial_upgrade_2', arquivo: 'industrial_upgrade_2', nome: 'Upgrade Industrial de Ouro com Blaze (8x)', placa: [250, 210, 60], borda: [215, 120, 20], detalhe: [255, 245, 150] },
  { nivel: 3, id: 'fizzi:industrial_upgrade_3', arquivo: 'industrial_upgrade_3', nome: 'Upgrade Industrial de Diamante com Redstone (12x)', placa: [90, 230, 240], borda: [190, 30, 30], detalhe: [255, 90, 70] },
];

// ---------- texturas (16x16) ----------

const grade = (f: (x: number, y: number) => string): string[] =>
  Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => f(x, y)).join(''));

const PAL_BLOCO: Record<string, Cor> = {
  h: [196, 198, 206], // brilho
  m: [150, 152, 162], // chapa
  d: [104, 106, 118], // linha/sombra
  r: [70, 72, 82], // rebite
  k: [28, 28, 34], // boca escura
  o: [235, 120, 30], // brasa
  y: [255, 225, 90], // brasa clara
  b: [70, 140, 235], // entrada (azul)
  a: [240, 150, 40], // saída (laranja)
  g: [60, 62, 72], // grade
};

/** Chapa com borda e rebites; as outras faces partem dela. */
function chapa(x: number, y: number): string {
  if (x === 0 || y === 0) return 'h';
  if (x === 15 || y === 15) return 'd';
  if ((x === 2 || x === 13) && (y === 2 || y === 13)) return 'r';
  if (y === 7 || y === 8) return x > 1 && x < 14 ? 'd' : 'm';
  return 'm';
}

export function texturaLado(): Uint8Array {
  return pixelArt(grade(chapa), PAL_BLOCO);
}

/** Frente: boca da fornalha com brasa; faixa azul à esquerda (entrada) e laranja à direita (saída). */
export function texturaFrente(): Uint8Array {
  return pixelArt(
    grade((x, y) => {
      if (x >= 4 && x <= 11 && y >= 4 && y <= 11) {
        if (y >= 8 && y <= 10 && x >= 5 && x <= 10) return y === 10 || x === 5 || x === 10 ? 'o' : 'y';
        return 'k';
      }
      if (x === 1 && y >= 4 && y <= 11) return 'b';
      if (x === 14 && y >= 4 && y <= 11) return 'a';
      return chapa(x, y) === 'd' && y >= 7 && y <= 8 ? 'm' : chapa(x, y);
    }),
    PAL_BLOCO,
  );
}

export function texturaTopo(): Uint8Array {
  return pixelArt(
    grade((x, y) => {
      if (x >= 5 && x <= 10 && y >= 5 && y <= 10) return 'k';
      if (x >= 4 && x <= 11 && y >= 4 && y <= 11) return 'd';
      if (x === 0 || y === 0) return 'h';
      if (x === 15 || y === 15) return 'd';
      return (x + y) % 4 === 0 ? 'g' : 'm';
    }),
    PAL_BLOCO,
  );
}

export function texturaBaixo(): Uint8Array {
  return pixelArt(grade((x, y) => (x === 0 || y === 0 || x === 15 || y === 15 ? 'r' : x % 4 === 0 && y % 4 === 0 ? 'r' : 'd')), PAL_BLOCO);
}

/** Upgrade: placa quadrada com o miolo na cor do nível. */
export function iconeUpgrade(u: Upgrade): Uint8Array {
  return pixelArt(
    grade((x, y) => {
      if (x < 2 || x > 13 || y < 2 || y > 13) return '.';
      if (x === 2 || x === 13 || y === 2 || y === 13) return 'k';
      if (x === 3 || x === 12 || y === 3 || y === 12) return 'b';
      if (x >= 6 && x <= 9 && y >= 6 && y <= 9) return 'd';
      if (x === 4 || x === 11) return (y + x) % 2 ? 'b' : 'p';
      return 'p';
    }),
    { '.': CLARO, k: [30, 30, 36], b: u.borda, p: u.placa, d: u.detalhe },
  );
}

/** Combustível Concentrado: barra escura com brasa dentro. */
export function iconeConcentrado(): Uint8Array {
  return pixelArt(
    grade((x, y) => {
      if (x < 2 || x > 13 || y < 3 || y > 12) return '.';
      if (x === 2 || x === 13 || y === 3 || y === 12) return 'k';
      if (x >= 5 && x <= 10 && y >= 5 && y <= 10) return x >= 6 && x <= 9 && y >= 6 && y <= 9 ? 'y' : 'o';
      return (x + y) % 5 === 0 ? 'g' : 's';
    }),
    { '.': CLARO, k: [20, 20, 24], s: [52, 50, 58], g: [78, 76, 86], o: [235, 120, 30], y: [255, 225, 90] },
  );
}

// ---------- receitas ----------

type Receita = { id: string; pattern: string[]; key: Record<string, { item: string }>; unlock: string };

const mc = (id: string) => ({ item: `minecraft:${id}` });

/** Máquina: 1 bloco de ferro + 5 barras + 2 funis + fornalha. Cada upgrade leva o anterior no meio. */
export function receitas(): Receita[] {
  const [u1, u2, u3] = UPGRADES;
  return [
    { id: BLOCO, pattern: ['IBI', 'HFH', 'III'], key: { I: mc('iron_ingot'), B: mc('iron_block'), H: mc('hopper'), F: mc('furnace') }, unlock: 'minecraft:iron_block' },
    { id: u1.id, pattern: ['OIO', 'IBI', 'OIO'], key: { O: mc('obsidian'), I: mc('iron_ingot'), B: mc('iron_block') }, unlock: 'minecraft:obsidian' },
    { id: u2.id, pattern: ['GZG', 'ZKZ', 'GZG'], key: { G: mc('gold_ingot'), Z: mc('blaze_rod'), K: { item: u1.id } }, unlock: u1.id },
    { id: u3.id, pattern: ['DRD', 'RKR', 'DRD'], key: { D: mc('diamond'), R: mc('redstone_block'), K: { item: u2.id } }, unlock: u2.id },
  ];
}

// ---------- pacotes ----------

const item = (id: string, nome: string, icone: string, pilha: number) =>
  json({
    format_version: '1.21.60',
    'minecraft:item': {
      description: { identifier: id, menu_category: { category: 'items' } },
      components: { 'minecraft:icon': icone, 'minecraft:display_name': { value: nome }, 'minecraft:max_stack_size': pilha },
    },
  });

/** O bloco guarda para onde a frente aponta (a face virada para quem o colocou) e gira a textura de acordo. */
export function blocoJson() {
  const giro: [string, number][] = [['north', 0], ['south', 180], ['west', 90], ['east', 270]];
  return {
    format_version: '1.21.80',
    'minecraft:block': {
      description: {
        identifier: BLOCO,
        menu_category: { category: 'items' },
        traits: { 'minecraft:placement_direction': { enabled_states: ['minecraft:cardinal_direction'], y_rotation_offset: 180 } },
      },
      components: {
        'minecraft:destructible_by_mining': { seconds_to_destroy: 4 },
        'minecraft:destructible_by_explosion': { explosion_resistance: 30 },
        'minecraft:map_color': '#969aa6',
        'minecraft:geometry': 'minecraft:geometry.full_block',
        'minecraft:material_instances': {
          '*': { texture: 'fizzi_industrial_lado', render_method: 'opaque' },
          up: { texture: 'fizzi_industrial_topo', render_method: 'opaque' },
          down: { texture: 'fizzi_industrial_baixo', render_method: 'opaque' },
          north: { texture: 'fizzi_industrial_frente', render_method: 'opaque' },
        },
      },
      permutations: giro.map(([lado, y]) => ({
        condition: `q.block_state('minecraft:cardinal_direction') == '${lado}'`,
        components: { 'minecraft:transformation': { rotation: [0, y, 0] } },
      })),
    },
  };
}

export function buildIndustrial(_values: ModValues): PackOut[] {
  const now = new Date();
  const version = packVersion(VERSOES.industrial, now);
  const st = stamp(VERSOES.industrial);

  const bp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Fornalha Industrial ${st.label}`, description: `Máquina que funde do baú da esquerda para o da direita, com combustível interno e upgrades. Feito no FIZZI MINE. Versão ${st.num}.`, uuid: BP_UUID, version, min_engine_version: [1, 21, 90] },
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
    'scripts/main.js': strToU8(mainJs),
    'blocks/fornalha_industrial.json': json(blocoJson()),
    'items/combustivel_concentrado.json': item(CONCENTRADO, 'Combustível Concentrado', 'fizzi_combustivel_concentrado', 64),
  };
  for (const u of UPGRADES) bp[`items/${u.arquivo}.json`] = item(u.id, u.nome, `fizzi_${u.arquivo}`, 16);
  for (const r of receitas())
    bp[`recipes/${r.id.replace('fizzi:', '')}.json`] = json({
      format_version: '1.20.10',
      'minecraft:recipe_shaped': {
        description: { identifier: r.id },
        tags: ['crafting_table'],
        pattern: r.pattern,
        key: r.key,
        unlock: [{ item: r.unlock }],
        result: { item: r.id, count: 1 },
      },
    });

  const lang =
    `tile.${BLOCO}.name=Fornalha Industrial\nitem.${CONCENTRADO}=Combustível Concentrado\n` + UPGRADES.map((u) => `item.${u.id}=${u.nome}`).join('\n') + '\n';
  const rp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Fornalha Industrial (recursos) ${st.label}`, description: `Texturas da Fornalha Industrial, dos upgrades e do combustível concentrado. Versão ${st.num}.`, uuid: RP_UUID, version, min_engine_version: [1, 21, 90] },
      modules: [{ type: 'resources', uuid: RP_MODULE_UUID, version }],
    }),
    'blocks.json': json({ format_version: '1.21.40', [BLOCO]: { sound: 'metal' } }),
    'textures/terrain_texture.json': json({
      resource_pack_name: 'fizzi_industrial',
      texture_name: 'atlas.terrain',
      texture_data: Object.fromEntries(['lado', 'frente', 'topo', 'baixo'].map((n) => [`fizzi_industrial_${n}`, { textures: `textures/blocks/fizzi_industrial_${n}` }])),
    }),
    'textures/item_texture.json': json({
      resource_pack_name: 'fizzi_industrial',
      texture_name: 'atlas.items',
      texture_data: Object.fromEntries(
        [...UPGRADES.map((u) => u.arquivo), 'combustivel_concentrado'].map((n) => [`fizzi_${n}`, { textures: `textures/items/fizzi_${n}` }]),
      ),
    }),
    'textures/blocks/fizzi_industrial_lado.png': texturaLado(),
    'textures/blocks/fizzi_industrial_frente.png': texturaFrente(),
    'textures/blocks/fizzi_industrial_topo.png': texturaTopo(),
    'textures/blocks/fizzi_industrial_baixo.png': texturaBaixo(),
    'textures/items/fizzi_combustivel_concentrado.png': iconeConcentrado(),
    'texts/languages.json': json(['pt_BR', 'en_US']),
    'texts/pt_BR.lang': strToU8(lang),
    'texts/en_US.lang': strToU8(lang),
  };
  for (const u of UPGRADES) rp[`textures/items/fizzi_${u.arquivo}.png`] = iconeUpgrade(u);

  return [
    { name: `FizziFornalhaIndustrial_${st.file}.mcpack`, files: bp },
    { name: `FizziFornalhaIndustrial_Recursos_${st.file}.mcpack`, files: rp },
  ];
}

export const industrial: ModDef = {
  id: 'industrial',
  icon: '🏭',
  name: 'Fizzi Fornalha Industrial',
  description: 'Máquina que funde sozinha tudo o que está no baú da esquerda e guarda no baú da direita, com combustível interno e 3 upgrades de velocidade (de 3x, sem upgrade, até 12x).',
  features: [
    'Craft: 1 bloco de ferro, 5 barras de ferro, 2 funis e 1 fornalha.',
    'Coloque um baú à esquerda (entrada) e outro à direita (saída), vistos de frente para a máquina: a face com a boca da fornalha, com a faixa azul à esquerda e a laranja à direita. Aceita baú, baú armadilhado e barril.',
    'Clique nela para abrir o menu: converta o combustível da mão (qualquer um que queime), retire o combustível guardado ou instale um upgrade. Agachado, clique nela com um upgrade na mão para instalar, ou com combustível na mão para converter, sem abrir o menu.',
    'Cada 1 de combustível funde 1 item, em qualquer velocidade. Aceita todos os combustíveis do jogo (carvão vale 8, bloco de carvão 80, balde de lava 100, madeira e derivados, barcos, bambu...). Sem upgrade ela já funde 3x mais rápido que uma fornalha comum.',
    'Retirar combustível devolve Combustível Concentrado (16 cada), que só ela aceita de volta: nada se perde e ninguém troca madeira por carvão. Ele não tem craft.',
    'Upgrades (cada um leva o anterior no meio): ferro reforçado com obsidiana 4,5x, ouro com blaze 8x, diamante com redstone 12x.',
    'Funde o que está na tabela do mod (minérios, comida, areia, pedra, troncos...). Só trabalha com o chunk carregado (alguém por perto ou um Fizzi Chunk Loader). Não gera XP.',
  ],
  addon: true,
  ready: true,
  options: [],
  build: (values: ModValues) => buildIndustrial(values),
};
