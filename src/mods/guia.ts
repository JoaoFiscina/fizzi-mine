// Mod "Fizzi Guia": livro que explica os mods do FIZZI MINE (o que fazem, como usar e os crafts na grade da bancada).
// O conteúdo sai dos próprios mods: textos do cartão do site, nomes dos itens e receitas dos pacotes. Assim o guia
// nunca fica diferente dos mods.
// O código do jogo fica em mods/guia/scripts/main.js.

import { strFromU8, strToU8 } from 'fflate';
import mainJs from '../../mods/guia/scripts/main.js?raw';
import { itemName } from '../blueprint/names';
import { RECEITA_HOLOGRAMA } from './holograma';
import { VERSOES, defaults, json, packVersion, setConst, stamp, type Files, type ModDef, type ModValues, type PackOut } from './packs';
import { pixelArt } from './png';

const BP_UUID = 'e537a26f-67c4-482d-9371-8377041834e4';
const BP_DATA_UUID = 'daa687b5-2169-4ecd-919c-34375144458d';
const BP_SCRIPT_UUID = '5752d4fb-0caa-4ee1-9ee2-b74d827f2ecb';
const RP_UUID = '17223a97-71fd-46bc-bb06-aaf368fb19bb';
const RP_MODULE_UUID = '629d5af0-30c6-4d99-b7f8-392ba8454d7f';

const ITEM = 'fizzi:guia';

/** Ícone de cada mod no guia (texturas do próprio jogo, que existem sempre). */
const ICONES: Record<string, string> = {
  lenhador: 'textures/items/iron_axe',
  replantio: 'textures/items/wheat',
  arrumar: 'textures/items/stick',
  mochila: 'textures/items/leather',
  quarry: 'textures/items/diamond_pickaxe',
  chunkloader: 'textures/items/ender_eye',
  carregador: 'textures/blocks/chest_front',
  carrinho: 'textures/items/minecart_normal',
  tocha: 'textures/blocks/torch_on',
  teleportador: 'textures/items/ender_pearl',
  anjo: 'textures/blocks/crying_obsidian',
  fornalha: 'textures/blocks/furnace_front_off',
  industrial: 'textures/blocks/blast_furnace_front_off',
  holograma: 'textures/blocks/glass',
  elevador: 'textures/blocks/iron_block',
};

/** Nomes de itens do jogo que a lista geral não tem. */
const NOMES: Record<string, string> = {
  diamond: 'Diamante',
  ender_eye: 'Olho do Ender',
  netherite_ingot: 'Barra de netherite',
  minecart: 'Vagoneta',
  diamond_pickaxe: 'Picareta de diamante',
  lapis_lazuli: 'Lápis-lazúli',
  redstone: 'Redstone',
  water_bucket: 'Balde de água',
  chest: 'Baú',
  furnace: 'Fornalha',
  iron_block: 'Bloco de ferro',
  redstone_block: 'Bloco de redstone',
  obsidian: 'Obsidiana',
  crafting_table: 'Bancada de trabalho',
  book: 'Livro',
  copper_ingot: 'Barra de cobre',
  ender_pearl: 'Pérola do Ender',
};

/** Nomes das tags de item usadas em receitas (qualquer item da família serve). */
const TAGS: Record<string, string> = { 'minecraft:wool': 'Lã (qualquer cor)' };

interface Craft {
  resultado: string;
  quantidade: number;
  grade?: string[];
  legenda: [string, string][];
}
export interface Entrada {
  nome: string;
  icone: string;
  descricao: string;
  usar: string[];
  crafts: Craft[];
  itens: string[];
  versao: number;
}

type Receita = Record<string, any>;

/** Receitas e nomes de itens de um mod, tirados dos pacotes que ele monta. */
function lerPacotes(mod: ModDef): { receitas: Receita[]; nomes: Record<string, string> } {
  const nomes: Record<string, string> = {};
  if (mod.id === 'holograma') {
    // o pacote do Holograma baixa texturas da internet: usa só a receita e o nome
    return { receitas: [RECEITA_HOLOGRAMA], nomes: { 'fizzi:holograma': 'Holograma' } };
  }
  const packs = mod.build?.(defaults(mod));
  if (!packs || packs instanceof Promise) return { receitas: [], nomes };
  const receitas: Receita[] = [];
  const todos: Files = Object.assign({}, ...packs.map((p) => p.files));
  for (const [caminho, dados] of Object.entries(todos)) {
    if (caminho.startsWith('recipes/')) receitas.push(JSON.parse(strFromU8(dados)));
    if (caminho === 'texts/pt_BR.lang')
      for (const linha of strFromU8(dados).split('\n')) {
        const m = linha.match(/^(?:item|tile)\.([a-z_]+:[a-z0-9_]+)(?:\.name)?=(.+)$/);
        if (m) nomes[m[1]] ??= m[2].trim();
      }
    if (caminho.startsWith('items/')) {
      const it = JSON.parse(strFromU8(dados))['minecraft:item'];
      const nome = it?.components?.['minecraft:display_name']?.value;
      if (nome) nomes[it.description.identifier] = nome.replace(/§./g, '');
    }
  }
  return { receitas, nomes };
}

/** Monta as páginas do guia para os mods da lista. */
export function dadosDoGuia(mods: ModDef[]): Entrada[] {
  const lidos = mods.map((m) => ({ mod: m, ...lerPacotes(m) }));
  const fizzi: Record<string, string> = Object.assign({}, ...lidos.map((l) => l.nomes));
  const nome = (id: string) => {
    if (fizzi[id]) return fizzi[id];
    const curto = id.replace(/^minecraft:/, '');
    return NOMES[curto] ?? itemName(curto);
  };

  return lidos.map(({ mod, receitas }) => {
    const crafts: Craft[] = [];
    for (const r of receitas) {
      const shaped = r['minecraft:recipe_shaped'];
      const shapeless = r['minecraft:recipe_shapeless'];
      const def = shaped ?? shapeless;
      if (!def) continue;
      const res = Array.isArray(def.result) ? def.result[0] : def.result;
      const craft: Craft = { resultado: nome(res.item), quantidade: res.count ?? 1, legenda: [] };
      if (shaped) {
        craft.grade = shaped.pattern;
        const usadas = new Set((shaped.pattern as string[]).join(''));
        craft.legenda = Object.entries(shaped.key as Record<string, { item?: string; tag?: string }>)
          .filter(([l]) => usadas.has(l))
          .map(([l, v]) => [l, v.item ? nome(v.item) : (TAGS[v.tag ?? ''] ?? String(v.tag))]);
      } else {
        const conta = new Map<string, number>();
        for (const ing of shapeless.ingredients as { item: string; count?: number }[]) conta.set(ing.item, (conta.get(ing.item) ?? 0) + (ing.count ?? 1));
        craft.legenda = [...conta].map(([id, n]) => [String(n), nome(id)]);
      }
      crafts.push(craft);
    }
    const itens = receitas
      .map((r) => (r['minecraft:recipe_shaped'] ?? r['minecraft:recipe_shapeless'])?.result)
      .map((res) => (Array.isArray(res) ? res[0] : res)?.item)
      .filter((id): id is string => typeof id === 'string' && id.startsWith('fizzi:'));
    return {
      nome: mod.name,
      icone: ICONES[mod.id] ?? '',
      descricao: mod.description,
      // o craft aparece desenhado na grade, então a linha "Craft: ..." do site sai daqui
      usar: mod.features.filter((l) => !/^craft/i.test(l)),
      crafts,
      itens: [...new Set(itens)],
      versao: VERSOES[mod.id] ?? 1,
    };
  });
}

// ---------- ícone ----------

/** Livro marrom com um "F" dourado na capa. */
export function iconeGuia(): Uint8Array {
  return pixelArt(
    [
      '................',
      '...kkkkkkkkkk...',
      '..kbbbbbbbbbbkw.',
      '..kbddddddddbkw.',
      '..kbdyyyyyydbkw.',
      '..kbdyyddddbbkw.',
      '..kbdyyddddbbkw.',
      '..kbdyyyyyddbkw.',
      '..kbdyyddddbbkw.',
      '..kbdyyddddbbkw.',
      '..kbdyydddddbkw.',
      '..kbddddddddbkw.',
      '..kbbbbbbbbbbkw.',
      '..kkkkkkkkkkkkw.',
      '...wwwwwwwwwwww.',
      '................',
    ],
    {
      '.': [0, 0, 0, 0],
      k: [50, 28, 14],
      b: [120, 66, 30],
      d: [150, 88, 40],
      y: [240, 200, 70],
      w: [236, 230, 210],
    },
  );
}

// ---------- pacotes ----------

export function buildGuia(values: ModValues, mods: ModDef[]): PackOut[] {
  const version = packVersion(VERSOES.guia);
  const st = stamp(VERSOES.guia);

  let main = setConst(mainJs, 'DAR_AO_ENTRAR', values.DAR_AO_ENTRAR);
  const vazio = 'const GUIA = [];';
  if (!main.includes(vazio)) throw new Error('lista GUIA não encontrada no script');
  main = main.replace(vazio, `const GUIA = ${JSON.stringify(dadosDoGuia(mods))};`);

  const bp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Guia ${st.label}`, description: `Livro que explica os mods do FIZZI MINE e mostra os crafts. Versão ${st.num}.`, uuid: BP_UUID, version, min_engine_version: [1, 21, 90] },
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
    'items/guia.json': json({
      format_version: '1.21.40',
      'minecraft:item': {
        description: { identifier: ITEM, menu_category: { category: 'items' } },
        components: { 'minecraft:icon': 'fizzi_guia', 'minecraft:max_stack_size': 1, 'minecraft:display_name': { value: '📖 Guia Fizzi' } },
      },
    }),
    'recipes/guia.json': json({
      format_version: '1.20.10',
      'minecraft:recipe_shapeless': {
        description: { identifier: ITEM },
        tags: ['crafting_table'],
        ingredients: [{ item: 'minecraft:book' }, { item: 'minecraft:crafting_table' }],
        unlock: [{ item: 'minecraft:book' }],
        result: { item: ITEM },
      },
    }),
  };

  const lang = `item.${ITEM}=Guia Fizzi\n`;
  const rp: Record<string, Uint8Array> = {
    'manifest.json': json({
      format_version: 2,
      header: { name: `Fizzi Guia (recursos) ${st.label}`, description: `Ícone do Guia Fizzi. Versão ${st.num}.`, uuid: RP_UUID, version, min_engine_version: [1, 21, 90] },
      modules: [{ type: 'resources', uuid: RP_MODULE_UUID, version }],
    }),
    'textures/item_texture.json': json({
      resource_pack_name: 'fizzi_guia',
      texture_name: 'atlas.items',
      texture_data: { fizzi_guia: { textures: 'textures/items/fizzi_guia' } },
    }),
    'textures/items/fizzi_guia.png': iconeGuia(),
    'texts/languages.json': json(['pt_BR', 'en_US']),
    'texts/pt_BR.lang': strToU8(lang),
    'texts/en_US.lang': strToU8(lang),
  };

  return [
    { name: `FizziGuia_${st.file}.mcpack`, files: bp },
    { name: `FizziGuia_Recursos_${st.file}.mcpack`, files: rp },
  ];
}

/** O guia precisa da lista de mods (que inclui ele mesmo), por isso é criado a partir dela. */
export function criarGuia(lista: () => ModDef[]): ModDef {
  return {
    id: 'guia',
    icon: '📖',
    name: 'Fizzi Guia',
    description: 'Livro que ensina os mods: o que cada um faz, como usar e os crafts desenhados na grade da bancada.',
    features: [
      'Craft: livro + bancada de trabalho, em qualquer posição.',
      'Segure e clique: lista dos mods, com o que está instalado neste mundo marcado com ✔.',
      'Cada mod tem uma página com o que ele faz, como usar e cada craft desenhado na grade 3×3, com o nome de cada item.',
      'Quem entra no mundo pela primeira vez ganha um guia.',
      'Fala de todos os mods do site, sempre igual à versão baixada.',
    ],
    addon: true,
    ready: true,
    options: [{ key: 'DAR_AO_ENTRAR', label: 'Dar um guia para quem entra no mundo pela primeira vez', type: 'boolean', default: true }],
    build: (values: ModValues) => buildGuia(values, lista().filter((m) => m.id !== 'guia')),
  };
}
