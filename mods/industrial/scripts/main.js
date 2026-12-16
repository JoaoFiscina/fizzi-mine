// Fizzi Fornalha Industrial — máquina que funde sozinha tudo o que está no baú da esquerda e guarda o resultado no baú da
// direita (Bedrock, só API estável; funciona no Realm).
//
// "Esquerda" e "direita" são vistas de frente para a máquina (a frente é a face virada para você quando você a coloca).
// Combustível: clique na máquina e converta o combustível da mão em "combustível" interno. Cada 1 de combustível funde
// 1 item, seja qual for a velocidade (o upgrade dá tempo, não economia). O botão "Retirar" devolve o combustível guardado
// como Combustível Concentrado (16 cada), que só esta máquina aceita de volta: nada se perde e ninguém troca madeira por carvão.
// Velocidade: 3x sem upgrade; upgrades de ferro reforçado 4,5x, ouro com blaze 8x e diamante com redstone 12x (em relação à
// fornalha comum). Agachado, clique na máquina com um upgrade na mão para instalar, ou com combustível na mão para
// converter (também há o menu).
// Só trabalha com o chunk carregado (alguém por perto ou um Fizzi Chunk Loader). Não gera XP.

import { world, system, ItemStack, GameMode } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";

// ---------------------------------------------------------------------
// CONFIGURAÇÃO
// ---------------------------------------------------------------------

const BLOCO = "fizzi:fornalha_industrial";
const CONCENTRADO = "fizzi:combustivel_concentrado";
/** Quanto tempo a fornalha comum leva por item (ticks) = o que 1 de combustível paga. */
const TICKS_POR_ITEM = 200;
/** Quanto combustível vale 1 Combustível Concentrado. */
const COMBUSTIVEL_CONCENTRADO = 16;
/** Máximo de combustível guardado numa máquina. */
const LIMITE_COMBUSTIVEL = 10000;
/** Itens fundidos por máquina a cada segundo, no máximo. */
const MAX_POR_CICLO = 8;
/** Máquinas conferidas por segundo (com mais que isso, elas se revezam). */
const LIMITE_MAQUINAS = 40;

const BAUS = new Set(["minecraft:chest", "minecraft:trapped_chest", "minecraft:barrel"]);

/** @type {{ nome: string, mult: number, item: string }[]} */
const NIVEIS = [
  { nome: "sem upgrade", mult: 3, item: "" },
  { nome: "Ferro reforçado", mult: 4.5, item: "fizzi:industrial_upgrade_1" },
  { nome: "Ouro com blaze", mult: 8, item: "fizzi:industrial_upgrade_2" },
  { nome: "Diamante com redstone", mult: 12, item: "fizzi:industrial_upgrade_3" },
];
const fmt = (/** @type {number} */ n) => String(Math.round(n * 10) / 10).replace(".", ",");

// ---------------------------------------------------------------------
// TABELAS (o jogo não conta as receitas da fornalha para o script, então elas ficam aqui)
// ---------------------------------------------------------------------

/**
 * O que a fornalha funde: [entrada, saída].
 * @type {[string, string][]}
 */
const FUNDIR = [
  ["iron_ore", "iron_ingot"], ["deepslate_iron_ore", "iron_ingot"], ["raw_iron", "iron_ingot"],
  ["copper_ore", "copper_ingot"], ["deepslate_copper_ore", "copper_ingot"], ["raw_copper", "copper_ingot"],
  ["gold_ore", "gold_ingot"], ["deepslate_gold_ore", "gold_ingot"], ["nether_gold_ore", "gold_ingot"], ["raw_gold", "gold_ingot"],
  ["ancient_debris", "netherite_scrap"],
  ["coal_ore", "coal"], ["deepslate_coal_ore", "coal"],
  ["lapis_ore", "lapis_lazuli"], ["deepslate_lapis_ore", "lapis_lazuli"],
  ["redstone_ore", "redstone"], ["deepslate_redstone_ore", "redstone"],
  ["diamond_ore", "diamond"], ["deepslate_diamond_ore", "diamond"],
  ["emerald_ore", "emerald"], ["deepslate_emerald_ore", "emerald"],
  ["quartz_ore", "quartz"],
  ["sand", "glass"], ["red_sand", "glass"],
  ["cobblestone", "stone"], ["cobbled_deepslate", "deepslate"], ["stone", "smooth_stone"],
  ["netherrack", "netherbrick"], ["clay_ball", "brick"], ["clay", "hardened_clay"],
  ["quartz_block", "smooth_quartz"], ["sandstone", "smooth_sandstone"], ["red_sandstone", "smooth_red_sandstone"],
  ["cactus", "green_dye"], ["kelp", "dried_kelp"], ["wet_sponge", "sponge"], ["chorus_fruit", "popped_chorus_fruit"],
  ["beef", "cooked_beef"], ["porkchop", "cooked_porkchop"], ["mutton", "cooked_mutton"],
  ["chicken", "cooked_chicken"], ["rabbit", "cooked_rabbit"], ["cod", "cooked_cod"], ["salmon", "cooked_salmon"],
  ["potato", "baked_potato"],
];
const RECEITAS = new Map(FUNDIR);

/** O que a fornalha faz com este item? (troncos viram carvão vegetal). @param {string} id */
function receita(id) {
  const n = id.replace(/^minecraft:/, "");
  const saida = RECEITAS.get(n);
  if (saida) return saida;
  if (/_(log|wood)$/.test(n)) return "charcoal";
  return undefined;
}

/** Quantos ticks cada combustível queima (os mesmos valores do jogo; 200 ticks = 1 item fundido). */
const COMBUSTIVEL = new Map([
  ["lava_bucket", 20000], ["coal_block", 16000], ["dried_kelp_block", 4000], ["blaze_rod", 2400],
  ["coal", 1600], ["charcoal", 1600],
  ["bamboo", 50], ["scaffolding", 50],
  ["stick", 100], ["bowl", 100], ["wooden_button", 100], ["mangrove_propagule", 100],
  ["wooden_door", 200],
  ["ladder", 300], ["crafting_table", 300], ["chest", 300], ["trapped_chest", 300], ["barrel", 300], ["bookshelf", 300],
  ["chiseled_bookshelf", 300], ["lectern", 300], ["loom", 300], ["composter", 300], ["noteblock", 300], ["jukebox", 300],
  ["daylight_detector", 300], ["cartography_table", 300], ["fletching_table", 300], ["smithing_table", 300],
  ["bow", 300], ["fishing_rod", 300], ["banner", 300],
  ["wooden_pressure_plate", 300], ["trapdoor", 300], ["fence_gate", 300],
  ["bamboo_block", 300], ["stripped_bamboo_block", 300], ["bamboo_mosaic", 300], ["bamboo_mosaic_stairs", 300], ["bamboo_mosaic_slab", 150],
]);

/** As madeiras do Overworld (as do Nether, crimson e warped, não queimam). */
const MADEIRAS = "oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|pale_oak|poplar|bamboo";
/** [padrão do id, ticks] para as variantes de cada madeira. @type {[RegExp, number][]} */
const MADEIRA_REGRAS = [
  [new RegExp(`^(stripped_)?(${MADEIRAS})_(log|wood)$`), 300],
  [new RegExp(`^(${MADEIRAS})_(planks|stairs|trapdoor|fence|fence_gate|pressure_plate|shelf)$`), 300],
  [new RegExp(`^(${MADEIRAS})_slab$`), 150],
  [new RegExp(`^(${MADEIRAS})_(door|sign|hanging_sign)$`), 200],
  [new RegExp(`^(${MADEIRAS})_button$`), 100],
  [/_sapling$/, 100],
  [/_(boat|chest_boat|raft|chest_raft)$/, 1200],
  [/^wooden_(sword|pickaxe|axe|shovel|hoe)$/, 200],
];

/** Quantos ticks este item queima aqui (0 = não é combustível). @param {string} id */
function queima(id) {
  if (id === CONCENTRADO) return COMBUSTIVEL_CONCENTRADO * TICKS_POR_ITEM;
  const n = id.replace(/^minecraft:/, "");
  const v = COMBUSTIVEL.get(n);
  if (v) return v;
  for (const [padrao, ticks] of MADEIRA_REGRAS) if (padrao.test(n)) return ticks;
  return 0;
}

// ---------------------------------------------------------------------
// ESTADO (guardado no mundo)
// ---------------------------------------------------------------------

/**
 * @typedef {{ dim: string, x: number, y: number, z: number, nivel: number, fuel: number, acc: number }} Maquina
 * fuel = combustível guardado em ticks (200 = 1 de combustível); acc = trabalho acumulado (ticks).
 * @typedef {import("@minecraft/server").Player} Player
 * @typedef {import("@minecraft/server").Dimension} Dimension
 * @typedef {import("@minecraft/server").Block} Block
 * @typedef {import("@minecraft/server").Container} Container
 */

/** @type {Map<string, Maquina>} */
const registro = new Map();
/** Quando cada uma foi conferida pela última vez. @type {Map<string, number>} */
const ultimo = new Map();
/** Quantas leituras seguidas viram o bloco trocado por outro (só soltamos o conteúdo na 2ª). @type {Map<string, number>} */
const ausentes = new Map();
/** O que cada uma está fazendo (só em memória, para o menu). @type {Map<string, string>} */
const estados = new Map();
/** Máquinas com mudança ainda não gravada. @type {Set<string>} */
const sujos = new Set();
let pronto = false;

const LISTA = "fi:lista";
const DIMS = /** @type {Record<string, string>} */ ({ "minecraft:overworld": "o", "minecraft:nether": "n", "minecraft:the_end": "e" });
/** Nome curto (o jogo limita o tamanho do nome de uma propriedade). */
const chave = (/** @type {string} */ dim, /** @type {{ x: number, y: number, z: number }} */ b) => `fi:${DIMS[dim] ?? dim.replace(/\W/g, "")}:${b.x},${b.y},${b.z}`;

function carregar() {
  if (pronto) return;
  /** @type {unknown} */
  let s;
  try {
    s = world.getDynamicProperty(LISTA);
  } catch {
    return; // o mundo ainda não deixa ler: tenta de novo no próximo ciclo (sem gravar nada por cima do que existe)
  }
  /** @type {string[]} */
  let lista = [];
  try {
    if (typeof s === "string") lista = JSON.parse(s);
  } catch {
    /* lista estragada: segue sem ela */
  }
  for (const k of lista)
    try {
      const v = world.getDynamicProperty(k);
      if (typeof v === "string") registro.set(k, JSON.parse(v));
    } catch {
      /* registro estragado: pula só ele, os outros continuam */
    }
  pronto = true;
}
const salvarLista = () => world.setDynamicProperty(LISTA, JSON.stringify([...registro.keys()]));
const salvar = (/** @type {string} */ k, /** @type {Maquina} */ t) => world.setDynamicProperty(k, JSON.stringify(t));

/** @param {string} k */
function remover(k) {
  registro.delete(k);
  ultimo.delete(k);
  ausentes.delete(k);
  estados.delete(k);
  sujos.delete(k);
  world.setDynamicProperty(k, undefined);
  salvarLista();
}

/** Acha a máquina daquele bloco ou cria o registro dela. @param {Dimension} dim @param {{ x: number, y: number, z: number }} b */
function achar(dim, b) {
  if (!pronto) carregar();
  if (!pronto) return undefined;
  const k = chave(dim.id, b);
  let t = registro.get(k);
  if (!t) {
    t = { dim: dim.id, x: b.x, y: b.y, z: b.z, nivel: 0, fuel: 0, acc: 0 };
    registro.set(k, t);
    salvar(k, t);
    salvarLista();
  }
  return { k, t };
}

// ---------------------------------------------------------------------
// LADOS: esquerda = entrada, direita = saída
// ---------------------------------------------------------------------

/** Para onde a frente aponta (o estado guarda a direção da face virada para o jogador). @type {Record<string, [number, number]>} */
const FRENTE = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };

/** @param {number} dx @param {number} dz */
const nomeDir = (dx, dz) => (dx > 0 ? "leste" : dx < 0 ? "oeste" : dz > 0 ? "sul" : "norte");

/** @param {Block} b */
function ladosDe(b) {
  try {
    const s = b.permutation.getState("minecraft:cardinal_direction");
    const f = typeof s === "string" ? FRENTE[s] : undefined;
    if (!f) return undefined;
    const [fx, fz] = f;
    // de frente para a máquina (olhando no sentido contrário ao da frente): a esquerda é (-fz, fx) e a direita é (fz, -fx)
    return {
      esq: { x: b.x - fz, y: b.y, z: b.z + fx, nome: nomeDir(-fz, fx) },
      dir: { x: b.x + fz, y: b.y, z: b.z - fx, nome: nomeDir(fz, -fx) },
    };
  } catch {
    return undefined;
  }
}

/** @param {Dimension} dim @param {{ x: number, y: number, z: number }} p @returns {Container | undefined} */
function containerEm(dim, p) {
  try {
    const b = dim.getBlock({ x: p.x, y: p.y, z: p.z });
    if (!b || !BAUS.has(b.typeId)) return undefined;
    return b.getComponent("minecraft:inventory")?.container ?? undefined;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------
// FUNDIÇÃO
// ---------------------------------------------------------------------

/**
 * Funde 1 item do baú da esquerda para o da direita.
 * @param {Container} esq @param {Container} dir @returns {"ok" | "vazio" | "cheio"}
 */
function fundirUm(esq, dir) {
  let achou = false;
  for (let i = 0; i < esq.size; i++) {
    const it = esq.getItem(i);
    if (!it) continue;
    const saida = receita(it.typeId);
    if (!saida) continue;
    let pronto1;
    try {
      pronto1 = new ItemStack(`minecraft:${saida}`, 1);
    } catch {
      continue; // id de saída que o jogo não conhece: ignora o item
    }
    achou = true;
    if (dir.addItem(pronto1)) continue; // saída cheia para este item: tenta outro
    if (it.amount > 1) {
      it.amount -= 1;
      esq.setItem(i, it);
    } else {
      esq.setItem(i, undefined);
    }
    return "ok";
  }
  return achou ? "cheio" : "vazio";
}

/** Solta o upgrade instalado e o combustível guardado (como Concentrado) no lugar da máquina. @param {Dimension} dim @param {Maquina} t */
function soltarTudo(dim, t) {
  const pos = { x: t.x + 0.5, y: t.y + 0.5, z: t.z + 0.5 };
  try {
    if (t.nivel > 0) dim.spawnItem(new ItemStack(NIVEIS[t.nivel].item, 1), pos);
    let n = Math.floor(t.fuel / (COMBUSTIVEL_CONCENTRADO * TICKS_POR_ITEM));
    while (n > 0) {
      const lote = Math.min(64, n);
      dim.spawnItem(new ItemStack(CONCENTRADO, lote), pos);
      n -= lote;
    }
  } catch {
    /* sem como soltar: o jogo avisa no log */
  }
}

/** @param {string} k @param {Maquina} t @param {number} agora */
function processar(k, t, agora) {
  const dim = world.getDimension(t.dim);
  const bloco = dim.getBlock({ x: t.x, y: t.y, z: t.z });
  if (!bloco) return; // chunk descarregado
  if (bloco.typeId !== BLOCO) {
    // sumiu sem passar por quebra (explosão, pistão...): o que estava dentro cai no lugar (na 2ª leitura seguida, por segurança)
    const n = (ausentes.get(k) ?? 0) + 1;
    if (n < 2) return void ausentes.set(k, n);
    soltarTudo(dim, t);
    remover(k);
    return;
  }
  ausentes.delete(k);
  // com muitas máquinas cada uma é conferida a cada N/40 segundos: o tempo desse intervalo ainda conta
  const dt = Math.min(20 * Math.ceil(registro.size / LIMITE_MAQUINAS) + 20, agora - (ultimo.get(k) ?? agora - 20));
  ultimo.set(k, agora);
  if (dt <= 0) return;

  const lados = ladosDe(bloco);
  const esq = lados && containerEm(dim, lados.esq);
  const dir = lados && containerEm(dim, lados.dir);
  if (!esq || !dir) {
    estados.set(k, !lados ? "sem direção (coloque de novo)" : !esq ? "sem baú de entrada" : "sem baú de saída");
    t.acc = Math.min(t.acc, TICKS_POR_ITEM);
    return;
  }
  if (t.fuel < TICKS_POR_ITEM) {
    estados.set(k, "sem combustível");
    t.acc = Math.min(t.acc, TICKS_POR_ITEM);
    return;
  }
  t.acc += dt * NIVEIS[t.nivel].mult;
  let feitos = 0;
  /** @type {"ok" | "vazio" | "cheio"} */
  let parou = "ok";
  while (t.acc >= TICKS_POR_ITEM && t.fuel >= TICKS_POR_ITEM && feitos < MAX_POR_CICLO) {
    parou = fundirUm(esq, dir);
    if (parou !== "ok") break;
    t.acc -= TICKS_POR_ITEM;
    t.fuel -= TICKS_POR_ITEM;
    feitos++;
  }
  if (feitos) sujos.add(k);
  if (parou !== "ok" || t.fuel < TICKS_POR_ITEM) t.acc = Math.min(t.acc, TICKS_POR_ITEM);
  estados.set(k, parou === "vazio" ? "esperando itens" : parou === "cheio" ? "baú de saída cheio" : t.fuel < TICKS_POR_ITEM ? "sem combustível" : "trabalhando");
}

// ---------------------------------------------------------------------
// AÇÕES DO MENU
// ---------------------------------------------------------------------

const criativo = (/** @type {Player} */ p) => p.getGameMode() === GameMode.Creative;

/** Entrega itens ao jogador; o que não couber cai aos pés dele. @param {Player} p @param {string} id @param {number} n */
function darItem(p, id, n) {
  const inv = p.getComponent("minecraft:inventory")?.container;
  while (n > 0) {
    const lote = Math.min(64, n);
    n -= lote;
    const pilha = new ItemStack(id, lote);
    // addItem devolve o que NÃO coube (ou nada, se coube tudo): só esse resto cai no chão
    const sobra = inv ? inv.addItem(pilha) : pilha;
    if (sobra) p.dimension.spawnItem(sobra, p.location);
  }
}

/**
 * Tira `n` itens de um espaço e confere no inventário se saiu mesmo. O combustível/upgrade só vale DEPOIS de isto dar
 * certo: se o jogo falhar no meio, o jogador perde o item, nunca ganha de graça.
 * @param {Container} inv @param {number} slot @param {string} id @param {number} n
 */
function consumir(inv, slot, id, n) {
  try {
    const it = inv.getItem(slot);
    if (!it || it.typeId !== id || it.amount < n) return false;
    const resto = it.amount - n;
    if (resto <= 0) {
      inv.setItem(slot, undefined);
    } else {
      it.amount = resto;
      inv.setItem(slot, it);
    }
    const depois = inv.getItem(slot);
    return (depois && depois.typeId === id ? depois.amount : 0) === resto;
  } catch {
    return false;
  }
}

/** Converte o combustível que está na mão (a pilha toda) em combustível guardado. @param {Player} p @param {Maquina} t */
function converterMao(p, t) {
  const inv = p.getComponent("minecraft:inventory")?.container;
  const slot = p.selectedSlotIndex;
  const it = inv?.getItem(slot);
  if (!inv || !it) return "§cSegure o combustível na mão e abra de novo.";
  const id = it.typeId;
  const v = queima(id);
  if (!v) return "§cEsse item não queima.";
  const cabe = Math.floor((LIMITE_COMBUSTIVEL * TICKS_POR_ITEM - t.fuel) / v);
  const n = Math.min(it.amount, cabe);
  if (n <= 0) return "§cO tanque está cheio.";
  if (!consumir(inv, slot, id, n)) return "§cNão consegui tirar o item da sua mão. Nada foi convertido.";
  t.fuel += n * v;
  if (id === "minecraft:lava_bucket") darItem(p, "minecraft:bucket", n);
  return `§a+${fmt((n * v) / TICKS_POR_ITEM)} de combustível (guardado: ${fmt(t.fuel / TICKS_POR_ITEM)}).`;
}

/** Devolve o combustível guardado como Combustível Concentrado (16 cada; o que sobrar fica). @param {Player} p @param {Maquina} t */
function retirar(p, t) {
  const n = Math.floor(t.fuel / (COMBUSTIVEL_CONCENTRADO * TICKS_POR_ITEM));
  if (n <= 0) return `§cPrecisa de pelo menos ${COMBUSTIVEL_CONCENTRADO} de combustível guardado.`;
  t.fuel -= n * COMBUSTIVEL_CONCENTRADO * TICKS_POR_ITEM; // primeiro tira do tanque, depois entrega
  darItem(p, CONCENTRADO, n);
  return `§aRetirou ${n} Combustível Concentrado (sobrou ${fmt(t.fuel / TICKS_POR_ITEM)}).`;
}

/**
 * Instala um upgrade e devolve o antigo. `daMao`: usa o que está na mão; senão, o melhor do inventário (se for melhor que o instalado).
 * @param {Player} p @param {Maquina} t @param {boolean} [daMao]
 */
function instalarUpgrade(p, t, daMao = false) {
  const inv = p.getComponent("minecraft:inventory")?.container;
  if (!inv) return "§cNão consegui ler o seu inventário.";
  const nivelDe = (/** @type {string} */ id) => NIVEIS.findIndex((x) => x.item !== "" && x.item === id);
  let melhor = -1;
  let slot = -1;
  if (daMao) {
    slot = p.selectedSlotIndex;
    const it = inv.getItem(slot);
    melhor = it ? nivelDe(it.typeId) : -1;
  } else {
    for (let i = 0; i < inv.size; i++) {
      const it = inv.getItem(i);
      if (!it) continue;
      const n = nivelDe(it.typeId);
      if (n > melhor) {
        melhor = n;
        slot = i;
      }
    }
  }
  if (melhor <= t.nivel) {
    return daMao
      ? `§cEsse upgrade não é melhor que o instalado (${NIVEIS[t.nivel].nome}, ${fmt(NIVEIS[t.nivel].mult)}x).`
      : "§cVocê não tem no inventário um upgrade melhor que o instalado.";
  }
  if (!consumir(inv, slot, NIVEIS[melhor].item, 1)) return "§cNão consegui tirar o upgrade do inventário. Nada foi instalado.";
  if (t.nivel > 0) darItem(p, NIVEIS[t.nivel].item, 1);
  t.nivel = melhor;
  return `§aUpgrade instalado: ${NIVEIS[melhor].nome} (${fmt(NIVEIS[melhor].mult)}x).`;
}

// ---------------------------------------------------------------------
// MENU
// ---------------------------------------------------------------------

/** Mostra o formulário; se o jogador estiver com outra tela aberta, tenta de novo. @param {Player} p @param {ActionFormData} f */
async function mostrar(p, f) {
  for (let i = 0; i < 5; i++) {
    const r = await f.show(p);
    if (String(r.cancelationReason) !== "UserBusy") return r;
    await system.waitTicks(10);
  }
  return undefined;
}

/** @param {string} k @param {Maquina} t @param {string} aviso */
function corpo(k, t, aviso) {
  const n = NIVEIS[t.nivel];
  let esqTxt = "?", dirTxt = "?";
  try {
    const bloco = world.getDimension(t.dim).getBlock({ x: t.x, y: t.y, z: t.z });
    const lados = bloco && ladosDe(bloco);
    if (lados) {
      const dim = world.getDimension(t.dim);
      esqTxt = `${lados.esq.nome}, ${containerEm(dim, lados.esq) ? "§abaú encontrado§r" : "§cnenhum baú§r"}`;
      dirTxt = `${lados.dir.nome}, ${containerEm(dim, lados.dir) ? "§abaú encontrado§r" : "§cnenhum baú§r"}`;
    } else {
      esqTxt = dirTxt = "§cdireção desconhecida (quebre e coloque de novo)§r";
    }
  } catch {
    /* chunk descarregado */
  }
  return [
    ...(aviso ? [aviso, ""] : []),
    `§lEstado:§r ${estados.get(k) ?? "aguardando"}`,
    `§lCombustível guardado:§r ${fmt(t.fuel / TICKS_POR_ITEM)} (cada 1 funde 1 item)`,
    `§lVelocidade:§r ${fmt(n.mult)}x (${n.nome})`,
    `§lEntrada (esquerda):§r ${esqTxt}`,
    `§lSaída (direita):§r ${dirTxt}`,
    ``,
    `§7Coloque o combustível na mão e use o primeiro botão. Agachado, clique na máquina com um upgrade ou um combustível na mão para instalar/converter direto.`,
  ].join("\n");
}

/** @param {Player} p @param {string} k */
async function menu(p, k) {
  let aviso = "";
  for (let rodada = 0; rodada < 40; rodada++) {
    const t = registro.get(k);
    if (!t) return;
    const f = new ActionFormData().title("🏭 Fornalha Industrial").body(corpo(k, t, aviso));
    f.button("🔥 Converter combustível da mão");
    f.button("📦 Retirar combustível (Concentrado)");
    f.button("⬆ Instalar upgrade");
    f.button("Fechar");
    const r = await mostrar(p, f);
    if (!r || r.canceled || r.selection === undefined || r.selection > 2) return;
    const atual = registro.get(k);
    if (!atual) return;
    aviso = r.selection === 0 ? converterMao(p, atual) : r.selection === 1 ? retirar(p, atual) : instalarUpgrade(p, atual);
    salvar(k, atual);
  }
}

// ---------------------------------------------------------------------
// EVENTOS
// ---------------------------------------------------------------------

world.afterEvents.worldLoad.subscribe(carregar);
system.run(() => {
  if (!pronto) carregar();
});

let vez = 0;
system.runInterval(() => {
  if (!pronto || !registro.size) return;
  const agora = system.currentTick;
  const lista = [...registro.entries()];
  const n = Math.min(lista.length, LIMITE_MAQUINAS);
  for (let i = 0; i < n; i++) {
    const [k, t] = lista[(vez + i) % lista.length];
    try {
      processar(k, t, agora);
    } catch {
      /* chunk descarregado ou erro do jogo: tenta de novo no próximo ciclo */
    }
  }
  vez = (vez + n) % lista.length;
  for (const k of sujos) {
    const t = registro.get(k);
    if (t) salvar(k, t);
  }
  sujos.clear();
}, 20);

// clicar abre o menu (agachado, o clique continua colocando blocos)
world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  if (ev.block.typeId !== BLOCO) return;
  const p = ev.player;
  const dim = ev.block.dimension;
  const b = { x: ev.block.x, y: ev.block.y, z: ev.block.z };
  if (p.isSneaking) {
    // agachado com um upgrade ou um combustível na mão: instala/converte direto, sem abrir o menu
    const naMao = ev.itemStack?.typeId;
    if (!naMao) return;
    const ehUpgrade = NIVEIS.some((x) => x.item !== "" && x.item === naMao);
    if (!ehUpgrade && !queima(naMao)) return;
    ev.cancel = true;
    if (!ev.isFirstEvent) return;
    system.run(() => {
      const a = achar(dim, b);
      if (!a) return;
      const aviso = ehUpgrade ? instalarUpgrade(p, a.t, true) : converterMao(p, a.t);
      salvar(a.k, a.t);
      p.onScreenDisplay.setActionBar(aviso);
    });
    return;
  }
  ev.cancel = true;
  if (!ev.isFirstEvent) return;
  system.run(() => {
    const a = achar(dim, b);
    if (a) menu(p, a.k).catch(() => {}); // o jogador pode sair do jogo com o menu aberto
  });
});

// colocou: registra e diz onde ficam a entrada e a saída
world.afterEvents.playerPlaceBlock.subscribe((ev) => {
  if (ev.block.typeId !== BLOCO) return;
  achar(ev.dimension, ev.block.location);
  const lados = ladosDe(ev.block);
  ev.player.onScreenDisplay.setActionBar(
    lados
      ? `§aFornalha Industrial: baú de entrada a ${lados.esq.nome}, baú de saída a ${lados.dir.nome}. Clique para abrir o menu.`
      : "§eFornalha Industrial colocada. Clique para abrir o menu.",
  );
});

// quebrou: o upgrade e o combustível guardado (em Concentrado) voltam
world.afterEvents.playerBreakBlock.subscribe((ev) => {
  if (ev.brokenBlockPermutation.type.id !== BLOCO) return;
  const k = chave(ev.dimension.id, ev.block.location);
  const t = registro.get(k);
  if (!t) return;
  if (!criativo(ev.player)) soltarTudo(ev.dimension, t);
  remover(k);
});
