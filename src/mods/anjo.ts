// Mod "Fizzi Anjo de Pedra": estátua guardiã (nome e visual próprios) que só se mexe quando ninguém está olhando.
// Não morre: o único jeito de acabar com ela é achar e quebrar o Altar do Anjo, que fica até DISTANCIA blocos longe.
// Pacote de comportamento (entidade, bloco, receita, script) + pacote de recursos (modelo, poses, texturas).
// O código do jogo fica em mods/anjo/scripts/main.js.

import { strToU8 } from 'fflate';
import mainJs from '../../mods/anjo/scripts/main.js?raw';
import { VERSOES, json, packVersion, setConst, stamp, type ModDef, type ModValues, type PackOut } from './packs';
import { encodePng, pixelArt } from './png';

const BP_UUID = '474ea6f6-0b4e-4596-8fc1-3547e81fac24';
const BP_DATA_UUID = 'b9680ac6-8386-4d8f-a72b-1b56fdd32c0c';
const BP_SCRIPT_UUID = '55edd42f-e362-4376-917d-292205f7518b';
const RP_UUID = '6c8e6a63-04f3-4408-9dbb-2d0dd480a991';
const RP_MODULE_UUID = 'ef5b098d-691d-4e2e-8492-d85e53dd4db9';

export const ANJO = 'fizzi:anjo_pedra';
export const ALTAR = 'fizzi:altar_anjo';

type Cor = [number, number, number, number?];

// ---------- textura do anjo (64×64, pintada por região de UV) ----------

/** Ruído fixo (sempre o mesmo desenho). */
const ruido = (x: number, y: number) => {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = ((h ^ (h >>> 13)) * 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const pedra = (x: number, y: number, claro = 0): Cor => {
  const n = ruido(x, y);
  const g = 134 + claro + Math.round((n - 0.5) * 16);
  if (n > 0.985) return [g - 52, g - 52, g - 50]; // rachadura
  return [g, g, g + 4];
};

type Face = 'cima' | 'baixo' | 'lado' | 'frente' | 'lado2' | 'costas';
/** Pinta as 6 faces de um cubo no layout de UV de caixa do Bedrock. */
function caixa(px: Uint8Array, W: number, uv: [number, number], [w, h, d]: [number, number, number], pinta: (f: Face, x: number, y: number, fw: number, fh: number, gx: number, gy: number) => Cor) {
  const [u, v] = uv;
  const faces: [Face, number, number, number, number][] = [
    ['cima', u + d, v, w, d],
    ['baixo', u + d + w, v, w, d],
    ['lado', u, v + d, d, h],
    ['frente', u + d, v + d, w, h],
    ['lado2', u + d + w, v + d, d, h],
    ['costas', u + 2 * d + w, v + d, w, h],
  ];
  for (const [f, fx, fy, fw, fh] of faces)
    for (let y = 0; y < fh; y++)
      for (let x = 0; x < fw; x++) {
        const c = pinta(f, x, y, fw, fh, fx + x, fy + y);
        px.set([c[0], c[1], c[2], c[3] ?? 255], ((fy + y) * W + fx + x) * 4);
      }
}
const escurece = (c: Cor, n: number): Cor => [c[0] - n, c[1] - n, c[2] - n];

export const UV = {
  cabeca: { uv: [0, 0] as [number, number], tam: [8, 8, 8] as [number, number, number] },
  torso: { uv: [16, 16] as [number, number], tam: [8, 12, 4] as [number, number, number] },
  braco: { uv: [40, 16] as [number, number], tam: [3, 12, 4] as [number, number, number] },
  saia: { uv: [0, 32] as [number, number], tam: [10, 12, 6] as [number, number, number] },
  asa: { uv: [34, 34] as [number, number], tam: [10, 10, 1] as [number, number, number] },
  ponta: { uv: [34, 46] as [number, number], tam: [6, 8, 1] as [number, number, number] },
};

/** grito = rosto da pose de ataque: olhos vazados e boca aberta. */
export function texturaAnjo(grito = false): Uint8Array {
  const W = 64;
  const px = new Uint8Array(W * W * 4);

  // cabeça: rosto sereno de olhos fechados, cabelo ondulado
  caixa(px, W, UV.cabeca.uv, UV.cabeca.tam, (f, x, y, _w, _h, gx, gy) => {
    const base = pedra(gx, gy, 6);
    const cabelo = escurece(pedra(gx, gy), 34 + (((x + y) % 3) === 0 ? 12 : 0));
    if (f === 'cima' || f === 'costas') return cabelo;
    if (f === 'lado' || f === 'lado2') return y < 3 || (f === 'lado' ? x < 4 : x > 3) ? cabelo : base;
    if (f === 'frente' && grito) {
      if (y < 2) return cabelo;
      if (y === 2 && (x === 2 || x === 5)) return escurece(base, 46); // sobrancelhas franzidas
      if ((y === 3 || y === 4) && (x === 1 || x === 2 || x === 5 || x === 6)) return [24, 22, 26]; // olhos vazados
      if (y === 5 && (x === 3 || x === 4)) return escurece(base, 24);
      if (y === 6 && x >= 2 && x <= 5) return x === 2 || x === 5 ? pedra(gx, gy, 18) : [30, 26, 28]; // boca aberta e presas
      if (y === 7 && x >= 3 && x <= 4) return [30, 26, 28];
      if (x === 0 || x === 7) return cabelo;
      if (ruido(gx * 3, gy) > 0.8) return escurece(base, 30); // mais rachado
      return base;
    }
    if (f === 'frente') {
      if (y < 2) return cabelo; // franja
      if (y === 2 && (x === 1 || x === 2 || x === 5 || x === 6)) return escurece(base, 40); // sobrancelhas
      if (y === 3 && (x === 1 || x === 2 || x === 5 || x === 6)) return escurece(base, 78); // olhos fechados
      if ((y === 4 || y === 5) && (x === 3 || x === 4)) return escurece(base, y === 5 ? 22 : -14); // nariz
      if (y === 6 && (x === 3 || x === 4)) return escurece(base, 56); // boca
      if (x === 0 || x === 7) return cabelo;
    }
    return base;
  });

  // torso: túnica com gola em V e dobras
  caixa(px, W, UV.torso.uv, UV.torso.tam, (f, x, y, w, _h, gx, gy) => {
    const base = pedra(gx, gy, 2);
    if (f === 'frente') {
      const meio = (w - 1) / 2;
      if (y < 4 && Math.abs(x - meio) <= 2.5 - y * 0.6 && Math.abs(x - meio) >= 1.5 - y * 0.6) return escurece(base, 30); // gola
      if (y === 8) return escurece(base, 24); // cinto
      if (y > 8 && x % 3 === 1) return escurece(base, 14);
    }
    if (f === 'costas' && x % 3 === 0) return escurece(base, 10);
    return base;
  });

  // braços: manga com dobras e mãos mais claras
  caixa(px, W, UV.braco.uv, UV.braco.tam, (f, _x, y, _w, h, gx, gy) => {
    const base = pedra(gx, gy);
    if (f === 'baixo' || (f !== 'cima' && y >= h - 3)) return pedra(gx, gy, 14); // mãos
    if (y === h - 4) return escurece(base, 26); // punho da manga
    if (y % 4 === 1) return escurece(base, 10);
    return base;
  });

  // saia: dobras longas e musgo na barra
  caixa(px, W, UV.saia.uv, UV.saia.tam, (f, x, y, _w, h, gx, gy) => {
    const base = pedra(gx, gy, -4);
    if (f !== 'cima' && f !== 'baixo') {
      if (y >= h - 2 && ruido(gx, gy) > 0.45) return [70 + Math.round(ruido(gy, gx) * 20), 104, 62]; // musgo
      if (x % 3 === 1) return escurece(base, 16);
    }
    return base;
  });

  // asas: fileiras de penas em cima, penas longas na ponta
  caixa(px, W, UV.asa.uv, UV.asa.tam, (f, x, y, _w, _h, gx, gy) => {
    const base = pedra(gx, gy, 10);
    if (f === 'frente' || f === 'costas') {
      if (y % 3 === 2) return escurece(base, 24);
      if ((x + Math.floor(y / 3)) % 3 === 0) return escurece(base, 10);
    }
    return base;
  });
  caixa(px, W, UV.ponta.uv, UV.ponta.tam, (f, x, y, _w, h, gx, gy) => {
    const base = pedra(gx, gy, 6);
    if (f === 'frente' || f === 'costas') {
      if (x % 2 === 1) return escurece(base, 22);
      if (y >= h - 2) return escurece(base, 14);
    }
    return base;
  });

  return encodePng(W, W, px);
}

// ---------- modelo e poses ----------

export function modeloAnjo() {
  const c = (origin: number[], k: keyof typeof UV, mirror = false) => ({ origin, size: UV[k].tam, uv: UV[k].uv, ...(mirror ? { mirror: true } : {}) });
  return {
    format_version: '1.12.0',
    'minecraft:geometry': [
      {
        description: { identifier: 'geometry.fizzi_anjo', texture_width: 64, texture_height: 64, visible_bounds_width: 3, visible_bounds_height: 3.5, visible_bounds_offset: [0, 1.25, 0] },
        bones: [
          { name: 'raiz', pivot: [0, 0, 0] },
          { name: 'corpo', parent: 'raiz', pivot: [0, 12, 0], cubes: [c([-5, 0, -3], 'saia'), c([-4, 12, -2], 'torso')] },
          { name: 'cabeca', parent: 'corpo', pivot: [0, 24, 0], cubes: [c([-4, 24, -4], 'cabeca')] },
          { name: 'braco_d', parent: 'corpo', pivot: [-5.5, 22, 0], cubes: [c([-7, 12, -2], 'braco')] },
          { name: 'braco_e', parent: 'corpo', pivot: [5.5, 22, 0], cubes: [c([4, 12, -2], 'braco', true)] },
          // asas fechadas nas costas, um pouco abertas para trás
          { name: 'asa_d', parent: 'corpo', pivot: [-2, 22, 3], rotation: [0, 15, 0], cubes: [c([-12, 13, 3], 'asa'), c([-12, 5, 3], 'ponta')] },
          { name: 'asa_e', parent: 'corpo', pivot: [2, 22, 3], rotation: [0, -15, 0], cubes: [c([2, 13, 3], 'asa', true), c([6, 5, 3], 'ponta', true)] },
        ],
      },
    ],
  };
}

/** Poses (a estátua muda de pose cada vez que alguém volta a olhar) e a animação de subir do altar. */
export function animacoesAnjo() {
  const pose = (b: Record<string, number[]>) => ({ loop: true, bones: Object.fromEntries(Object.entries(b).map(([k, r]) => [k, { rotation: r }])) });
  return {
    format_version: '1.8.0',
    animations: {
      // serena: cabeça baixa, mãos juntas na frente
      'animation.fizzi_anjo.pose0': pose({ cabeca: [18, 0, 0], braco_d: [-38, -18, 0], braco_e: [-38, 18, 0] }),
      // alcançando: braços estendidos, asas abrindo
      'animation.fizzi_anjo.pose1': pose({ cabeca: [-4, 0, 0], braco_d: [-85, 8, 0], braco_e: [-85, -8, 0], asa_d: [0, 22, 0], asa_e: [0, -22, 0] }),
      // ataque: inclinado para a frente, um braço erguido, asas bem abertas
      'animation.fizzi_anjo.pose2': pose({ corpo: [10, 0, 0], cabeca: [-16, 18, 0], braco_d: [-150, 0, 12], braco_e: [-105, 0, -14], asa_d: [0, 38, 0], asa_e: [0, -38, 0] }),
      // sobe do chão em 1,5 s ao nascer
      'animation.fizzi_anjo.surgir': {
        loop: 'hold_on_last_frame',
        animation_length: 1.5,
        bones: { raiz: { position: { '0.0': [0, -30, 0], '1.2': [0, -2, 0], '1.5': [0, 0, 0] } } },
      },
    },
  };
}

// ---------- altar ----------

const PEDRA: Record<string, Cor> = {
  k: [86, 86, 90],
  s: [148, 148, 150],
  S: [124, 124, 128],
  o: [22, 12, 36],
  p: [96, 34, 160],
  P: [168, 86, 238],
};

/** Lado: tijolos de pedra com uma obsidiana chorona no meio. */
export function texturaAltarLado(): Uint8Array {
  return pixelArt(
    [
      'kkkkkkkkkkkkkkkk',
      'sssssssksssssssk',
      'sSsssssksssSsssk',
      'kkkkkkkkkkkkkkkk',
      'ssskooooooooksss',
      'ssskoppPpppokSss',
      'ssskopPppPpoksss',
      'kkkkoppppppokkkk',
      'ssskopppPppoksss',
      'ssskoPpppppoksss',
      'ssskopppppPoksss',
      'ssskooooooooksss',
      'kkkkkkkkkkkkkkkk',
      'ksssssssksssssss',
      'kssSsssskssssSss',
      'kkkkkkkkkkkkkkkk',
    ],
    PEDRA,
  );
}

/** Topo: moldura de pedra e um par de asas talhado na obsidiana. */
export function texturaAltarTopo(): Uint8Array {
  const meio = ['oooooooooo', 'pPPooooPPp', 'oPPPooPPPo', 'ooPPPPPPoo', 'oooPPPPooo', 'ooooPPoooo', 'ooooPPoooo', 'ooopPPpooo', 'oooPPPPooo', 'oooooooooo'];
  const linhas: string[] = [];
  for (let y = 0; y < 16; y++) {
    let l = '';
    for (let x = 0; x < 16; x++) {
      if (x === 0 || y === 0 || x === 15 || y === 15) l += 'k';
      else if (x >= 3 && x <= 12 && y >= 3 && y <= 12) l += meio[y - 3][x - 3];
      else l += (x + y) % 5 === 0 ? 'S' : 's';
    }
    linhas.push(l);
  }
  return pixelArt(linhas, PEDRA);
}

// ---------- pacotes ----------

const OPCOES = ['DISTANCIA', 'MAX_ALTARES', 'TOQUE_TELEPORTA'];

/** Entidade: não morre, trava quando visto (o script manda), corre e ataca quando solto. Só caça jogadores — todos,
 * inclusive quem colocou o Altar. */
export function entidadeAnjo(values: ModValues) {
  const grupos: Record<string, unknown> = {
    'fizzi:solto': {
      'minecraft:movement': { value: 0.38 },
      'minecraft:behavior.nearest_attackable_target': {
        priority: 1,
        must_see: false,
        reselect_targets: true,
        within_radius: 40,
        entity_types: [{ filters: { test: 'is_family', subject: 'other', value: 'player' }, max_dist: 40 }],
      },
      'minecraft:behavior.melee_attack': { priority: 2, speed_multiplier: 1.25, track_target: true, require_complete_path: false },
      'minecraft:behavior.move_towards_home_restriction': { priority: 4, speed_multiplier: 1 },
      'minecraft:behavior.random_stroll': { priority: 6, speed_multiplier: 0.6 },
    },
    'fizzi:congelado': { 'minecraft:movement': { value: 0 } },
  };
  const eventos: Record<string, unknown> = {
    'minecraft:entity_spawned': { add: { component_groups: ['fizzi:congelado'] } },
    'fizzi:congelar': { remove: { component_groups: ['fizzi:solto'] }, add: { component_groups: ['fizzi:congelado'] } },
    'fizzi:soltar': { remove: { component_groups: ['fizzi:congelado'] }, add: { component_groups: ['fizzi:solto'] } },
  };

  return {
    format_version: '1.21.40',
    'minecraft:entity': {
      description: {
        identifier: ANJO,
        is_spawnable: false,
        is_summonable: true,
        properties: {
          'fizzi:pose': { type: 'int', range: [0, 2], default: 0, client_sync: true },
          'fizzi:nasceu': { type: 'bool', default: false, client_sync: true },
        },
      },
      component_groups: grupos,
      components: {
        'minecraft:type_family': { family: ['fizzi_anjo', 'inanimate'] },
        'minecraft:health': { value: 100, max: 100 },
        // não morre de jeito nenhum: só quebrando o altar
        'minecraft:damage_sensor': { triggers: [{ cause: 'all', deals_damage: 'no' }] },
        'minecraft:fire_immune': true,
        'minecraft:breathable': { breathes_air: true, breathes_water: true },
        'minecraft:collision_box': { width: 0.7, height: 2.0 },
        'minecraft:physics': {},
        'minecraft:pushable': { is_pushable: false, is_pushable_by_piston: false },
        'minecraft:knockback_resistance': { value: 1 },
        'minecraft:persistent': {},
        'minecraft:movement.basic': {},
        'minecraft:jump.static': {},
        'minecraft:navigation.walk': { can_path_over_doors: true, avoid_water: true, can_walk: true },
        'minecraft:home': { restriction_radius: Number(values.DISTANCIA) },
        // com o toque que manda para longe, o dano é quase nada
        'minecraft:attack': { damage: values.TOQUE_TELEPORTA ? 1 : 6 },
      },
      events: eventos,
    },
  };
}

export function buildAnjo(values: ModValues): PackOut[] {
  const now = new Date();
  const version = packVersion(VERSOES.anjo, now);
  const st = stamp(VERSOES.anjo);

  let main = mainJs;
  for (const k of OPCOES) main = setConst(main, k, values[k]);

  const bp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Anjo de Pedra ${st.label}`, description: `Estátua guardiã que só se mexe quando ninguém está olhando. Feito no FIZZI MINE. Versão ${st.num}.`, uuid: BP_UUID, version, min_engine_version: [1, 21, 90] },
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
    'entities/anjo_pedra.json': json(entidadeAnjo(values)),
    'blocks/altar_anjo.json': json({
      format_version: '1.21.80',
      'minecraft:block': {
        description: { identifier: ALTAR, menu_category: { category: 'items' } },
        components: {
          'minecraft:destructible_by_mining': { seconds_to_destroy: 12 },
          'minecraft:destructible_by_explosion': { explosion_resistance: 1200 },
          'minecraft:light_emission': 3,
          'minecraft:map_color': '#5a5a60',
          'minecraft:geometry': 'minecraft:geometry.full_block',
          'minecraft:material_instances': {
            '*': { texture: 'fizzi_altar_anjo_lado', render_method: 'opaque' },
            up: { texture: 'fizzi_altar_anjo_topo', render_method: 'opaque' },
            down: { texture: 'fizzi_altar_anjo_topo', render_method: 'opaque' },
          },
        },
      },
    }),
    // obsidiana chorona em cima, diamante no meio, tijolos de pedra em volta
    'recipes/altar_anjo.json': json({
      format_version: '1.20.10',
      'minecraft:recipe_shaped': {
        description: { identifier: ALTAR },
        tags: ['crafting_table'],
        pattern: ['SCS', 'SDS', 'SSS'],
        key: {
          S: { item: 'minecraft:stone_bricks' },
          C: { item: 'minecraft:crying_obsidian' },
          D: { item: 'minecraft:diamond' },
        },
        unlock: [{ item: 'minecraft:crying_obsidian' }],
        result: { item: ALTAR },
      },
    }),
  };

  const lang = `tile.${ALTAR}.name=Altar do Anjo\nentity.${ANJO}.name=Anjo de Pedra\n`;
  const rp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Anjo de Pedra (recursos) ${st.label}`, description: `Modelo, poses e texturas do Anjo de Pedra e do Altar. Versão ${st.num}.`, uuid: RP_UUID, version, min_engine_version: [1, 21, 90] },
      modules: [{ type: 'resources', uuid: RP_MODULE_UUID, version }],
    }),
    'entity/fizzi_anjo.entity.json': json({
      format_version: '1.10.0',
      'minecraft:client_entity': {
        description: {
          identifier: ANJO,
          materials: { default: 'entity' },
          textures: { default: 'textures/entity/fizzi_anjo', grito: 'textures/entity/fizzi_anjo_grito' },
          geometry: { default: 'geometry.fizzi_anjo' },
          render_controllers: ['controller.render.fizzi_anjo'],
          animations: {
            pose0: 'animation.fizzi_anjo.pose0',
            pose1: 'animation.fizzi_anjo.pose1',
            pose2: 'animation.fizzi_anjo.pose2',
            surgir: 'animation.fizzi_anjo.surgir',
          },
          scripts: {
            animate: [
              { pose0: "q.property('fizzi:pose') == 0" },
              { pose1: "q.property('fizzi:pose') == 1" },
              { pose2: "q.property('fizzi:pose') == 2" },
              { surgir: "!q.property('fizzi:nasceu')" },
            ],
          },
        },
      },
    }),
    'models/entity/fizzi_anjo.geo.json': json(modeloAnjo()),
    'animations/fizzi_anjo.animation.json': json(animacoesAnjo()),
    'textures/entity/fizzi_anjo.png': texturaAnjo(),
    'textures/entity/fizzi_anjo_grito.png': texturaAnjo(true),
    // na pose de ataque o rosto troca para o de grito
    'render_controllers/fizzi_anjo.render_controllers.json': json({
      format_version: '1.8.0',
      render_controllers: {
        'controller.render.fizzi_anjo': {
          arrays: { textures: { 'Array.rosto': ['Texture.default', 'Texture.grito'] } },
          geometry: 'Geometry.default',
          materials: [{ '*': 'Material.default' }],
          textures: ["Array.rosto[q.property('fizzi:pose') == 2 ? 1 : 0]"],
        },
      },
    }),
    'blocks.json': json({ format_version: '1.21.40', [ALTAR]: { sound: 'stone' } }),
    'textures/terrain_texture.json': json({
      resource_pack_name: 'fizzi_anjo',
      texture_name: 'atlas.terrain',
      texture_data: {
        fizzi_altar_anjo_lado: { textures: 'textures/blocks/fizzi_altar_anjo_lado' },
        fizzi_altar_anjo_topo: { textures: 'textures/blocks/fizzi_altar_anjo_topo' },
      },
    }),
    'textures/blocks/fizzi_altar_anjo_lado.png': texturaAltarLado(),
    'textures/blocks/fizzi_altar_anjo_topo.png': texturaAltarTopo(),
    'texts/languages.json': json(['pt_BR', 'en_US']),
    'texts/pt_BR.lang': strToU8(lang),
    'texts/en_US.lang': strToU8(lang),
  };

  return [
    { name: `FizziAnjo_${st.file}.mcpack`, files: bp },
    { name: `FizziAnjo_Recursos_${st.file}.mcpack`, files: rp },
  ];
}

export const anjo: ModDef = {
  id: 'anjo',
  icon: '🗿',
  name: 'Fizzi Anjo de Pedra',
  description: 'Estátua guardiã que só se mexe quando ninguém está olhando. Não morre: para acabar com ela, ache e quebre o Altar.',
  features: [
    'Craft do Altar do Anjo: obsidiana chorona em cima, diamante no meio, 7 tijolos de pedra em volta.',
    'Coloque o Altar: um Anjo de Pedra sobe do chão em cima dele.',
    'Enquanto alguém olha para ele (sem parede no meio), fica travado — e a cada olhada está numa pose diferente. Ninguém olhando: ele corre.',
    'Não morre com nada. O único jeito é achar e quebrar o Altar (duro, aguenta explosão): ele vira pó. O anjo anda até 50 blocos longe do Altar.',
    'Caça só jogadores, inclusive quem colocou o Altar. Perto dele, o coração acelera, a vista escurece, você ouve pedra arrastando atrás de você... e às vezes pisca. Até 6 Altares por mundo.',
  ],
  addon: true,
  ready: true,
  options: [
    { key: 'DISTANCIA', label: 'Até quantos blocos do Altar o anjo anda', type: 'number', default: 50, min: 16, max: 80 },
    { key: 'MAX_ALTARES', label: 'Altares do Anjo no mundo', type: 'number', default: 6, min: 1, max: 10 },
    { key: 'TOQUE_TELEPORTA', label: 'O toque manda o jogador para longe (100 a 300 blocos) em vez de dar dano', type: 'boolean', default: false },
  ],
  build: (values: ModValues) => buildAnjo(values),
};
