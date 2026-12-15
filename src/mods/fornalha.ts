// Mod "Fizzi Fornalha": kits de upgrade que deixam uma fornalha comum mais rápida (4 níveis: cobre, ferro, ouro, diamante).
// A fornalha continua sendo a comum (mesma janela, funil e XP): o script faz as fundições extras e paga o combustível
// na mesma proporção. Cobre, ferro e ouro pedem uma "placa" (3 barras em fila vertical); cada kit leva o kit anterior.
// Pacote de comportamento (itens, receitas, script) + pacote de recursos (ícones). O código do jogo fica em
// mods/fornalha/scripts/main.js.

import { strToU8 } from 'fflate';
import mainJs from '../../mods/fornalha/scripts/main.js?raw';
import { VERSOES, json, packVersion, setConst, stamp, type ModDef, type ModValues, type PackOut } from './packs';
import { pixelArt } from './png';

const BP_UUID = 'ec755047-5190-48ef-9968-9e225385765f';
const BP_DATA_UUID = 'a0bab921-974d-45ce-9b38-3f1e01ded0e7';
const BP_SCRIPT_UUID = '99cfa495-9c15-4175-89a7-18128bcd59f1';
const RP_UUID = 'c207539b-1fd5-4907-857d-5724f956531a';
const RP_MODULE_UUID = 'c3af2786-f1bc-4fa7-9dca-67abe1321b53';

type Cor = [number, number, number, number?];

interface Placa {
  id: string;
  arquivo: string;
  nome: string;
  barra: string;
  /** h = brilho, m = corpo, d = rebite, s = sombra */
  cores: { h: Cor; m: Cor; d: Cor; s: Cor };
}

export const PLACAS: Placa[] = [
  { id: 'fizzi:placa_cobre', arquivo: 'placa_cobre', nome: 'Placa de Cobre', barra: 'minecraft:copper_ingot', cores: { h: [235, 160, 110], m: [200, 115, 70], d: [150, 80, 50], s: [110, 58, 38] } },
  { id: 'fizzi:placa_ferro', arquivo: 'placa_ferro', nome: 'Placa de Ferro', barra: 'minecraft:iron_ingot', cores: { h: [240, 240, 240], m: [200, 200, 205], d: [140, 140, 150], s: [95, 95, 105] } },
  { id: 'fizzi:placa_ouro', arquivo: 'placa_ouro', nome: 'Placa de Ouro', barra: 'minecraft:gold_ingot', cores: { h: [255, 246, 150], m: [250, 210, 60], d: [200, 150, 20], s: [150, 105, 10] } },
];

interface Kit {
  nivel: number;
  id: string;
  arquivo: string;
  nome: string;
  /** cor da faixa do ícone */
  faixa: Cor;
}

export const KITS: Kit[] = [
  { nivel: 1, id: 'fizzi:kit_fornalha_1', arquivo: 'kit_fornalha_1', nome: 'Kit de Fornalha I (Cobre)', faixa: [200, 115, 70] },
  { nivel: 2, id: 'fizzi:kit_fornalha_2', arquivo: 'kit_fornalha_2', nome: 'Kit de Fornalha II (Ferro)', faixa: [215, 215, 220] },
  { nivel: 3, id: 'fizzi:kit_fornalha_3', arquivo: 'kit_fornalha_3', nome: 'Kit de Fornalha III (Ouro)', faixa: [250, 210, 60] },
  { nivel: 4, id: 'fizzi:kit_fornalha_4', arquivo: 'kit_fornalha_4', nome: 'Kit de Fornalha IV (Diamante)', faixa: [90, 230, 240] },
];

/** Placa: chapa de metal com rebites. */
export function iconePlaca(p: Placa): Uint8Array {
  return pixelArt(
    [
      '................',
      '................',
      '..hhhhhhhhhhhh..',
      '.hmmmmmmmmmmmms.',
      '.hmmmmmmmmmmmms.',
      '.hmdmmmmmmmmdms.',
      '.hmmmmmmmmmmmms.',
      '.hmmmmmmmmmmmms.',
      '.hmmmmmmmmmmmms.',
      '.hmdmmmmmmmmdms.',
      '.hmmmmmmmmmmmms.',
      '.hmmmmmmmmmmmms.',
      '..ssssssssssss..',
      '................',
      '................',
      '................',
    ],
    { '.': [0, 0, 0, 0], ...p.cores },
  );
}

/** Kit: placa escura com a chama da fornalha e uma faixa na cor do nível. */
export function iconeKit(k: Kit): Uint8Array {
  return pixelArt(
    [
      '................',
      '..kkkkkkkkkkkk..',
      '.kggggggggggggk.',
      '.kgbbbbbbbbbbgk.',
      '.kgbbbbbbbbbbgk.',
      '.kggggggggggggk.',
      '.kgggggoogggggk.',
      '.kggggoyyoggggk.',
      '.kggggoyyoggggk.',
      '.kgggggoogggggk.',
      '.kggggggggggggk.',
      '.kgbbbbbbbbbbgk.',
      '.kgbbbbbbbbbbgk.',
      '.kggggggggggggk.',
      '..kkkkkkkkkkkk..',
      '................',
    ],
    {
      '.': [0, 0, 0, 0],
      k: [30, 30, 36],
      g: [88, 88, 98],
      b: k.faixa,
      o: [235, 120, 30],
      y: [255, 225, 90],
    },
  );
}

// ---------- receitas ----------

type Receita = { id: string; pattern: string[]; key: Record<string, { item: string }>; unlock: string };

/** Placa: 3 barras em fila vertical (sai 1). Kit I: 4 placas de cobre; II: kit I + 4 de ferro; III: kit II + 4 de ouro; IV: kit III + diamantes. */
export function receitas(): Receita[] {
  const lista: Receita[] = PLACAS.map((p) => ({ id: p.id, pattern: ['M', 'M', 'M'], key: { M: { item: p.barra } }, unlock: p.barra }));
  const [cobre, ferro, ouro] = PLACAS.map((p) => ({ item: p.id }));
  const [k1, k2, k3] = KITS.map((k) => ({ item: k.id }));
  lista.push(
    { id: KITS[0].id, pattern: ['PSP', 'SRS', 'PSP'], key: { P: cobre, S: { item: 'minecraft:smooth_stone' }, R: { item: 'minecraft:redstone' } }, unlock: PLACAS[0].id },
    { id: KITS[1].id, pattern: ['SPS', 'PKP', 'SPS'], key: { P: ferro, S: { item: 'minecraft:smooth_stone' }, K: k1 }, unlock: KITS[0].id },
    { id: KITS[2].id, pattern: ['PRP', 'RKR', 'PRP'], key: { P: ouro, R: { item: 'minecraft:redstone' }, K: k2 }, unlock: KITS[1].id },
    { id: KITS[3].id, pattern: ['DBD', 'BKB', 'DBD'], key: { D: { item: 'minecraft:diamond' }, B: { item: 'minecraft:redstone_block' }, K: k3 }, unlock: KITS[2].id },
  );
  return lista;
}

// ---------- pacotes ----------

const OPCOES = ['MOSTRAR_NOME', 'PARTICULAS'];

const item = (id: string, nome: string, icone: string, pilha: number) =>
  json({
    format_version: '1.21.60',
    'minecraft:item': {
      description: { identifier: id, menu_category: { category: 'items' } },
      components: { 'minecraft:icon': icone, 'minecraft:display_name': { value: nome }, 'minecraft:max_stack_size': pilha },
    },
  });

export function buildFornalha(values: ModValues): PackOut[] {
  const now = new Date();
  const version = packVersion(VERSOES.fornalha, now);
  const st = stamp(VERSOES.fornalha);

  let main = mainJs;
  for (const k of OPCOES) main = setConst(main, k, values[k]);

  const bp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Fornalha ${st.label}`, description: `Kits que deixam a fornalha comum mais rápida (4 níveis). Feito no FIZZI MINE. Versão ${st.num}.`, uuid: BP_UUID, version, min_engine_version: [1, 21, 90] },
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
  };
  for (const p of PLACAS) bp[`items/${p.arquivo}.json`] = item(p.id, p.nome, `fizzi_${p.arquivo}`, 64);
  for (const k of KITS) bp[`items/${k.arquivo}.json`] = item(k.id, k.nome, `fizzi_${k.arquivo}`, 16);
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

  const lang = [...PLACAS, ...KITS].map((x) => `item.${x.id}=${x.nome}`).join('\n') + '\n';
  const texturas: Record<string, { textures: string }> = {};
  const rp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Fornalha (recursos) ${st.label}`, description: `Ícones das placas e dos kits da Fizzi Fornalha. Versão ${st.num}.`, uuid: RP_UUID, version, min_engine_version: [1, 21, 90] },
      modules: [{ type: 'resources', uuid: RP_MODULE_UUID, version }],
    }),
    'texts/languages.json': json(['pt_BR', 'en_US']),
    'texts/pt_BR.lang': strToU8(lang),
    'texts/en_US.lang': strToU8(lang),
  };
  for (const p of PLACAS) {
    texturas[`fizzi_${p.arquivo}`] = { textures: `textures/items/fizzi_${p.arquivo}` };
    rp[`textures/items/fizzi_${p.arquivo}.png`] = iconePlaca(p);
  }
  for (const k of KITS) {
    texturas[`fizzi_${k.arquivo}`] = { textures: `textures/items/fizzi_${k.arquivo}` };
    rp[`textures/items/fizzi_${k.arquivo}.png`] = iconeKit(k);
  }
  rp['textures/item_texture.json'] = json({ resource_pack_name: 'fizzi_fornalha', texture_name: 'atlas.items', texture_data: texturas });

  return [
    { name: `FizziFornalha_${st.file}.mcpack`, files: bp },
    { name: `FizziFornalha_Recursos_${st.file}.mcpack`, files: rp },
  ];
}

export const fornalha: ModDef = {
  id: 'fornalha',
  icon: '♨️',
  name: 'Fizzi Fornalha',
  description: 'Kits de upgrade para a fornalha comum: com 4 níveis (cobre, ferro, ouro e diamante), ela cozinha de 1,5x a 4x mais rápido, mantendo a janela, o funil e o XP de sempre.',
  features: [
    'Craft: 3 barras em fila viram uma placa (cobre, ferro ou ouro). Kit I = 4 placas de cobre; kit II = kit I + 4 de ferro; kit III = kit II + 4 de ouro; kit IV = kit III + diamantes.',
    'Com o kit na mão, clique numa fornalha comum: ela cozinha mais rápido (cobre 1,5x, ferro 2x, ouro 3x, diamante 4x). A janela e o funil continuam os do jogo.',
    'O combustível é proporcional: o upgrade dá tempo, não economia. O combustível extra sai do espaço de combustível, então deixe carvão ou madeira lá.',
    'Dá para saber qual fornalha tem upgrade: o nome e o nível aparecem quando você olha para ela, e faíscas coloridas saem do topo (1 a 4, uma a mais por nível).',
    'Quebrou a fornalha, o kit volta. Um kit de nível maior sobe o nível, e o kit antigo volta.',
    'Funde o que está na tabela do mod (minérios, comida, areia, pedra, troncos...); o resto cozinha na velocidade normal. Não vale para Alto-forno nem Defumador.',
  ],
  addon: true,
  ready: true,
  options: [
    { key: 'MOSTRAR_NOME', label: 'Mostrar o nome e o nível ao olhar a fornalha', type: 'boolean', default: true },
    { key: 'PARTICULAS', label: 'Faíscas coloridas no topo das fornalhas com upgrade', type: 'boolean', default: true },
  ],
  build: (values: ModValues) => buildFornalha(values),
};
