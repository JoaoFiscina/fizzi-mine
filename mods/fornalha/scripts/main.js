// Fizzi Fornalha — kits que deixam uma fornalha comum mais rápida (Bedrock, só API estável; funciona no Realm).
//
// O jogo não deixa mudar a velocidade de uma fornalha. Então ela continua sendo a fornalha comum (mesma janela, mesmo
// funil, mesmo XP) e o script faz as fundições extras por ela: enquanto está acesa, a cada 200 ticks de "trabalho extra"
// ele passa 1 item da entrada para a saída e paga o combustível na mesma proporção (o ganho é tempo, não economia).
// Quem está com upgrade aparece pelo nome ao olhar para ela e por faíscas coloridas no topo (1 a 4, uma a mais por nível).

import { world, system, ItemStack, GameMode, MolangVariableMap } from "@minecraft/server";

// ---------------------------------------------------------------------
// CONFIGURAÇÃO (o site troca estes valores)
// ---------------------------------------------------------------------

/** Mostra o nome e o nível quando você olha para uma fornalha com upgrade. */
const MOSTRAR_NOME = true;
/** Faíscas coloridas no topo das fornalhas com upgrade. */
const PARTICULAS = true;

/** Quanto tempo a fornalha comum leva por item (ticks). */
const TICKS_POR_ITEM = 200;
/** Quantas fornalhas o script confere por segundo (o resto fica para a próxima rodada). */
const LIMITE_POR_CICLO = 40;
/** Até onde (em blocos) as faíscas aparecem. */
const ALCANCE_BRILHO = 40;

const FORNALHA = "minecraft:furnace";
const FORNALHA_ACESA = "minecraft:lit_furnace";
const ehFornalha = (/** @type {string} */ id) => id === FORNALHA || id === FORNALHA_ACESA;

/**
 * Os 4 níveis. `mult` = quantas vezes mais rápida que a fornalha comum.
 * @type {{ nome: string, mult: number, kit: string, cor: string, rgb: { red: number, green: number, blue: number } }[]}
 */
const NIVEIS = [
  { nome: "Cobre", mult: 1.5, kit: "fizzi:kit_fornalha_1", cor: "§6", rgb: { red: 0.9, green: 0.5, blue: 0.25 } },
  { nome: "Ferro", mult: 2, kit: "fizzi:kit_fornalha_2", cor: "§f", rgb: { red: 0.9, green: 0.9, blue: 0.95 } },
  { nome: "Ouro", mult: 3, kit: "fizzi:kit_fornalha_3", cor: "§e", rgb: { red: 1, green: 0.85, blue: 0.2 } },
  { nome: "Diamante", mult: 4, kit: "fizzi:kit_fornalha_4", cor: "§b", rgb: { red: 0.3, green: 0.95, blue: 1 } },
];
const NIVEL_DO_KIT = new Map(NIVEIS.map((n, i) => [n.kit, i]));
const fmt = (/** @type {number} */ n) => String(n).replace(".", ",");

// ---------------------------------------------------------------------
// TABELAS (o jogo não conta as receitas da fornalha para o script, então elas ficam aqui)
// ---------------------------------------------------------------------

/**
 * O que a fornalha funde: [entrada, saída, XP].
 * @type {[string, string, number][]}
 */
const FUNDIR = [
  ["iron_ore", "iron_ingot", 0.7], ["deepslate_iron_ore", "iron_ingot", 0.7], ["raw_iron", "iron_ingot", 0.7],
  ["copper_ore", "copper_ingot", 0.7], ["deepslate_copper_ore", "copper_ingot", 0.7], ["raw_copper", "copper_ingot", 0.7],
  ["gold_ore", "gold_ingot", 1], ["deepslate_gold_ore", "gold_ingot", 1], ["nether_gold_ore", "gold_ingot", 1], ["raw_gold", "gold_ingot", 1],
  ["ancient_debris", "netherite_scrap", 2],
  ["coal_ore", "coal", 0.1], ["deepslate_coal_ore", "coal", 0.1],
  ["lapis_ore", "lapis_lazuli", 0.2], ["deepslate_lapis_ore", "lapis_lazuli", 0.2],
  ["redstone_ore", "redstone", 0.3], ["deepslate_redstone_ore", "redstone", 0.3],
  ["diamond_ore", "diamond", 1], ["deepslate_diamond_ore", "diamond", 1],
  ["emerald_ore", "emerald", 1], ["deepslate_emerald_ore", "emerald", 1],
  ["quartz_ore", "quartz", 0.2],
  ["sand", "glass", 0.1], ["red_sand", "glass", 0.1],
  ["cobblestone", "stone", 0.1], ["cobbled_deepslate", "deepslate", 0.1], ["stone", "smooth_stone", 0.1],
  ["netherrack", "netherbrick", 0.1], ["clay_ball", "brick", 0.3], ["clay", "hardened_clay", 0.35],
  ["quartz_block", "smooth_quartz", 0.1], ["sandstone", "smooth_sandstone", 0.1], ["red_sandstone", "smooth_red_sandstone", 0.1],
  ["cactus", "green_dye", 1], ["kelp", "dried_kelp", 0.1], ["wet_sponge", "sponge", 0.15], ["chorus_fruit", "popped_chorus_fruit", 0.1],
  ["beef", "cooked_beef", 0.35], ["porkchop", "cooked_porkchop", 0.35], ["mutton", "cooked_mutton", 0.35],
  ["chicken", "cooked_chicken", 0.35], ["rabbit", "cooked_rabbit", 0.35], ["cod", "cooked_cod", 0.35], ["salmon", "cooked_salmon", 0.35],
  ["potato", "baked_potato", 0.35],
];
const RECEITAS = new Map(FUNDIR.map(([entrada, saida, xp]) => [entrada, { saida, xp }]));

/** O que a fornalha faz com este item? (troncos viram carvão vegetal). @param {string} id */
function receita(id) {
  const n = id.replace(/^minecraft:/, "");
  const r = RECEITAS.get(n);
  if (r) return r;
  if (/_(log|wood)$/.test(n)) return { saida: "charcoal", xp: 0.15 };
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

/** Quantos ticks este item queima como combustível (0 = não é combustível). @param {string} id */
function queima(id) {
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
 * @typedef {{ dim: string, x: number, y: number, z: number, nivel: number, acc: number, credito: number, xp: number }} Fornalha
 * acc = trabalho extra acumulado (ticks); credito = combustível já pago e ainda não usado (ticks); xp = XP guardado.
 */

/** @type {Map<string, Fornalha>} */
const registro = new Map();
/** Tick em que cada fornalha foi conferida pela última vez (só na memória). @type {Map<string, number>} */
const ultimo = new Map();
/** Fornalhas que mudaram e ainda precisam ser gravadas. @type {Set<string>} */
const sujos = new Set();
let pronto = false;

const LISTA = "fz:fornalhas";
const DIMS = /** @type {Record<string, string>} */ ({ "minecraft:overworld": "o", "minecraft:nether": "n", "minecraft:the_end": "e" });
/** Nome curto (o jogo limita o tamanho do nome de uma propriedade). */
const chave = (/** @type {string} */ dim, /** @type {{ x: number, y: number, z: number }} */ b) => `fz:f:${DIMS[dim] ?? dim.replace(/\W/g, "")}:${b.x},${b.y},${b.z}`;

function carregar() {
  try {
    const s = world.getDynamicProperty(LISTA);
    const lista = typeof s === "string" ? /** @type {string[]} */ (JSON.parse(s)) : [];
    for (const k of lista)
      try {
        const v = world.getDynamicProperty(k);
        if (typeof v === "string") registro.set(k, JSON.parse(v));
      } catch {
        /* registro estragado: pula só ele, os outros continuam */
      }
  } catch {
    /* mundo novo */
  }
  pronto = true;
}
const salvarLista = () => world.setDynamicProperty(LISTA, JSON.stringify([...registro.keys()]));
const salvar = (/** @type {string} */ k, /** @type {Fornalha} */ t) => world.setDynamicProperty(k, JSON.stringify(t));

/** @param {string} k */
function remover(k) {
  registro.delete(k);
  ultimo.delete(k);
  sujos.delete(k);
  world.setDynamicProperty(k, undefined);
  salvarLista();
}

// ---------------------------------------------------------------------
// FUNDIÇÃO EXTRA
// ---------------------------------------------------------------------

/**
 * Paga 1 item de combustível do espaço de combustível e guarda o tempo que ele queima como crédito.
 * @param {import("@minecraft/server").Container} inv @param {Fornalha} t
 */
function pagarCombustivel(inv, t) {
  const comb = inv.getItem(1);
  if (!comb) return false;
  const ticks = queima(comb.typeId);
  if (!ticks) return false;
  if (comb.typeId === "minecraft:lava_bucket") inv.setItem(1, new ItemStack("minecraft:bucket", 1));
  else if (comb.amount > 1) {
    comb.amount -= 1;
    inv.setItem(1, comb);
  } else inv.setItem(1, undefined);
  t.credito += ticks;
  return true;
}

/**
 * Faz UMA fundição extra: 1 item sai da entrada e vai para a saída. Deixa sempre 1 item na entrada (a fornalha comum
 * está cozinhando aquele) e só gasta combustível se a fundição acontece.
 * @param {import("@minecraft/server").Container} inv @param {Fornalha} t
 */
function fundirExtra(inv, t) {
  const entrada = inv.getItem(0);
  if (!entrada || entrada.amount < 2) return false;
  const r = receita(entrada.typeId);
  if (!r) return false;
  const saida = inv.getItem(2);
  const idSaida = `minecraft:${r.saida}`;
  if (saida && (saida.typeId !== idSaida || saida.amount >= saida.maxAmount)) return false;
  /** @type {import("@minecraft/server").ItemStack | undefined} */
  let novo;
  if (!saida) {
    try {
      novo = new ItemStack(idSaida, 1);
    } catch {
      return false; // o jogo não conhece o item de saída: não gasta nada
    }
  }
  if (t.credito < TICKS_POR_ITEM && !pagarCombustivel(inv, t)) return false;
  t.credito -= TICKS_POR_ITEM;
  entrada.amount -= 1;
  inv.setItem(0, entrada);
  if (saida) {
    saida.amount += 1;
    inv.setItem(2, saida);
  } else inv.setItem(2, novo);
  t.xp += r.xp;
  return true;
}

/** Ao quebrar ou sumir a fornalha: o kit do nível dela volta. */
function devolverKit(/** @type {import("@minecraft/server").Dimension} */ dim, /** @type {Fornalha} */ t) {
  dim.spawnItem(new ItemStack(NIVEIS[t.nivel].kit, 1), { x: t.x + 0.5, y: t.y + 0.5, z: t.z + 0.5 });
}

/**
 * Confere uma fornalha com upgrade (1 vez por segundo).
 * @param {string} k @param {Fornalha} t @param {number} agora
 */
function processar(k, t, agora) {
  const dim = world.getDimension(t.dim);
  const bloco = dim.getBlock(t);
  if (!bloco) return; // longe de todo mundo: fica como está
  if (!ehFornalha(bloco.typeId)) {
    // explodiu ou foi trocada por outro bloco sem passar por quebra de jogador
    devolverKit(dim, t);
    remover(k);
    return;
  }
  // com muitas fornalhas cada uma é conferida a cada N/40 segundos: o tempo desse intervalo ainda conta
  const dt = Math.min(20 * Math.ceil(registro.size / LIMITE_POR_CICLO) + 20, agora - (ultimo.get(k) ?? agora - 20));
  ultimo.set(k, agora);
  if (bloco.typeId !== FORNALHA_ACESA) {
    t.acc = 0;
    return;
  }
  const inv = bloco.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  const entrada = inv.getItem(0);
  if (!entrada || !receita(entrada.typeId)) {
    t.acc = 0;
    return;
  }
  t.acc += dt * (NIVEIS[t.nivel].mult - 1);
  let mudou = false;
  while (t.acc >= TICKS_POR_ITEM) {
    if (!fundirExtra(inv, t)) {
      t.acc = Math.min(t.acc, TICKS_POR_ITEM); // sem espaço ou combustível: não acumula para soltar tudo de uma vez
      break;
    }
    t.acc -= TICKS_POR_ITEM;
    mudou = true;
  }
  if (mudou) sujos.add(k);
}

// ---------------------------------------------------------------------
// USAR O KIT
// ---------------------------------------------------------------------

/** @param {import("@minecraft/server").Player} p */
const criativo = (p) => p.getGameMode() === GameMode.Creative;

/** Tira 1 kit da mão. @param {import("@minecraft/server").Player} p */
function gastarKit(p) {
  if (criativo(p)) return;
  const inv = p.getComponent("minecraft:inventory")?.container;
  const it = inv?.getItem(p.selectedSlotIndex);
  if (!inv || !it) return;
  if (it.amount > 1) {
    it.amount -= 1;
    inv.setItem(p.selectedSlotIndex, it);
  } else inv.setItem(p.selectedSlotIndex, undefined);
}

/** Entrega um kit ao jogador (ou solta no chão se o inventário estiver cheio). */
function darKit(/** @type {import("@minecraft/server").Player} */ p, /** @type {string} */ id, /** @type {import("@minecraft/server").Dimension} */ dim, /** @type {Fornalha} */ t) {
  const kit = new ItemStack(id, 1);
  const sobra = p.getComponent("minecraft:inventory")?.container?.addItem(kit);
  if (sobra) dim.spawnItem(sobra, { x: t.x + 0.5, y: t.y + 1, z: t.z + 0.5 });
}

/**
 * Aplica o kit na fornalha clicada.
 * @param {import("@minecraft/server").Player} p @param {import("@minecraft/server").Dimension} dim @param {{ x: number, y: number, z: number }} loc @param {number} nivel
 */
function aplicarKit(p, dim, loc, nivel) {
  const bloco = dim.getBlock(loc);
  if (!bloco || !ehFornalha(bloco.typeId)) return;
  const inv = bloco.getComponent("minecraft:inventory")?.container;
  if (!inv || inv.size < 3) {
    p.onScreenDisplay.setActionBar("§cNão consegui ler o inventário desta fornalha. O kit não foi usado.");
    return;
  }
  const k = chave(dim.id, loc);
  const atual = registro.get(k);
  const n = NIVEIS[nivel];
  // o jogador pode ter trocado de espaço entre o clique e agora: só vale se o kit ainda está na mão
  if (p.getComponent("minecraft:inventory")?.container?.getItem(p.selectedSlotIndex)?.typeId !== n.kit) return;
  if (atual && atual.nivel >= nivel) {
    const a = NIVEIS[atual.nivel];
    p.onScreenDisplay.setActionBar(`§eEsta fornalha já tem o upgrade de ${a.nome} (${fmt(a.mult)}x) ou melhor.`);
    return;
  }
  gastarKit(p);
  /** @type {Fornalha} */
  const t = { dim: dim.id, x: loc.x, y: loc.y, z: loc.z, nivel, acc: 0, credito: atual?.credito ?? 0, xp: atual?.xp ?? 0 };
  if (atual && !criativo(p)) darKit(p, NIVEIS[atual.nivel].kit, dim, t); // o kit antigo volta
  registro.set(k, t);
  salvar(k, t);
  salvarLista();
  p.onScreenDisplay.setActionBar(`${n.cor}Fornalha de ${n.nome} pronta: ${fmt(n.mult)}x mais rápida.`);
  p.playSound("random.anvil_use", { volume: 0.6, pitch: 1.2 });
  brilhar(dim, t, 6);
}

/** Entrega o XP que a fornalha guardou ao jogador que abre ela. */
function entregarXp(/** @type {import("@minecraft/server").Player} */ p, /** @type {string} */ k) {
  const t = registro.get(k);
  if (!t || t.xp < 1) return;
  const n = Math.floor(t.xp);
  t.xp -= n;
  sujos.add(k);
  p.addExperience(n);
  p.playSound("random.orb", { volume: 0.4 });
}

// o clique numa fornalha: com um kit na mão aplica o upgrade (sem abrir a janela); sem kit, só entrega o XP guardado
world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  if (!ehFornalha(ev.block.typeId)) return;
  const nivel = ev.itemStack ? NIVEL_DO_KIT.get(ev.itemStack.typeId) : undefined;
  const p = ev.player, dim = ev.block.dimension, loc = ev.block.location;
  if (nivel !== undefined) {
    ev.cancel = true; // com um kit na mão a janela nunca abre (nem com o botão segurado); o upgrade vale só no primeiro clique
    if (ev.isFirstEvent) system.run(() => aplicarKit(p, dim, loc, nivel));
    return;
  }
  if (!ev.isFirstEvent) return;
  const k = chave(dim.id, loc);
  if (registro.has(k)) system.run(() => entregarXp(p, k));
});

// quebrou a fornalha: o kit volta e o XP guardado vai para quem quebrou
world.afterEvents.playerBreakBlock.subscribe((ev) => {
  if (!ehFornalha(ev.brokenBlockPermutation.type.id)) return;
  const k = chave(ev.dimension.id, ev.block.location);
  const t = registro.get(k);
  if (!t) return;
  if (!criativo(ev.player)) {
    devolverKit(ev.dimension, t);
    if (t.xp >= 1) ev.player.addExperience(Math.floor(t.xp));
  }
  remover(k);
});

// ---------------------------------------------------------------------
// INDICADORES (como saber qual fornalha tem upgrade)
// ---------------------------------------------------------------------

/** @type {(import("@minecraft/server").MolangVariableMap | undefined)[]} */
const mapas = [];
function mapaCor(/** @type {number} */ nivel) {
  let m = mapas[nivel];
  if (!m) {
    m = new MolangVariableMap();
    m.setColorRGB("variable.color", NIVEIS[nivel].rgb);
    mapas[nivel] = m;
  }
  return m;
}
const CANTOS = [[0.15, 0.15], [0.85, 0.15], [0.85, 0.85], [0.15, 0.85]];

/** Faíscas no topo: uma a mais por nível (1 cobre ... 4 diamante). @param {import("@minecraft/server").Dimension} dim @param {Fornalha} t @param {number} [extra] */
function brilhar(dim, t, extra = 0) {
  const mapa = mapaCor(t.nivel);
  for (let i = 0; i < t.nivel + 1; i++) {
    for (let j = 0; j <= extra; j++)
      try {
        dim.spawnParticle("minecraft:colored_flame_particle", { x: t.x + CANTOS[i][0], y: t.y + 1.05 + Math.random() * (extra ? 0.6 : 0.1), z: t.z + CANTOS[i][1] }, mapa);
      } catch {
        return; // o jogo não tem essa partícula: segue sem faíscas
      }
  }
}

system.runInterval(() => {
  if (!pronto || !registro.size) return;
  const jogadores = world.getAllPlayers();
  if (MOSTRAR_NOME)
    for (const p of jogadores) {
      try {
        const b = p.getBlockFromViewDirection({ maxDistance: 6 })?.block;
        if (!b || !ehFornalha(b.typeId)) continue;
        const t = registro.get(chave(b.dimension.id, b.location));
        if (!t) continue;
        const n = NIVEIS[t.nivel];
        p.onScreenDisplay.setActionBar(`${n.cor}Fornalha de ${n.nome} §7- ${fmt(n.mult)}x mais rápida`);
      } catch {
        /* sem bloco na mira */
      }
    }
  if (!PARTICULAS) return;
  for (const t of registro.values()) {
    const perto = jogadores.some((p) => {
      if (p.dimension.id !== t.dim) return false;
      const dx = p.location.x - t.x, dy = p.location.y - t.y, dz = p.location.z - t.z;
      return dx * dx + dy * dy + dz * dz <= ALCANCE_BRILHO * ALCANCE_BRILHO;
    });
    if (perto)
      try {
        brilhar(world.getDimension(t.dim), t);
      } catch {
        /* dimensão indisponível */
      }
  }
}, 10);

// ---------------------------------------------------------------------
// INÍCIO E CICLO (1 vez por segundo)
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
  const n = Math.min(lista.length, LIMITE_POR_CICLO);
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
