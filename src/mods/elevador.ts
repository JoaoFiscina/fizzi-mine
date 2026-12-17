// Mod "Fizzi Elevador": bloco que leva de um andar a outro. Em cima dele, PULAR sobe até o próximo elevador da coluna
// e AGACHAR desce até o de baixo. Não gasta nada; o equilíbrio é o craft encadeado (Bobina de Ender + Vergalhões).
// Pacote de comportamento (bloco, itens, receitas, script) + pacote de recursos (texturas).
// O código do jogo fica em mods/elevador/scripts/main.js.

import { strToU8 } from 'fflate';
import mainJs from '../../mods/elevador/scripts/main.js?raw';
import { VERSOES, json, packVersion, setConst, stamp, type ModDef, type ModValues, type PackOut } from './packs';
import { pixelArt } from './png';

const BP_UUID = '829d8d48-305b-459e-8803-55a714d82f1a';
const BP_DATA_UUID = 'cef918fd-1ccb-43f9-b6c9-93874f1c48d8';
const BP_SCRIPT_UUID = 'b1603ff8-f5ef-49f0-9932-4dfcddcba4c9';
const RP_UUID = '2d9b7fb7-0ede-4b24-8c10-b0b2cea4917e';
const RP_MODULE_UUID = '308d8da4-0815-4d57-94e7-9a3cbe326cde';

export const BLOCO = 'fizzi:elevador';
export const BOBINA = 'fizzi:bobina_ender';
export const VERGALHAO = 'fizzi:vergalhao';

type Cor = [number, number, number, number?];

const CLARO: Cor = [0, 0, 0, 0];

const grade = (f: (x: number, y: number) => string): string[] =>
  Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => f(x, y)).join(''));

// Paleta "lã com ouro": marfim claro, moldura dourada e uma pérola do Ender verde-água.
const LA_OURO: Record<string, Cor> = {
  a: [244, 238, 224],
  b: [230, 222, 204],
  s: [208, 198, 176],
  t: [190, 178, 154],
  Y: [176, 132, 36],
  y: [236, 196, 70],
  g: [255, 238, 160],
  d: [14, 84, 78],
  p: [28, 134, 116],
  q: [80, 214, 184],
  w: [214, 255, 240],
};

/** Ruído fixo (sempre o mesmo desenho) para a lã não ficar lisa. */
const sorteio = (x: number, y: number) => (Math.imul(x + 11, 73856093) ^ Math.imul(y + 7, 19349663)) >>> 0;

/** Lã: trama de pontos claros e médios, com fiozinhos mais escuros espalhados. */
function la(x: number, y: number): string {
  const r = sorteio(x, y) % 11;
  if (r === 0) return 't';
  if (r < 3) return 's';
  return (x + y) % 2 === 0 ? 'a' : 'b';
}

/** Moldura de ouro de 2 px com um rebite brilhante em cada canto. */
function moldura(x: number, y: number): string | undefined {
  const m = Math.min(x, y, 15 - x, 15 - y);
  if (m === 0) return 'Y';
  if (m === 1) return (x === 1 || x === 14) && (y === 1 || y === 14) ? 'g' : 'y';
  return undefined;
}

/** Pérola do Ender (verde-água com brilho) presa num aro de ouro. */
function perola(x: number, y: number, cx: number, cy: number, r: number): string | undefined {
  const d = Math.hypot(x - cx, y - cy);
  if (d > r + 1.5) return undefined;
  if (d > r + 0.7) return 'y';
  if (d > r) return 'Y';
  const brilho = Math.hypot(x - (cx - r / 3), y - (cy - r / 3));
  if (brilho < r / 3 + 0.4) return 'w';
  if (brilho < r * 0.8) return 'q';
  return d > r * 0.7 ? 'd' : 'p';
}

/** Lado: lã clara com moldura de ouro e uma pérola do Ender no centro. */
export function texturaLado(): Uint8Array {
  return pixelArt(grade((x, y) => moldura(x, y) ?? perola(x, y, 7.5, 7.5, 3.4) ?? la(x, y)), LA_OURO);
}

/** Topo: a pérola um pouco abaixo do centro e uma seta de ouro fina apontando para cima. */
export function texturaTopo(): Uint8Array {
  const seta = new Set(['7,3', '8,3', '6,4', '9,4', '5,5', '10,5']);
  return pixelArt(grade((x, y) => (seta.has(`${x},${y}`) ? 'y' : (moldura(x, y) ?? perola(x, y, 7.5, 9.5, 2.9) ?? la(x, y)))), LA_OURO);
}

/** Base: só a lã com a moldura de ouro. */
export function texturaBaixo(): Uint8Array {
  return pixelArt(grade((x, y) => moldura(x, y) ?? la(x, y)), LA_OURO);
}

/** Bobina de Ender: fio de ouro enrolado em volta de uma pérola do Ender. */
export function iconeBobina(): Uint8Array {
  return pixelArt(
    grade((x, y) => {
      const dx = x - 7.5;
      const dy = y - 7.5;
      const d = Math.hypot(dx, dy);
      if (d > 6.9) return '.';
      if (d > 6.1) return 'k';
      if (d > 4.7) {
        // anel de fio: faixas claras e escuras alternando em volta
        const faixa = Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * 12);
        return faixa % 2 ? 'Y' : 'y';
      }
      if (d > 4.1) return 'k';
      const brilho = Math.hypot(x - 6, y - 6);
      if (brilho < 1.2) return 'w';
      if (brilho < 2.6) return 'q';
      return brilho < 4.4 ? 'p' : 'd';
    }),
    { '.': CLARO, k: [30, 24, 10], y: [240, 200, 70], Y: [176, 132, 36], w: [200, 255, 235], q: [70, 205, 175], p: [20, 120, 105], d: [10, 64, 60] },
  );
}

/** Vergalhão: barra de ferro na diagonal, com os nervos de uma barra de construção. */
export function iconeVergalhao(): Uint8Array {
  return pixelArt(
    grade((x, y) => {
      const t = x + y; // atravessa a barra
      const u = x - y; // ao longo da barra
      if (Math.abs(u) > 11 || t < 13 || t > 17) return '.';
      if (Math.abs(u) === 11 || t === 13 || t === 17) return 'k';
      if ((u + 16) % 4 === 0) return 'n';
      return t === 15 ? 'l' : 'b';
    }),
    { '.': CLARO, k: [30, 32, 38], n: [58, 62, 72], b: [112, 118, 132], l: [196, 202, 214] },
  );
}

// ---------- receitas ----------

const mc = (id: string) => ({ item: `minecraft:${id}` });

type Receita = { id: string; quantidade: number; pattern: string[]; key: Record<string, { item: string } | { tag: string }>; unlock: string };

/**
 * Craft encadeado, para o elevador não sair barato: 8 ouros em volta de 1 pérola dão uma Bobina de Ender; 3 ferros em
 * linha dão um Vergalhão; 4 vergalhões + 1 bobina + 4 lãs dão 2 elevadores (uma ligação entre dois andares).
 */
export function receitas(): Receita[] {
  return [
    { id: BOBINA, quantidade: 1, pattern: ['OOO', 'OPO', 'OOO'], key: { O: mc('gold_ingot'), P: mc('ender_pearl') }, unlock: 'minecraft:ender_pearl' },
    { id: VERGALHAO, quantidade: 1, pattern: ['III'], key: { I: mc('iron_ingot') }, unlock: 'minecraft:iron_ingot' },
    { id: BLOCO, quantidade: 2, pattern: ['LVL', 'VBV', 'LVL'], key: { L: { tag: 'minecraft:wool' }, V: { item: VERGALHAO }, B: { item: BOBINA } }, unlock: BOBINA },
  ];
}

// ---------- pacotes ----------

const item = (id: string, nome: string, icone: string) =>
  json({
    format_version: '1.21.60',
    'minecraft:item': {
      description: { identifier: id, menu_category: { category: 'items' } },
      components: { 'minecraft:icon': icone, 'minecraft:display_name': { value: nome }, 'minecraft:max_stack_size': 64 },
    },
  });

/** Cubo inteiro (a conta do script depende disso). */
export function blocoJson() {
  return {
    format_version: '1.21.80',
    'minecraft:block': {
      description: { identifier: BLOCO, menu_category: { category: 'items' } },
      components: {
        'minecraft:destructible_by_mining': { seconds_to_destroy: 3 },
        'minecraft:destructible_by_explosion': { explosion_resistance: 30 },
        'minecraft:map_color': '#8c93a3',
        // desde o 1.21.80, quem usa material_instances precisa dizer a geometria também
        'minecraft:geometry': 'minecraft:geometry.full_block',
        'minecraft:material_instances': {
          '*': { texture: 'fizzi_elevador_lado', render_method: 'opaque' },
          up: { texture: 'fizzi_elevador_topo', render_method: 'opaque' },
          down: { texture: 'fizzi_elevador_baixo', render_method: 'opaque' },
        },
      },
    },
  };
}

const OPCOES = ['ALCANCE', 'COOLDOWN'];

export function buildElevador(values: ModValues): PackOut[] {
  const now = new Date();
  const version = packVersion(VERSOES.elevador, now);
  const st = stamp(VERSOES.elevador);

  let main = mainJs;
  for (const k of OPCOES) main = setConst(main, k, values[k]);

  const bp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Elevador ${st.label}`, description: `Pule em cima do elevador para subir e agache para descer. Feito no FIZZI MINE. Versão ${st.num}.`, uuid: BP_UUID, version, min_engine_version: [1, 21, 90] },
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
    'blocks/elevador.json': json(blocoJson()),
    'items/bobina_ender.json': item(BOBINA, 'Bobina de Ender', 'fizzi_bobina_ender'),
    'items/vergalhao.json': item(VERGALHAO, 'Vergalhão', 'fizzi_vergalhao'),
  };
  for (const r of receitas())
    bp[`recipes/${r.id.replace('fizzi:', '')}.json`] = json({
      format_version: '1.20.10',
      'minecraft:recipe_shaped': {
        description: { identifier: r.id },
        tags: ['crafting_table'],
        pattern: r.pattern,
        key: r.key,
        unlock: [{ item: r.unlock }],
        result: { item: r.id, count: r.quantidade },
      },
    });

  const lang = `tile.${BLOCO}.name=Elevador\nitem.${BOBINA}=Bobina de Ender\nitem.${VERGALHAO}=Vergalhão\n`;
  const rp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Elevador (recursos) ${st.label}`, description: `Texturas do Elevador, da Bobina de Ender e do Vergalhão. Versão ${st.num}.`, uuid: RP_UUID, version, min_engine_version: [1, 21, 90] },
      modules: [{ type: 'resources', uuid: RP_MODULE_UUID, version }],
    }),
    'blocks.json': json({ format_version: '1.21.40', [BLOCO]: { sound: 'metal' } }),
    'textures/terrain_texture.json': json({
      resource_pack_name: 'fizzi_elevador',
      texture_name: 'atlas.terrain',
      texture_data: Object.fromEntries(['lado', 'topo', 'baixo'].map((n) => [`fizzi_elevador_${n}`, { textures: `textures/blocks/fizzi_elevador_${n}` }])),
    }),
    'textures/item_texture.json': json({
      resource_pack_name: 'fizzi_elevador',
      texture_name: 'atlas.items',
      texture_data: Object.fromEntries(['bobina_ender', 'vergalhao'].map((n) => [`fizzi_${n}`, { textures: `textures/items/fizzi_${n}` }])),
    }),
    'textures/blocks/fizzi_elevador_lado.png': texturaLado(),
    'textures/blocks/fizzi_elevador_topo.png': texturaTopo(),
    'textures/blocks/fizzi_elevador_baixo.png': texturaBaixo(),
    'textures/items/fizzi_bobina_ender.png': iconeBobina(),
    'textures/items/fizzi_vergalhao.png': iconeVergalhao(),
    'texts/languages.json': json(['pt_BR', 'en_US']),
    'texts/pt_BR.lang': strToU8(lang),
    'texts/en_US.lang': strToU8(lang),
  };

  return [
    { name: `FizziElevador_${st.file}.mcpack`, files: bp },
    { name: `FizziElevador_Recursos_${st.file}.mcpack`, files: rp },
  ];
}

export const elevador: ModDef = {
  id: 'elevador',
  icon: '🛗',
  name: 'Fizzi Elevador',
  description: 'Blocos de elevador que você empilha em andares: pule em cima para subir e agache para descer até o próximo elevador.',
  features: [
    'Crafts encadeados: Bobina de Ender (8 barras de ouro em volta de 1 pérola do Ender), Vergalhão (3 barras de ferro em linha) e Elevador (4 vergalhões + 1 bobina + 4 lãs de qualquer cor, rende 2).',
    'Fique em cima de um elevador: pule para subir até o próximo elevador acima, agache para descer até o de baixo.',
    'Empilhe quantos quiser na mesma coluna, com a distância que quiser entre eles. Se o elevador de destino estiver tampado (menos de 2 blocos livres em cima), ele pula para o seguinte.',
    'Chega sem dano de queda e sem gastar nada; o equilíbrio é o craft. Só liga andares na mesma coluna (mesmo X e Z), dentro do alcance.',
    'A Quarry não cava o elevador.',
  ],
  addon: true,
  ready: true,
  options: [
    { key: 'ALCANCE', label: 'Alcance máximo entre andares (blocos)', type: 'number', default: 64, min: 8, max: 128 },
    { key: 'COOLDOWN', label: 'Espera entre viagens (ticks; 20 = 1 segundo)', type: 'number', default: 10, min: 5, max: 40 },
  ],
  build: (values: ModValues) => buildElevador(values),
};
