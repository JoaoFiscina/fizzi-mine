// Mod "Fizzi Carrinho a Vapor": vagoneta com motor a carvão, mais rápida que a normal, com até 3 caldeiras.
// 1 carvão rende 150 blocos com o motor ligado; cada caldeira acelera e tira 10 blocos desse rendimento.
// Pacote de comportamento (entidade, itens, receitas, script) + pacote de recursos (visual e ícones).
// O código do jogo fica em mods/carrinho/scripts/main.js.

import { strToU8 } from 'fflate';
import mainJs from '../../mods/carrinho/scripts/main.js?raw';
import { VERSOES, json, packVersion, setConst, stamp, type ModDef, type ModValues, type PackOut } from './packs';
import { encodePng, pixelArt } from './png';

const BP_UUID = '36b98279-24a5-4b36-b70a-53f61ace95dc';
const BP_DATA_UUID = '10de5438-ffe2-46a7-8154-7d5ae3187116';
const BP_SCRIPT_UUID = 'e40e4764-0518-48f3-b70f-e16c7e7c9c3d';
const RP_UUID = 'f4882791-6c52-42d8-9d12-ff7d025776ae';
const RP_MODULE_UUID = '89cb1c5d-8ed4-4c1e-a483-51e348e1826c';

const ENTIDADE = 'fizzi:vagoneta_vapor';
const ITEM = 'fizzi:carrinho_vapor';
const CALDEIRA = 'fizzi:caldeira';
/** Velocidade máxima no trilho (blocos por tick) com 0 a 3 caldeiras; a vagoneta normal é 0,4. Igual ao script. */
export const VELOCIDADES = [0.6, 0.8, 1.0, 1.2];

type Cor = [number, number, number, number?];
const CORES: Record<string, Cor> = {
  '.': [0, 0, 0, 0],
  k: [40, 40, 46],
  d: [80, 80, 88],
  m: [130, 130, 138],
  l: [190, 190, 196],
  o: [220, 120, 30],
  y: [255, 200, 60],
  g: [210, 170, 40],
  c: [24, 24, 24],
  w: [210, 210, 210],
};

/** Ícone do carrinho: vagoneta com chaminé soltando fumaça. */
export function iconeCarrinho(): Uint8Array {
  return pixelArt(
    [
      '..........ww....',
      '.........w..w...',
      '..........ww....',
      '..........kk....',
      '..........kk....',
      '.kkkkkkkkkkkkkk.',
      '.kmmmmmmmmmmmmk.',
      '.kmddddddddddmk.',
      '.kmdooyyyyoodmk.',
      '.kmddddddddddmk.',
      '.kmmmmmmmmmmmmk.',
      '..kkkkkkkkkkkk..',
      '..kcck....kcck..',
      '..kcck....kcck..',
      '...kk......kk...',
      '................',
    ],
    CORES,
  );
}

/** Ícone da caldeira: tanque de ferro com faixas de ouro e fogo embaixo. */
export function iconeCaldeira(): Uint8Array {
  return pixelArt(
    [
      '................',
      '.......kk.......',
      '.....kkllkk.....',
      '....kllmmllk....',
      '...kgggggggggk..',
      '...klmmmmmmmlk..',
      '...klmmmmmmmlk..',
      '...kgggggggggk..',
      '...klmmmmmmmlk..',
      '...klmmmmmmmlk..',
      '...kgggggggggk..',
      '....kkkkkkkkk...',
      '....kcoyoycok...',
      '....kcyoyoyck...',
      '.....kkkkkkk....',
      '................',
    ],
    CORES,
  );
}

/**
 * Modelo: o mesmo da vagoneta do jogo (geometry.minecart, desenhado 18,5 px acima do chão e trazido para o trilho pela
 * animação de movimento do jogo), mais uma chaminé na frente.
 */
export function modeloVagoneta() {
  const parede = (name: string, pivot: number[], rotation: number[] | undefined, origin: number[]) => ({
    name,
    pivot,
    ...(rotation ? { rotation } : {}),
    cubes: [{ origin, size: [16, 8, 2], uv: [0, 0] }],
    parent: 'root',
  });
  return {
    format_version: '1.12.0',
    'minecraft:geometry': [
      {
        description: { identifier: 'geometry.fizzi_vagoneta_vapor', texture_width: 64, texture_height: 32 },
        bones: [
          { name: 'root', pivot: [0, 24, 0] },
          { name: 'bottom', pivot: [0, 20, 0], rotation: [90, 0, 0], cubes: [{ origin: [-10, 12, -1], size: [20, 16, 2], uv: [0, 10] }], parent: 'root' },
          parede('back', [-9, 20, 0], [0, 270, 0], [-17, 21, -1]),
          parede('front', [9, 20, 0], [0, 90, 0], [1, 21, -1]),
          parede('right', [0, 20, -7], [0, 180, 0], [-8, 21, -8]),
          parede('left', [0, 20, 7], undefined, [-8, 21, 6]),
          { name: 'chamine', pivot: [6, 21, 0], cubes: [{ origin: [4, 21, -2], size: [4, 16, 4], uv: [44, 10] }], parent: 'root' },
        ],
      },
    ],
  };
}

/** Textura da vagoneta (64×32) no molde do modelo: paredes de chapa com faixa laranja, fundo escuro e chaminé. */
export function texturaVagoneta(): Uint8Array {
  const w = 64, h = 32;
  const px = new Uint8Array(w * h * 4); // o que não é usado fica transparente
  const pinta = (x0: number, y0: number, x1: number, y1: number, cor: (x: number, y: number) => Cor) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const c = cor(x, y);
      px.set([c[0], c[1], c[2], 255], (y * w + x) * 4);
    }
  };
  // paredes (16×8×2, molde em 0,0): borda de cima clara, faixa laranja no meio, rebites
  pinta(0, 0, 36, 10, (x, y) => {
    if (y < 2 || y === 2) return [120, 120, 128];
    if (y === 9) return [34, 34, 40];
    if (y === 5 || y === 6) return [205, 112, 30];
    if ((y === 3 || y === 8) && x % 4 === 1) return [175, 175, 182];
    return [64, 64, 72];
  });
  // fundo (20×16×2, molde em 0,10): chapa escura com emendas
  pinta(0, 10, 44, 28, (x, y) => (y % 4 === 0 || x % 10 === 0 ? [36, 36, 40] : [50, 50, 56]));
  // chaminé (4×16×4, molde em 44,10): ferro escuro com duas faixas laranja e boca preta
  pinta(44, 10, 60, 30, (x, y) => {
    if (y < 14) return x >= 48 && x < 52 ? [15, 15, 15] : [80, 80, 86];
    if (y === 15 || y === 22) return [205, 112, 30];
    return [42, 42, 48];
  });
  return encodePng(w, h, px);
}

// ---------- pacotes ----------

const OPCOES = ['BLOCOS_POR_CARVAO'];

export function buildCarrinho(values: ModValues): PackOut[] {
  const now = new Date();
  const version = packVersion(VERSOES.carrinho, now);
  const st = stamp(VERSOES.carrinho);

  let main = mainJs;
  for (const k of OPCOES) main = setConst(main, k, values[k]);

  const grupos = Object.fromEntries(VELOCIDADES.map((v, n) => [`fizzi:nivel_${n}`, { 'minecraft:rail_movement': { max_speed: v } }]));
  const eventos = Object.fromEntries(
    VELOCIDADES.map((_, n) => [
      `fizzi:nivel_${n}`,
      { remove: { component_groups: VELOCIDADES.map((__, k) => `fizzi:nivel_${k}`).filter((g) => g !== `fizzi:nivel_${n}`) }, add: { component_groups: [`fizzi:nivel_${n}`] } },
    ]),
  );

  const bp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Carrinho a Vapor ${st.label}`, description: `Vagoneta com motor a carvão e caldeiras de velocidade. Feito no FIZZI MINE. Versão ${st.num}.`, uuid: BP_UUID, version, min_engine_version: [1, 21, 90] },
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
    // anda nos trilhos como a vagoneta do jogo (mesmo motor por dentro), só que com velocidade máxima maior
    'entities/vagoneta_vapor.json': json({
      format_version: '1.21.40',
      'minecraft:entity': {
        description: { identifier: ENTIDADE, is_spawnable: false, is_summonable: true, runtime_identifier: 'minecraft:minecart' },
        component_groups: grupos,
        components: {
          'minecraft:type_family': { family: ['minecart', 'inanimate'] },
          'minecraft:collision_box': { width: 0.98, height: 0.7 },
          'minecraft:rideable': {
            seat_count: 1,
            family_types: ['player'],
            interact_text: 'action.interact.ride.minecart',
            pull_in_entities: false,
            seats: { position: [0, -0.2, 0] },
          },
          'minecraft:physics': {},
          'minecraft:pushable': { is_pushable: true, is_pushable_by_piston: true },
          'minecraft:is_stackable': {},
        },
        events: { ...eventos, 'minecraft:entity_spawned': { add: { component_groups: ['fizzi:nivel_0'] } } },
      },
    }),
    'items/carrinho_vapor.json': json({
      format_version: '1.21.40',
      'minecraft:item': {
        description: { identifier: ITEM, menu_category: { category: 'items' } },
        components: { 'minecraft:icon': 'fizzi_carrinho_vapor', 'minecraft:max_stack_size': 1, 'minecraft:display_name': { value: 'Carrinho a vapor' } },
      },
    }),
    'items/caldeira.json': json({
      format_version: '1.21.40',
      'minecraft:item': {
        description: { identifier: CALDEIRA, menu_category: { category: 'items' } },
        components: { 'minecraft:icon': 'fizzi_caldeira', 'minecraft:max_stack_size': 16, 'minecraft:display_name': { value: 'Caldeira (velocidade do carrinho)' } },
      },
    }),
    // vagoneta no meio, fornalha em cima, balde de água embaixo, ferro nos lados
    'recipes/carrinho_vapor.json': json({
      format_version: '1.20.10',
      'minecraft:recipe_shaped': {
        description: { identifier: ITEM },
        tags: ['crafting_table'],
        pattern: ['IFI', 'IMI', 'IWI'],
        key: {
          I: { item: 'minecraft:iron_ingot' },
          F: { item: 'minecraft:furnace' },
          M: { item: 'minecraft:minecart' },
          W: { item: 'minecraft:water_bucket' },
        },
        unlock: [{ item: 'minecraft:minecart' }],
        result: { item: ITEM },
      },
    }),
    // ferro nos cantos, ouro nos lados, carvão no meio
    'recipes/caldeira.json': json({
      format_version: '1.20.10',
      'minecraft:recipe_shaped': {
        description: { identifier: CALDEIRA },
        tags: ['crafting_table'],
        pattern: ['IGI', 'GCG', 'IGI'],
        key: { I: { item: 'minecraft:iron_ingot' }, G: { item: 'minecraft:gold_ingot' }, C: { item: 'minecraft:coal' } },
        unlock: [{ item: ITEM }],
        result: { item: CALDEIRA },
      },
    }),
  };

  const lang = `item.${ITEM}=Carrinho a vapor\nitem.${CALDEIRA}=Caldeira (velocidade do carrinho)\nentity.${ENTIDADE}.name=Carrinho a vapor\n`;
  const rp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Carrinho a Vapor (recursos) ${st.label}`, description: `Visual do Carrinho a vapor e da Caldeira. Versão ${st.num}.`, uuid: RP_UUID, version, min_engine_version: [1, 21, 90] },
      modules: [{ type: 'resources', uuid: RP_MODULE_UUID, version }],
    }),
    // igual à vagoneta do jogo: a animação "move" desce o modelo até o trilho e inclina nas rampas
    'entity/vagoneta_vapor.entity.json': json({
      format_version: '1.10.0',
      'minecraft:client_entity': {
        description: {
          identifier: ENTIDADE,
          materials: { default: 'minecart' },
          textures: { default: 'textures/entity/fizzi_vagoneta_vapor' },
          geometry: { default: 'geometry.fizzi_vagoneta_vapor' },
          scripts: {
            pre_animation: ['variable.hurt = query.hurt_time - query.frame_alpha;'],
            animate: ['move'],
            should_update_effects_offscreen: '1.0',
            should_update_bones_and_effects_offscreen: '1.0',
          },
          animations: { move: 'animation.minecart.move.v1.0' },
          render_controllers: ['controller.render.minecart'],
        },
      },
    }),
    'models/entity/fizzi_vagoneta_vapor.geo.json': json(modeloVagoneta()),
    'textures/entity/fizzi_vagoneta_vapor.png': texturaVagoneta(),
    'textures/item_texture.json': json({
      resource_pack_name: 'fizzi_carrinho',
      texture_name: 'atlas.items',
      texture_data: {
        fizzi_carrinho_vapor: { textures: 'textures/items/fizzi_carrinho_vapor' },
        fizzi_caldeira: { textures: 'textures/items/fizzi_caldeira' },
      },
    }),
    'textures/items/fizzi_carrinho_vapor.png': iconeCarrinho(),
    'textures/items/fizzi_caldeira.png': iconeCaldeira(),
    'texts/languages.json': json(['pt_BR', 'en_US']),
    'texts/pt_BR.lang': strToU8(lang),
    'texts/en_US.lang': strToU8(lang),
  };

  return [
    { name: `FizziCarrinho_${st.file}.mcpack`, files: bp },
    { name: `FizziCarrinho_Recursos_${st.file}.mcpack`, files: rp },
  ];
}

export const carrinho: ModDef = {
  id: 'carrinho',
  icon: '🚂',
  name: 'Fizzi Carrinho a Vapor',
  description: 'Vagoneta com motor a carvão: anda sem trilho energizado, mais rápida que a normal, e você vai dentro.',
  features: [
    'Craft: vagoneta no meio, fornalha em cima, balde de água embaixo e 6 barras de ferro nos lados.',
    'Clique num trilho para colocar. Com carvão na mão, clique nele para abastecer (cabem 64); com a mão vazia, entre.',
    'Dentro: para a frente acelera na direção que você olha, para trás freia. Nas curvas ele segura a velocidade para não sair do trilho.',
    'Caldeira (até 3): ferro nos cantos, ouro nos lados e carvão no meio. Velocidade 1,5× a vagoneta normal, e 2×, 2,5× e 3× com 1, 2 e 3 caldeiras.',
    'Gasto: 1 carvão a cada 150 blocos com o motor ligado; cada caldeira tira 10 blocos (140, 130, 120). Parado ou descendo no embalo não gasta.',
    'Bata no carrinho para pegar de volta: ele volta com as caldeiras e o carvão que tinha.',
  ],
  addon: true,
  ready: true,
  options: [{ key: 'BLOCOS_POR_CARVAO', label: 'Blocos que 1 carvão rende, sem caldeiras', type: 'number', default: 150, min: 30, max: 600 }],
  build: (values: ModValues) => buildCarrinho(values),
};
