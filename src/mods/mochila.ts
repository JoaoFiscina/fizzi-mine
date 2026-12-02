// Mod "Fizzi Mochila": mochilas de couro (3), ferro (6), ouro (9) e diamante (12 espaços).
// Craft: 8 do material em volta + baú (couro) ou a mochila anterior (melhoria, leva os itens junto).
// Pacote de comportamento (itens, receitas, bolsas com inventário, script) + pacote de recursos (texturas).
// O código do jogo fica em mods/mochila/scripts/main.js.

import { strToU8 } from 'fflate';
import mainJs from '../../mods/mochila/scripts/main.js?raw';
import { VERSOES, json, packVersion, setConst, stamp, type ModDef, type ModValues, type PackOut } from './packs';
import { encodePng, pixelArt } from './png';

const BP_UUID = 'a3fa0644-4594-45b5-993e-241e8d747800';
const BP_DATA_UUID = '5de6bf4f-76d6-48ba-ac4f-1f232f18eba0';
const BP_SCRIPT_UUID = '8f549cab-62a7-4617-9fa5-f74f643d0af0';
const RP_UUID = '61567e11-da85-490a-9ef4-297f4235d96f';
const RP_MODULE_UUID = 'd9e09244-9fcd-4e48-8f1c-7845f2389d90';

type RGB = [number, number, number];
interface Nivel {
  key: 'couro' | 'ferro' | 'ouro' | 'diamante';
  nome: string;
  /** Material em volta no craft. */
  material: string;
  /** Opção do site com o número de espaços. */
  opcao: string;
  padrao: number;
  cor: { m: RGB; l: RGB; d: RGB; o: RGB; b: RGB };
}

export const NIVEIS: Nivel[] = [
  { key: 'couro', nome: 'Mochila de couro', material: 'minecraft:leather', opcao: 'ESPACOS_COURO', padrao: 3, cor: { m: [139, 90, 43], l: [172, 117, 62], d: [100, 62, 28], o: [52, 30, 12], b: [205, 172, 82] } },
  { key: 'ferro', nome: 'Mochila de ferro', material: 'minecraft:iron_ingot', opcao: 'ESPACOS_FERRO', padrao: 6, cor: { m: [184, 184, 184], l: [226, 226, 226], d: [128, 128, 128], o: [58, 58, 58], b: [120, 78, 40] } },
  { key: 'ouro', nome: 'Mochila de ouro', material: 'minecraft:gold_ingot', opcao: 'ESPACOS_OURO', padrao: 9, cor: { m: [232, 186, 38], l: [255, 228, 100], d: [176, 126, 20], o: [88, 58, 10], b: [255, 252, 214] } },
  { key: 'diamante', nome: 'Mochila de diamante', material: 'minecraft:diamond', opcao: 'ESPACOS_DIAMANTE', padrao: 12, cor: { m: [64, 206, 196], l: [158, 245, 234], d: [28, 138, 132], o: [14, 58, 58], b: [255, 255, 255] } },
];

/** Tamanho da janela (como um baú). Os espaços que a mochila não tem aparecem com cadeado. */
const JANELA = 27;
const BLOQUEADO = 'fizzi:espaco_bloqueado';

const itemId = (n: Nivel) => `fizzi:mochila_${n.key}`;
const bolsaId = (n: Nivel) => `fizzi:bolsa_${n.key}`;

// ---------- texturas ----------

const ICONE = [
  '................',
  '......oooo......',
  '.....o....o.....',
  '...oooooooooo...',
  '..ollllllllllo..',
  '..olmmmmmmmmdo..',
  '..olmmmbbmmmdo..',
  '..oddddddddddo..',
  '..olmmmmmmmmdo..',
  '..olmoooooomdo..',
  '..olmollllomdo..',
  '..olmommmmomdo..',
  '..olmoooooomdo..',
  '..olmmmmmmmmdo..',
  '..oddddddddddo..',
  '...oooooooooo...',
];

/** Ícone do item (16×16). */
export function iconeMochila(n: Nivel): Uint8Array {
  return pixelArt(ICONE, n.cor);
}

/** Ícone do "Espaço bloqueado": cadeado num quadrado escuro (ocupa os espaços que a mochila ainda não tem). */
export function iconeCadeado(): Uint8Array {
  return pixelArt(
    [
      'gggggggggggggggg',
      'g..............g',
      'g..............g',
      'g.....oooo.....g',
      'g....o....o....g',
      'g....o....o....g',
      'g....o....o....g',
      'g...oooooooo...g',
      'g...oyyyyyyo...g',
      'g...oyyooyyo...g',
      'g...oyyooyyo...g',
      'g...oyyyyyyo...g',
      'g...oooooooo...g',
      'g..............g',
      'g..............g',
      'gggggggggggggggg',
    ],
    { g: [70, 70, 70, 200], '.': [30, 30, 30, 150], o: [150, 150, 150], y: [200, 160, 60] },
  );
}

/** Textura da bolsa que aparece no mundo (32×32, UV de caixa da geometria). */
export function texturaBolsa(n: Nivel): Uint8Array {
  const { m, l, d, o, b } = n.cor;
  const px = new Uint8Array(32 * 32 * 4);
  const set = (x: number, y: number, c: RGB) => px.set([c[0], c[1], c[2], 255], (y * 32 + x) * 4);
  const rect = (x0: number, y0: number, w: number, h: number, c: RGB) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) set(x, y, c);
  };
  // corpo 8×10×6 em uv [0,0]: topo/base (y 0..6), lados (y 6..16)
  rect(0, 0, 28, 16, m);
  rect(6, 0, 8, 6, l); // topo
  rect(14, 0, 8, 6, d); // base
  rect(6, 6, 8, 4, l); // aba na frente
  rect(6, 10, 8, 1, d);
  set(9, 8, b);
  set(10, 8, b);
  set(9, 9, b);
  set(10, 9, b);
  for (let x = 0; x < 28; x++) {
    set(x, 6, o);
    set(x, 15, o);
  }
  // bolso 6×4×1 em uv [0,16] e alça 4×2×1 em uv [14,16]
  rect(0, 16, 14, 5, d);
  rect(1, 17, 6, 4, m);
  rect(14, 16, 10, 3, o);
  return encodePng(32, 32, px);
}

// ---------- pacotes ----------

export function buildMochila(values: ModValues): PackOut[] {
  const now = new Date();
  const version = packVersion(VERSOES.mochila, now);
  const st = stamp(VERSOES.mochila);
  const espacos = (n: Nivel) => Math.max(1, Math.min(JANELA, Math.round(Number(values[n.opcao] ?? n.padrao))));

  let main = mainJs;
  for (const k of ['LENTIDAO_NIVEL', 'BLOQUEAR_SHULKER']) main = setConst(main, k, values[k]);
  for (const n of NIVEIS) main = setConst(main, n.opcao, espacos(n));

  const bp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Mochila ${st.label}`, description: `Mochilas de couro, ferro, ouro e diamante. Feito no FIZZI MINE. Versão ${st.num}.`, uuid: BP_UUID, version, min_engine_version: [1, 21, 90] },
      modules: [
        { type: 'data', uuid: BP_DATA_UUID, version },
        { type: 'script', language: 'javascript', uuid: BP_SCRIPT_UUID, version, entry: 'scripts/main.js' },
      ],
      dependencies: [{ module_name: '@minecraft/server', version: '2.0.0' }, { uuid: RP_UUID, version }],
    }),
    'scripts/main.js': strToU8(main),
  };
  const rp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Mochila (recursos) ${st.label}`, description: `Texturas das mochilas. Versão ${st.num}.`, uuid: RP_UUID, version, min_engine_version: [1, 21, 90] },
      modules: [{ type: 'resources', uuid: RP_MODULE_UUID, version }],
    }),
    'textures/item_texture.json': json({
      resource_pack_name: 'fizzi_mochila',
      texture_name: 'atlas.items',
      texture_data: {
        ...Object.fromEntries(NIVEIS.map((n) => [`fizzi_mochila_${n.key}`, { textures: `textures/items/fizzi_mochila_${n.key}` }])),
        fizzi_espaco_bloqueado: { textures: 'textures/items/fizzi_espaco_bloqueado' },
      },
    }),
    'models/entity/fizzi_bolsa.geo.json': json({
      format_version: '1.12.0',
      'minecraft:geometry': [
        {
          description: { identifier: 'geometry.fizzi.bolsa', texture_width: 32, texture_height: 32, visible_bounds_width: 1.5, visible_bounds_height: 1.5, visible_bounds_offset: [0, 0.5, 0] },
          bones: [
            {
              name: 'corpo',
              pivot: [0, 0, 0],
              cubes: [
                { origin: [-4, 0, -3], size: [8, 10, 6], uv: [0, 0] },
                { origin: [-3, 2, -4], size: [6, 4, 1], uv: [0, 16] },
                { origin: [-2, 10, -0.5], size: [4, 2, 1], uv: [14, 16] },
              ],
            },
          ],
        },
      ],
    }),
    'animations/fizzi_bolsa.animation.json': json({
      format_version: '1.8.0',
      animations: { 'animation.fizzi.bolsa.flutuar': { loop: true, bones: { corpo: { position: [0, 'math.sin(q.life_time * 120) * 1.2', 0] } } } },
    }),
    'texts/languages.json': json(['pt_BR', 'en_US']),
    'textures/items/fizzi_espaco_bloqueado.png': iconeCadeado(),
  };
  // item com cadeado: escondido do criativo, não empilha
  bp['items/espaco_bloqueado.json'] = json({
    format_version: '1.21.40',
    'minecraft:item': {
      description: { identifier: BLOQUEADO, menu_category: { category: 'none' } },
      components: { 'minecraft:icon': 'fizzi_espaco_bloqueado', 'minecraft:max_stack_size': 1, 'minecraft:display_name': { value: '§7🔒 Espaço bloqueado' } },
    },
  });
  const lang = NIVEIS.map((n) => `entity.${bolsaId(n)}.name=${n.nome}\nitem.${itemId(n)}=${n.nome}`).join('\n') + `\nitem.${BLOQUEADO}=Espaço bloqueado\n`;
  rp['texts/pt_BR.lang'] = strToU8(lang);
  rp['texts/en_US.lang'] = strToU8(lang);

  NIVEIS.forEach((n, i) => {
    bp[`items/mochila_${n.key}.json`] = json({
      format_version: '1.21.40',
      'minecraft:item': {
        description: { identifier: itemId(n), menu_category: { category: 'equipment' } },
        components: {
          'minecraft:icon': `fizzi_mochila_${n.key}`,
          'minecraft:max_stack_size': 1,
          'minecraft:display_name': { value: n.nome },
        },
      },
    });
    bp[`recipes/mochila_${n.key}.json`] = json({
      format_version: '1.20.10',
      'minecraft:recipe_shaped': {
        description: { identifier: itemId(n) },
        tags: ['crafting_table'],
        pattern: ['MMM', 'MCM', 'MMM'],
        key: { M: { item: n.material }, C: { item: i === 0 ? 'minecraft:chest' : itemId(NIVEIS[i - 1]) } },
        unlock: [{ item: n.material }],
        result: { item: itemId(n) },
      },
    });
    bp[`entities/bolsa_${n.key}.json`] = json({
      format_version: '1.21.40',
      'minecraft:entity': {
        description: { identifier: bolsaId(n), is_spawnable: false, is_summonable: true },
        components: {
          'minecraft:type_family': { family: ['fizzi_bolsa', 'inanimate'] },
          'minecraft:inventory': { container_type: 'minecart_chest', inventory_size: JANELA },
          'minecraft:collision_box': { width: 0.6, height: 0.7 },
          'minecraft:physics': { has_gravity: false, has_collision: false },
          'minecraft:pushable': { is_pushable: false, is_pushable_by_piston: false },
          'minecraft:damage_sensor': { triggers: [{ cause: 'all', deals_damage: 'no' }] },
          'minecraft:knockback_resistance': { value: 1 },
          'minecraft:fire_immune': {},
          'minecraft:persistent': {},
          'minecraft:health': { value: 1, max: 1 },
        },
      },
    });
    rp[`textures/items/fizzi_mochila_${n.key}.png`] = iconeMochila(n);
    rp[`textures/entity/fizzi_bolsa_${n.key}.png`] = texturaBolsa(n);
    rp[`entity/fizzi_bolsa_${n.key}.entity.json`] = json({
      format_version: '1.10.0',
      'minecraft:client_entity': {
        description: {
          identifier: bolsaId(n),
          materials: { default: 'entity_alphatest' },
          textures: { default: `textures/entity/fizzi_bolsa_${n.key}` },
          geometry: { default: 'geometry.fizzi.bolsa' },
          animations: { flutuar: 'animation.fizzi.bolsa.flutuar' },
          scripts: { animate: ['flutuar'] },
          render_controllers: ['controller.render.default'],
        },
      },
    });
  });

  return [
    { name: `FizziMochila_${st.file}.mcpack`, files: bp },
    { name: `FizziMochila_Recursos_${st.file}.mcpack`, files: rp },
  ];
}

export const mochila: ModDef = {
  id: 'mochila',
  icon: '🎒',
  name: 'Fizzi Mochila',
  description: 'Mochilas de couro, ferro, ouro e diamante, com poucos espaços para não ficar roubado.',
  features: [
    'Couro (3 espaços): 8 couros em volta e um baú no meio.',
    'Ferro (6), ouro (9) e diamante (12): 8 do material em volta e a mochila anterior no meio. Os itens passam para a nova.',
    'Botão direito com a mochila: aparece a bolsa na sua frente; toque nela para abrir. Fecha sozinha quando você para de olhar ou se afasta.',
    'Os espaços que a mochila ainda não tem aparecem com cadeado.',
    'Carregar 2 mochilas ou mais dá Lentidão V. Mochila e shulker não entram dentro da mochila.',
  ],
  addon: true,
  ready: true,
  options: [
    { key: 'LENTIDAO_NIVEL', label: 'Lentidão com 2 mochilas ou mais (nível)', type: 'number', default: 5, min: 0, max: 7, help: '0 = sem lentidão; 5 = bem devagar; 7 = quase parado.' },
    { key: 'BLOQUEAR_SHULKER', label: 'Não deixar shulker dentro da mochila', type: 'boolean', default: true },
    ...NIVEIS.map((n) => ({ key: n.opcao, label: `Espaços da ${n.nome.toLowerCase()}`, type: 'number' as const, default: n.padrao, min: 1, max: JANELA })),
  ],
  build: (values: ModValues) => buildMochila(values),
};
