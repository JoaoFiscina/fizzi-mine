// Monta pacotes do Minecraft Bedrock (.mcpack / .mcaddon) no navegador.
// Cada "mod" do FIZZI MINE é um pacote de comportamento (e às vezes um de recursos) gerado aqui,
// com as opções que a pessoa escolheu no site.

import { strToU8, zipSync } from 'fflate';

export type Files = Record<string, Uint8Array>;

export interface ModOption {
  key: string;
  label: string;
  type: 'number' | 'boolean';
  default: number | boolean;
  min?: number;
  max?: number;
  help?: string;
}

export type ModValues = Record<string, number | boolean>;

export interface PackOut {
  /** Nome do arquivo .mcpack (sem pasta). */
  name: string;
  files: Files;
}

export interface ModDef {
  id: string;
  icon: string;
  name: string;
  description: string;
  /** Linhas curtas do que o mod faz (aparece no cartão). */
  features: string[];
  options: ModOption[];
  /** Tem pacote de recursos também: baixa como .mcaddon. */
  addon?: boolean;
  /** false = aparece como "em breve". */
  ready: boolean;
  build?: (values: ModValues) => PackOut[] | Promise<PackOut[]>;
}

/**
 * Versão de cada mod (V1, V2, V3...). SUBA o número do mod sempre que ele mudar: é o que aparece no nome do pacote,
 * no arquivo baixado e no cartão do site.
 */
export const VERSOES: Record<string, number> = {
  lenhador: 1,
  replantio: 1,
  arrumar: 2,
  mochila: 2,
  quarry: 5,
  chunkloader: 1,
  carregador: 2,
  carrinho: 1,
  tocha: 3,
  teleportador: 2,
  anjo: 2,
  fornalha: 2,
  industrial: 4,
  holograma: 1,
  elevador: 3,
  // o guia fala de todos os mods: suba ele também quando o texto ou o craft de outro mod mudar
  guia: 13,
};

/**
 * Versão do manifest: [10 + V, dia, minuto do dia]. O Realm só troca um pacote quando a versão aumenta:
 * - 10 + V fica acima das versões antigas por data ([1 ou 2, dia, minuto]) e sobe junto com o V da tabela acima;
 * - dia (contado desde 1º/jan/2026) e minuto sobem sozinhos a cada download, para que baixar de novo (por exemplo,
 *   depois de mudar uma opção no site) também substitua o pacote, mesmo sem mudar o V.
 * O Minecraft só aceita números até 65535 em cada parte da versão: acima disso ele não consegue ler o pacote e mostra
 * "Falha ao importar 'Nome de pacote desconhecido'".
 */
export function packVersion(v: number, now = new Date()): [number, number, number] {
  const dia = Math.max(1, Math.floor((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(2026, 0, 1)) / 86_400_000) + 1);
  return [10 + v, Math.min(dia, 65535), now.getHours() * 60 + now.getMinutes()];
}

/** Nome da versão para o pacote e o arquivo: "V3". */
export function stamp(v: number): { label: string; file: string; num: number } {
  return { label: `V${v}`, file: `V${v}`, num: v };
}

export const json =(o: unknown) => strToU8(JSON.stringify(o, null, 2));

/** Troca "const NOME = valor;" no topo de um script pelo valor escolhido no site. */
export function setConst(src: string, name: string, value: number | boolean): string {
  const re = new RegExp(`^(const ${name} = )[^;]+;`, 'm');
  if (!re.test(src)) throw new Error(`constante ${name} não encontrada`);
  return src.replace(re, `$1${String(value)};`);
}

/**
 * Pacote de comportamento simples: um script só (scripts/main.js), com as constantes trocadas pelas opções.
 * O nome do arquivo e do pacote leva a versão (V1, V2...), e a versão interna sempre sobe (o Realm troca o antigo pelo novo).
 */
export function scriptPack(o: {
  file: string;
  name: string;
  description: string;
  headerUuid: string;
  scriptUuid: string;
  script: string;
  consts: string[];
  values: ModValues;
  /** Versão do mod (VERSOES). */
  versao: number;
}): PackOut[] {
  let main = o.script;
  for (const k of o.consts) main = setConst(main, k, o.values[k]);
  const version = packVersion(o.versao);
  const st = stamp(o.versao);
  const manifest = {
    format_version: 2,
    header: { name: `${o.name} ${st.label}`, description: `${o.description} Feito no FIZZI MINE. Versão ${st.num}.`, uuid: o.headerUuid, version, min_engine_version: [1, 21, 90] },
    modules: [{ type: 'script', language: 'javascript', uuid: o.scriptUuid, version, entry: 'scripts/main.js' }],
    dependencies: [{ module_name: '@minecraft/server', version: '2.0.0' }],
  };
  return [{ name: `${o.file}_${st.file}.mcpack`, files: { 'manifest.json': json(manifest), 'scripts/main.js': strToU8(main) } }];
}

export function defaults(mod: ModDef): ModValues {
  return Object.fromEntries(mod.options.map((o) => [o.key, o.default]));
}

/** Um .mcpack é um zip com o manifest.json na raiz. */
export function zipPack(p: PackOut): Uint8Array {
  return zipSync(p.files);
}

/** Um .mcaddon é um zip com vários .mcpack dentro: abre e instala todos de uma vez. */
export function zipAddon(packs: PackOut[]): Uint8Array {
  const files: Files = {};
  for (const p of packs) files[p.name] = zipPack(p);
  return zipSync(files);
}
