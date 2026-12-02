// Mod "Fizzi Carregador de Baú": item que pega um baú cheio com tudo dentro e coloca em outro lugar.
// Guarda o baú como estrutura do jogo (nada se perde); 1 baú por vez, durabilidade e lentidão com baú cheio.
// Pacote de comportamento (itens, receita, script) + pacote de recursos (ícones).
// O código do jogo fica em mods/carregador/scripts/main.js.

import { strToU8 } from 'fflate';
import mainJs from '../../mods/carregador/scripts/main.js?raw';
import { VERSOES, json, packVersion, setConst, stamp, type ModDef, type ModValues, type PackOut } from './packs';
import { pixelArt } from './png';

const BP_UUID = 'e17de6e2-8687-45f9-be5b-4ebae9d9737a';
const BP_DATA_UUID = '255c49d9-629c-4dbc-a9e8-60ca63df951c';
const BP_SCRIPT_UUID = '405da409-a291-4f17-b2c5-79922491bbce';
const RP_UUID = 'fda7ff5e-7791-4330-9075-e1cacc864bc2';
const RP_MODULE_UUID = '04046c07-856e-4af4-a377-c7716875011e';

const VAZIO = 'fizzi:carregador_bau';
const CHEIO = 'fizzi:carregador_bau_cheio';

type Cor = [number, number, number, number?];
const CORES: Record<string, Cor> = {
  '.': [0, 0, 0, 0],
  k: [50, 50, 56],
  i: [176, 176, 182],
  w: [28, 28, 28],
  b: [160, 108, 50],
  d: [104, 64, 26],
  y: [226, 196, 96],
};

const BAU = [
  '..kidddddddd....',
  '..kidbbbbbbd....',
  '..kidbbbbbbd....',
  '..kiddddyddd....',
  '..kidbbbbbbd....',
  '..kidbbbbbbd....',
  '..kidddddddd....',
];

/** Ícone: carrinho de mão (vazio) ou com um baú em cima (cheio). */
export function icone(cheio: boolean): Uint8Array {
  return pixelArt(
    [
      '................',
      '..kk............',
      '..ki............',
      '..ki............',
      '..ki............',
      ...(cheio ? BAU : BAU.map(() => '..ki............')),
      '..kiiiiiiiiii...',
      '.kkkkkkkkkkkk...',
      '.kwwk...........',
      '..ww............',
    ],
    CORES,
  );
}

// ---------- pacotes ----------

const OPCOES = ['LENTIDAO_NIVEL', 'AGACHAR_PARA_PEGAR'];

export function buildCarregador(values: ModValues): PackOut[] {
  const now = new Date();
  const version = packVersion(VERSOES.carregador, now);
  const st = stamp(VERSOES.carregador);
  const usos = Number(values.USOS);

  let main = mainJs;
  for (const k of OPCOES) main = setConst(main, k, values[k]);

  const item = (id: string, nome: string, icon: string, categoria: string) =>
    json({
      format_version: '1.21.40',
      'minecraft:item': {
        description: { identifier: id, menu_category: { category: categoria } },
        components: {
          'minecraft:icon': icon,
          'minecraft:max_stack_size': 1,
          'minecraft:display_name': { value: nome },
          'minecraft:durability': { max_durability: usos },
        },
      },
    });

  const bp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Carregador de Baú ${st.label}`, description: `Pega um baú cheio com tudo dentro e coloca em outro lugar. Feito no FIZZI MINE. Versão ${st.num}.`, uuid: BP_UUID, version, min_engine_version: [1, 21, 90] },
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
    'items/carregador_bau.json': item(VAZIO, 'Carregador de baú', 'fizzi_carregador_bau', 'equipment'),
    // o cheio só aparece ao pegar um baú (não fica no inventário criativo)
    'items/carregador_bau_cheio.json': item(CHEIO, 'Carregador de baú (cheio)', 'fizzi_carregador_bau_cheio', 'none'),
    'recipes/carregador_bau.json': json({
      format_version: '1.20.10',
      'minecraft:recipe_shaped': {
        description: { identifier: VAZIO },
        tags: ['crafting_table'],
        pattern: ['LIL', 'ICI', 'LIL'],
        key: { L: { item: 'minecraft:leather' }, I: { item: 'minecraft:iron_ingot' }, C: { item: 'minecraft:chest' } },
        unlock: [{ item: 'minecraft:chest' }],
        result: { item: VAZIO },
      },
    }),
  };

  const lang = `item.${VAZIO}=Carregador de baú\nitem.${CHEIO}=Carregador de baú (cheio)\n`;
  const rp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Carregador de Baú (recursos) ${st.label}`, description: `Ícones do Carregador de baú. Versão ${st.num}.`, uuid: RP_UUID, version, min_engine_version: [1, 21, 90] },
      modules: [{ type: 'resources', uuid: RP_MODULE_UUID, version }],
    }),
    'textures/item_texture.json': json({
      resource_pack_name: 'fizzi_carregador',
      texture_name: 'atlas.items',
      texture_data: {
        fizzi_carregador_bau: { textures: 'textures/items/fizzi_carregador_bau' },
        fizzi_carregador_bau_cheio: { textures: 'textures/items/fizzi_carregador_bau_cheio' },
      },
    }),
    'textures/items/fizzi_carregador_bau.png': icone(false),
    'textures/items/fizzi_carregador_bau_cheio.png': icone(true),
    'texts/languages.json': json(['pt_BR', 'en_US']),
    'texts/pt_BR.lang': strToU8(lang),
    'texts/en_US.lang': strToU8(lang),
  };

  return [
    { name: `FizziCarregador_${st.file}.mcpack`, files: bp },
    { name: `FizziCarregador_Recursos_${st.file}.mcpack`, files: rp },
  ];
}

export const carregador: ModDef = {
  id: 'carregador',
  icon: '📦',
  name: 'Fizzi Carregador de Baú',
  description: 'Pega um baú cheio com tudo dentro e coloca em outro lugar. Ótimo para mudar de base.',
  features: [
    'Craft: baú no meio, 4 couros nos cantos e 4 barras de ferro nos lados.',
    'Agachado, clique num baú, baú com armadilha ou barril: ele vem com tudo dentro (baú duplo vem inteiro). Clique no chão para colocar, virado para você.',
    'Nada se perde: encantamentos, nomes, poções, livros e shulkers cheios dentro do baú.',
    'Equilíbrio: só dá para carregar 1 baú cheio por vez, cada baú pego gasta 1 de durabilidade e quem carrega baú cheio fica com Lentidão III.',
    'Se o carregador cheio cair na lava ou sumir, o baú se perde, como um shulker.',
  ],
  addon: true,
  ready: true,
  options: [
    { key: 'USOS', label: 'Quantos baús um carregador leva antes de quebrar', type: 'number', default: 32, min: 4, max: 512 },
    { key: 'LENTIDAO_NIVEL', label: 'Lentidão carregando baú cheio (nível)', type: 'number', default: 3, min: 0, max: 5, help: '0 = sem lentidão; 3 = bem devagar.' },
    { key: 'AGACHAR_PARA_PEGAR', label: 'Precisa agachar para pegar o baú', type: 'boolean', default: true, help: 'Assim clicar normal ainda abre o baú.' },
  ],
  build: (values: ModValues) => buildCarregador(values),
};
