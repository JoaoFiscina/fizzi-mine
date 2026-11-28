// =====================================================================
// Fizzi Replantio — colha com o botão direito (mão ou enxada) ou quebrando: a plantação madura é replantada sozinha.
// Usa somente a Script API ESTÁVEL (@minecraft/server 2.0.0): funciona em Realms.
// =====================================================================

import { world, system, BlockPermutation, ItemStack } from "@minecraft/server";

// ---------------------------------------------------------------------
// CONFIGURAÇÃO (o site FIZZI MINE troca estes valores pelas opções escolhidas)
// ---------------------------------------------------------------------

/** Botão direito numa plantação madura colhe e replanta (com a mão: de graça; com a enxada: gasta a enxada). */
const COLHER_COM_CLIQUE = true;

/** Replantar gasta 1 semente (primeiro das que caíram, depois do inventário). false = de graça. */
const EXIGIR_SEMENTE = true;

/** Não deixa quebrar plantação que ainda não está madura (agachado quebra mesmo assim). */
const PROTEGER_VERDES = true;

/** Agachado: quebra normal, sem replantar (para tirar a plantação de vez). */
const AGACHAR_DESATIVA = true;

// ---------------------------------------------------------------------

/** Número inteiro de a até b. @param {number} a @param {number} b */
const sorteio = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

/**
 * Plantações do Bedrock: estado de crescimento, valor quando madura, semente e solo.
 * colheita: o que cai, caso o comando /loot não funcione (sorteio parecido com o do jogo).
 * @type {Record<string, { estado: string, max: number, semente: string, solo: string, colheita: () => [string, number][] }>}
 */
const PLANTAS = {
  "minecraft:wheat": { estado: "growth", max: 7, semente: "minecraft:wheat_seeds", solo: "minecraft:farmland", colheita: () => [["minecraft:wheat", 1], ["minecraft:wheat_seeds", sorteio(1, 3)]] },
  "minecraft:carrots": { estado: "growth", max: 7, semente: "minecraft:carrot", solo: "minecraft:farmland", colheita: () => [["minecraft:carrot", sorteio(2, 5)]] },
  "minecraft:potatoes": { estado: "growth", max: 7, semente: "minecraft:potato", solo: "minecraft:farmland", colheita: () => [["minecraft:potato", sorteio(2, 5)], ["minecraft:poisonous_potato", Math.random() < 0.02 ? 1 : 0]] },
  "minecraft:beetroot": { estado: "growth", max: 7, semente: "minecraft:beetroot_seeds", solo: "minecraft:farmland", colheita: () => [["minecraft:beetroot", 1], ["minecraft:beetroot_seeds", sorteio(1, 3)]] },
  "minecraft:nether_wart": { estado: "age", max: 3, semente: "minecraft:nether_wart", solo: "minecraft:soul_sand", colheita: () => [["minecraft:nether_wart", sorteio(2, 4)]] },
};

/**
 * @typedef {import("@minecraft/server").Player} Player
 * @typedef {import("@minecraft/server").Dimension} Dimension
 * @typedef {import("@minecraft/server").BlockPermutation} Permutacao
 * @typedef {{ x: number, y: number, z: number }} V3
 */

/** @param {Permutacao} perm */
function madura(perm) {
  const info = PLANTAS[perm.type.id];
  if (!info) return false;
  const v = perm.getState(/** @type {any} */ (info.estado));
  return typeof v === "number" && v >= info.max;
}

/** @param {Player} p @param {string} msg */
function aviso(p, msg) {
  try {
    p.onScreenDisplay.setActionBar(msg);
  } catch {
    /* jogador saiu */
  }
}

// botão direito numa plantação madura: colhe e replanta
world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  if (!COLHER_COM_CLIQUE || !madura(ev.block.permutation)) return;
  ev.cancel = true;
  if (!ev.isFirstEvent) return;
  const jogador = ev.player;
  const dim = ev.block.dimension;
  const loc = { x: ev.block.location.x, y: ev.block.location.y, z: ev.block.location.z };
  system.run(() => colher(jogador, dim, loc));
});

/** @param {Player} jogador @param {Dimension} dim @param {V3} loc */
function colher(jogador, dim, loc) {
  const bloco = dim.getBlock(loc);
  if (!bloco || !madura(bloco.permutation)) return;
  const id = bloco.typeId;
  const info = PLANTAS[id];
  const centro = { x: loc.x + 0.5, y: loc.y + 0.25, z: loc.z + 0.5 };
  // o que cai: o /loot do jogo (respeita Fortuna da enxada); se não der, o sorteio da tabela
  let caiu = false;
  try {
    caiu = jogador.runCommand(`loot spawn ${centro.x} ${centro.y} ${centro.z} mine ${loc.x} ${loc.y} ${loc.z} mainhand`).successCount > 0;
  } catch {
    caiu = false;
  }
  if (!caiu)
    for (const [item, n] of info.colheita()) {
      try {
        if (n > 0) dim.spawnItem(new ItemStack(item, n), centro);
      } catch {
        /* item que não existe nesta versão */
      }
    }
  if (!EXIGIR_SEMENTE || gastarSemente(jogador, dim, loc, info.semente)) bloco.setPermutation(BlockPermutation.resolve(id, { [info.estado]: 0 }));
  else {
    bloco.setType("minecraft:air");
    aviso(jogador, "§c🌱 Sem semente para replantar");
  }
  try {
    dim.playSound("dig.grass", centro);
  } catch {
    /* sem som */
  }
  gastarEnxada(jogador);
}

/** Enxada na mão perde 1 de durabilidade (Inquebrável reduz a chance, como no jogo). @param {Player} jogador */
function gastarEnxada(jogador) {
  const inv = jogador.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  const slot = jogador.selectedSlotIndex;
  const it = inv.getItem(slot);
  if (!it || !it.typeId.endsWith("_hoe")) return;
  const dur = it.getComponent("minecraft:durability");
  if (!dur) return;
  const inquebravel = it.getComponent("minecraft:enchantable")?.getEnchantment("unbreaking")?.level ?? 0;
  if (Math.random() >= 1 / (inquebravel + 1)) return;
  if (dur.damage + 1 >= dur.maxDurability) {
    inv.setItem(slot, undefined);
    try {
      jogador.playSound("random.break");
    } catch {
      /* sem som */
    }
    return;
  }
  dur.damage += 1;
  inv.setItem(slot, it);
}

// plantação verde: não quebra (a não ser agachado)
world.beforeEvents.playerBreakBlock.subscribe((ev) => {
  if (!PROTEGER_VERDES || ev.player.isSneaking) return;
  const perm = ev.block.permutation;
  if (!PLANTAS[perm.type.id] || madura(perm)) return;
  ev.cancel = true;
  const p = ev.player;
  system.run(() => aviso(p, "§e🌱 Ainda não está madura §7(agache para quebrar mesmo assim)"));
});

// madura: deixa quebrar (cai tudo normal) e replanta logo em seguida
world.afterEvents.playerBreakBlock.subscribe((ev) => {
  const perm = ev.brokenBlockPermutation;
  const info = PLANTAS[perm.type.id];
  if (!info || !madura(perm)) return;
  if (AGACHAR_DESATIVA && ev.player.isSneaking) return;
  const dim = ev.dimension;
  const loc = { x: ev.block.location.x, y: ev.block.location.y, z: ev.block.location.z };
  const jogador = ev.player;
  // espera os itens caírem no chão
  system.runTimeout(() => replantar(jogador, dim, loc, perm.type.id), 2);
});

/** @param {Player} jogador @param {Dimension} dim @param {V3} loc @param {string} id */
function replantar(jogador, dim, loc, id) {
  const info = PLANTAS[id];
  const bloco = dim.getBlock(loc);
  const solo = dim.getBlock({ x: loc.x, y: loc.y - 1, z: loc.z });
  if (!bloco || !bloco.isAir || solo?.typeId !== info.solo) return;
  if (EXIGIR_SEMENTE && !gastarSemente(jogador, dim, loc, info.semente)) {
    aviso(jogador, "§c🌱 Sem semente para replantar");
    return;
  }
  bloco.setPermutation(BlockPermutation.resolve(id, { [info.estado]: 0 }));
}

/** Tira 1 semente: primeiro das que caíram no chão, depois do inventário. @param {Player} jogador @param {Dimension} dim @param {V3} loc @param {string} semente */
function gastarSemente(jogador, dim, loc, semente) {
  const centro = { x: loc.x + 0.5, y: loc.y + 0.5, z: loc.z + 0.5 };
  for (const e of dim.getEntities({ type: "minecraft:item", location: centro, maxDistance: 2 })) {
    const st = e.getComponent("minecraft:item")?.itemStack;
    if (!st || st.typeId !== semente) continue;
    const onde = e.location;
    e.remove();
    if (st.amount > 1) {
      st.amount -= 1;
      dim.spawnItem(st, onde);
    }
    return true;
  }
  const inv = jogador.getComponent("minecraft:inventory")?.container;
  if (!inv) return false;
  for (let i = 0; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (!it || it.typeId !== semente) continue;
    if (it.amount > 1) {
      it.amount -= 1;
      inv.setItem(i, it);
    } else inv.setItem(i, undefined);
    return true;
  }
  return false;
}
