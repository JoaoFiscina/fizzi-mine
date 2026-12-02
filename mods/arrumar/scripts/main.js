// =====================================================================
// Fizzi Arrumar — agachado, clique num baú com um graveto: junta as pilhas e ordena tudo.
// Usa somente a Script API ESTÁVEL (@minecraft/server 2.0.0): funciona em Realms.
// =====================================================================

import { world, system } from "@minecraft/server";

// ---------------------------------------------------------------------
// CONFIGURAÇÃO (o site FIZZI MINE troca estes valores pelas opções escolhidas)
// ---------------------------------------------------------------------

/** Antes de arrumar, manda para o baú os itens do seu inventário que o baú já tem (a barra de atalho fica). */
const DEPOSITAR_IGUAIS = false;

/** Agachado, usar o graveto no ar arruma o seu próprio inventário (a barra de atalho fica como está). */
const ARRUMAR_MEU_INVENTARIO = true;

// ---------------------------------------------------------------------

const GATILHO = "minecraft:stick";
const BAUS = /^minecraft:(chest|trapped_chest|barrel|[a-z_]*shulker_box)$/;
/** Slots do inventário do jogador fora da barra de atalho. */
const INV_DE = 9;
const INV_ATE = 36;

/**
 * @typedef {import("@minecraft/server").Player} Player
 * @typedef {import("@minecraft/server").Container} Container
 * @typedef {import("@minecraft/server").ItemStack} ItemStack
 * @typedef {import("@minecraft/server").Dimension} Dimension
 */

/** Junta pilhas iguais e ordena por tipo, nos slots [de, ate). @param {Container} c @param {number} de @param {number} ate */
function arrumar(c, de, ate) {
  /** @type {ItemStack[]} */
  const juntos = [];
  for (let i = de; i < ate; i++) {
    const it = c.getItem(i);
    if (!it) continue;
    let resto = it.amount;
    for (const m of juntos) {
      if (m.amount >= m.maxAmount || !m.isStackableWith(it)) continue;
      const q = Math.min(m.maxAmount - m.amount, resto);
      m.amount += q;
      resto -= q;
      if (!resto) break;
    }
    if (resto) {
      const novo = it.clone();
      novo.amount = resto;
      juntos.push(novo);
    }
  }
  juntos.sort((a, b) => a.typeId.localeCompare(b.typeId) || b.amount - a.amount);
  for (let i = de; i < ate; i++) c.setItem(i, juntos[i - de]);
  return juntos.length;
}

/** @param {Player} p @param {string} msg */
function aviso(p, msg) {
  try {
    p.onScreenDisplay.setActionBar(msg);
  } catch {
    /* jogador saiu */
  }
}

// agachado + graveto num baú/barril/shulker: deposita os iguais e arruma
world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  if (!ev.player.isSneaking || ev.itemStack?.typeId !== GATILHO || !BAUS.test(ev.block.typeId)) return;
  ev.cancel = true;
  if (!ev.isFirstEvent) return;
  const jogador = ev.player;
  const dim = ev.block.dimension;
  const loc = { x: ev.block.location.x, y: ev.block.location.y, z: ev.block.location.z };
  system.run(() => arrumarBau(jogador, dim, loc));
});

/** @param {Player} jogador @param {Dimension} dim @param {{ x: number, y: number, z: number }} loc */
function arrumarBau(jogador, dim, loc) {
  const bau = dim.getBlock(loc)?.getComponent("minecraft:inventory")?.container;
  if (!bau) return aviso(jogador, "§cNão consegui abrir este baú");
  let guardados = 0;
  const inv = jogador.getComponent("minecraft:inventory")?.container;
  if (DEPOSITAR_IGUAIS && inv) {
    const tem = new Set();
    for (let i = 0; i < bau.size; i++) {
      const it = bau.getItem(i);
      if (it) tem.add(it.typeId);
    }
    for (let i = INV_DE; i < Math.min(INV_ATE, inv.size); i++) {
      const it = inv.getItem(i);
      if (!it || !tem.has(it.typeId)) continue;
      const antes = it.amount;
      const sobra = bau.addItem(it);
      inv.setItem(i, sobra);
      guardados += antes - (sobra?.amount ?? 0);
    }
  }
  arrumar(bau, 0, bau.size);
  aviso(jogador, `§a📦 Baú arrumado${guardados ? ` · ${guardados} itens guardados` : ""}`);
}

// agachado + graveto no ar: arruma o próprio inventário
world.afterEvents.itemUse.subscribe((ev) => {
  if (!ARRUMAR_MEU_INVENTARIO || ev.itemStack.typeId !== GATILHO || !ev.source.isSneaking) return;
  const inv = ev.source.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  arrumar(inv, INV_DE, Math.min(INV_ATE, inv.size));
  aviso(ev.source, "§a🎒 Inventário arrumado");
});
