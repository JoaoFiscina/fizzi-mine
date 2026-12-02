// Fizzi Carrinho a Vapor — vagoneta com motor a carvão, mais rápida que a normal, com até 3 caldeiras de velocidade
// (Bedrock, só API estável; funciona no Realm).
//
// Clique num trilho com o Carrinho a vapor para colocar. Clique nele com carvão para abastecer e com uma Caldeira para
// instalar (até 3). Clique com a mão vazia para entrar. Dentro: ande para a frente (W / analógico) para acelerar na
// direção que você olha, para trás (S) para frear. Bata no carrinho para pegar de volta: ele volta com as caldeiras e o
// carvão que tinha.
//
// Gasto justo: 1 carvão rende BLOCOS_POR_CARVAO blocos com o motor ligado; cada caldeira tira 10 blocos disso.
// Velocidade máxima: 1,5× a vagoneta normal; 2×, 2,5× e 3× com 1, 2 e 3 caldeiras. Nas curvas ele segura a velocidade
// da vagoneta normal para não sair do trilho. Só gasta carvão enquanto o motor empurra.

import { world, system, ItemStack, Player } from "@minecraft/server";

// ---------------------------------------------------------------------
// CONFIGURAÇÃO (o site troca estes valores)
// ---------------------------------------------------------------------

/** Quantos blocos 1 carvão rende, sem caldeiras. */
const BLOCOS_POR_CARVAO = 150;

/** Cada caldeira tira estes blocos do rendimento do carvão. */
const REDUCAO_POR_CALDEIRA = 10;
const MAX_CALDEIRAS = 3;
/** Velocidade máxima (blocos por tick) por número de caldeiras; a vagoneta normal é 0,4. Igual ao rail_movement. */
const VELOCIDADE = [0.6, 0.8, 1.0, 1.2];
/** Nas curvas não passa da vagoneta normal. */
const VELOCIDADE_CURVA = 0.4;
/** Quanto o motor acelera por tick. */
const ACELERACAO = 0.03;
/** Carvões que cabem no carrinho. */
const TANQUE_MAX = 64;

const ENTIDADE = "fizzi:vagoneta_vapor";
const ITEM = "fizzi:carrinho_vapor";
const CALDEIRA = "fizzi:caldeira";
const TRILHOS = new Set(["minecraft:rail", "minecraft:golden_rail", "minecraft:detector_rail", "minecraft:activator_rail"]);

/** Combustível: quantos carvões vale cada item (como na fornalha). */
const COMBUSTIVEL = /** @type {Record<string, number>} */ ({
  "minecraft:coal": 1,
  "minecraft:charcoal": 1,
  "minecraft:coal_block": 10,
  "minecraft:blaze_rod": 1.5,
});

/**
 * @typedef {import("@minecraft/server").Entity} Entity
 * @typedef {import("@minecraft/server").Vector3} V3
 * @typedef {{ nivel: number, tanque: number, dim: string, loc: V3 }} Estado
 */

// ---------------------------------------------------------------------
// ESTADO (fica no próprio carrinho, em propriedades dinâmicas)
// ---------------------------------------------------------------------

/** Carrinhos carregados. @type {Map<string, Entity>} */
const carrinhos = new Map();
/** Último estado conhecido de cada carrinho (para devolver o item se o jogo quebrar o carrinho). @type {Map<string, Estado>} */
const ultimo = new Map();

const nivelDe = (/** @type {Entity} */ e) => Math.max(0, Math.min(MAX_CALDEIRAS, Number(e.getDynamicProperty("fizzi:nivel") ?? 0)));
const tanqueDe = (/** @type {Entity} */ e) => Math.max(0, Number(e.getDynamicProperty("fizzi:tanque") ?? 0));
const rende = (/** @type {number} */ nivel) => Math.max(1, BLOCOS_POR_CARVAO - REDUCAO_POR_CALDEIRA * nivel);

/** @param {Entity} e @param {number} nivel @param {number} tanque */
function definir(e, nivel, tanque) {
  e.setDynamicProperty("fizzi:nivel", nivel);
  e.setDynamicProperty("fizzi:tanque", tanque);
  e.triggerEvent(`fizzi:nivel_${nivel}`); // troca a velocidade máxima do trilho
  lembrar(e);
}

/** @param {Entity} e */
function lembrar(e) {
  ultimo.set(e.id, { nivel: nivelDe(e), tanque: tanqueDe(e), dim: e.dimension.id, loc: e.location });
}

// procura os carrinhos carregados a cada segundo
system.runInterval(() => {
  for (const id of ["overworld", "nether", "the_end"]) {
    try {
      for (const e of world.getDimension(id).getEntities({ type: ENTIDADE })) carrinhos.set(e.id, e);
    } catch {
      /* dimensão sem ninguém */
    }
  }
}, 20);

// ---------------------------------------------------------------------
// MOTOR (a cada tick)
// ---------------------------------------------------------------------

/** Trilho embaixo do carrinho (ou nada). @param {Entity} e */
function trilho(e) {
  const l = e.location;
  for (const dy of [0, -1]) {
    try {
      const b = e.dimension.getBlock({ x: Math.floor(l.x), y: Math.floor(l.y) + dy, z: Math.floor(l.z) });
      if (b && TRILHOS.has(b.typeId)) return b;
    } catch {
      /* fora do mundo */
    }
  }
  return undefined;
}

/** Direção do trilho: 0 norte-sul, 1 leste-oeste, 2 curva. @param {import("@minecraft/server").Block} b */
function eixo(b) {
  const d = Number(b.permutation.getState(/** @type {any} */ ("rail_direction")) ?? 0);
  if (d === 0 || d === 4 || d === 5) return 0;
  if (d === 1 || d === 2 || d === 3) return 1;
  return 2;
}

system.runInterval(() => {
  const tick = system.currentTick;
  for (const [id, e] of carrinhos) {
    if (!e.isValid) {
      carrinhos.delete(id);
      continue;
    }
    const v = e.getVelocity();
    const s = Math.hypot(v.x, v.z);
    const b = trilho(e);
    const nivel = nivelDe(e);
    let tanque = tanqueDe(e);
    let motor = false;

    const p = e.getComponent("minecraft:rideable")?.getRiders().find((r) => r instanceof Player);
    if (p instanceof Player && b) {
      const mv = p.inputInfo.getMovementVector();
      const olhar = p.getViewDirection();
      const ol = Math.hypot(olhar.x, olhar.z) || 1;
      const ox = olhar.x / ol, oz = olhar.z / ol;
      if (mv.y > 0.3) {
        // direção do empurrão: a do movimento, ou a do trilho para onde você olha
        let dx = 0, dz = 0;
        if (s > 0.02) {
          const sinal = v.x * ox + v.z * oz >= 0 ? 1 : -1;
          dx = (v.x / s) * sinal;
          dz = (v.z / s) * sinal;
        } else {
          const ax = eixo(b);
          if (ax === 0 || (ax === 2 && Math.abs(oz) >= Math.abs(ox))) dz = Math.sign(oz) || 1;
          else dx = Math.sign(ox) || 1;
        }
        const indoContra = s > 0.02 && v.x * dx + v.z * dz < 0;
        if (tanque <= 0) {
          if (tick % 20 === 0) p.onScreenDisplay.setActionBar("§c🚂 Sem carvão: clique no carrinho com carvão (saia dele antes).");
        } else if (indoContra) {
          e.applyImpulse({ x: -v.x * 0.2, y: 0, z: -v.z * 0.2 }); // olhando para trás: freia antes de voltar
        } else {
          const max = eixo(b) === 2 ? VELOCIDADE_CURVA : VELOCIDADE[nivel];
          if (s < max) e.applyImpulse({ x: dx * Math.min(ACELERACAO, max - s), y: 0, z: dz * Math.min(ACELERACAO, max - s) });
          motor = true;
          tanque = Math.max(0, tanque - Math.max(s, 0.05) / rende(nivel));
        }
      } else if (mv.y < -0.3 && s > 0.01) {
        e.applyImpulse({ x: -v.x * 0.15, y: 0, z: -v.z * 0.15 }); // freio
      }
      if (tick % 10 === 0) {
        const kmh = Math.round(s * 20 * 10) / 10;
        p.onScreenDisplay.setActionBar(
          `🚂 ${kmh} blocos/s · 🔥 ${Math.floor(tanque)} carvões (~${Math.floor(tanque * rende(nivel))} blocos) · caldeiras ${nivel}/${MAX_CALDEIRAS} · frente acelera, trás freia`,
        );
      }
    }

    // curva: segura a velocidade para não sair do trilho
    if (b && eixo(b) === 2 && s > VELOCIDADE_CURVA + 0.05) {
      const k = 1 - VELOCIDADE_CURVA / s;
      e.applyImpulse({ x: -v.x * k, y: 0, z: -v.z * k });
    }

    if (motor && tick % 4 === 0) {
      const l = e.location;
      try {
        e.dimension.spawnParticle("minecraft:basic_smoke_particle", { x: l.x, y: l.y + 1.1, z: l.z });
      } catch {
        /* partícula indisponível */
      }
    }
    if (tanque !== tanqueDe(e) && (tick % 10 === 0 || tanque === 0)) e.setDynamicProperty("fizzi:tanque", tanque);
    if (tick % 10 === 0) lembrar(e);
  }
}, 1);

// ---------------------------------------------------------------------
// ITEM ↔ CARRINHO
// ---------------------------------------------------------------------

/** O item do carrinho, com as caldeiras e o carvão guardados. @param {number} nivel @param {number} tanque */
function itemDoCarrinho(nivel, tanque) {
  const it = new ItemStack(ITEM, 1);
  it.setDynamicProperty("fizzi:nivel", nivel);
  it.setDynamicProperty("fizzi:tanque", tanque);
  it.setLore([`§7Caldeiras: ${nivel}/${MAX_CALDEIRAS}`, `§7Carvão: ${Math.floor(tanque)}`]);
  return it;
}

/** @param {import("@minecraft/server").Player} p */
function maoDe(p) {
  const inv = p.getComponent("minecraft:inventory")?.container;
  return { inv, it: inv?.getItem(p.selectedSlotIndex) };
}

/** Tira `n` do item da mão. @param {import("@minecraft/server").Player} p @param {number} n */
function gastarDaMao(p, n) {
  const { inv, it } = maoDe(p);
  if (!inv || !it) return;
  if (it.amount > n) {
    it.amount -= n;
    inv.setItem(p.selectedSlotIndex, it);
  } else inv.setItem(p.selectedSlotIndex, undefined);
}

// colocar o carrinho no trilho
world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  if (ev.itemStack?.typeId !== ITEM || !TRILHOS.has(ev.block.typeId)) return;
  ev.cancel = true;
  if (!ev.isFirstEvent) return;
  const p = ev.player, b = ev.block;
  system.run(() => {
    const { it } = maoDe(p);
    if (!it || it.typeId !== ITEM) return;
    const nivel = Math.min(MAX_CALDEIRAS, Number(it.getDynamicProperty("fizzi:nivel") ?? 0));
    const tanque = Number(it.getDynamicProperty("fizzi:tanque") ?? 0);
    const e = b.dimension.spawnEntity(ENTIDADE, { x: b.x + 0.5, y: b.y, z: b.z + 0.5 });
    definir(e, nivel, tanque);
    carrinhos.set(e.id, e);
    gastarDaMao(p, 1);
    p.onScreenDisplay.setActionBar(tanque > 0 ? "§a🚂 Carrinho no trilho. Clique para entrar." : "§e🚂 Carrinho no trilho. Clique nele com carvão para abastecer.");
  });
});

// abastecer e instalar caldeira
world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
  if (ev.target.typeId !== ENTIDADE) return;
  const id = ev.itemStack?.typeId ?? "";
  if (!(id in COMBUSTIVEL) && id !== CALDEIRA) return; // mão vazia ou outra coisa: entra no carrinho
  ev.cancel = true;
  const p = ev.player, e = ev.target;
  system.run(() => {
    if (!e.isValid) return;
    const { it } = maoDe(p);
    if (!it || it.typeId !== id) return;
    if (id === CALDEIRA) {
      const nivel = nivelDe(e);
      if (nivel >= MAX_CALDEIRAS) {
        p.onScreenDisplay.setActionBar(`§cO carrinho já tem ${MAX_CALDEIRAS} caldeiras.`);
        return;
      }
      gastarDaMao(p, 1);
      definir(e, nivel + 1, tanqueDe(e));
      p.dimension.playSound("random.anvil_use", e.location, { volume: 0.5 });
      p.onScreenDisplay.setActionBar(
        `§aCaldeira instalada (${nivel + 1}/${MAX_CALDEIRAS}): até ${VELOCIDADE[nivel + 1] / 0.4}× a vagoneta normal, 1 carvão a cada ${rende(nivel + 1)} blocos.`,
      );
      return;
    }
    const valor = COMBUSTIVEL[id];
    const tanque = tanqueDe(e);
    const cabe = Math.min(it.amount, Math.floor((TANQUE_MAX - tanque) / valor));
    if (cabe <= 0) {
      p.onScreenDisplay.setActionBar(`§eO carrinho está cheio (${TANQUE_MAX} carvões).`);
      return;
    }
    gastarDaMao(p, cabe);
    definir(e, nivelDe(e), tanque + cabe * valor);
    p.dimension.playSound("fire.ignite", e.location);
    p.onScreenDisplay.setActionBar(`§a🔥 ${Math.floor(tanque + cabe * valor)} carvões no carrinho (~${Math.floor((tanque + cabe * valor) * rende(nivelDe(e)))} blocos).`);
  });
});

// bater no carrinho: volta para o inventário com as caldeiras e o carvão
world.afterEvents.entityHitEntity.subscribe((ev) => {
  const e = ev.hitEntity;
  const p = ev.damagingEntity;
  if (e.typeId !== ENTIDADE || !(p instanceof Player)) return;
  const id = e.id;
  const antes = ultimo.get(id);
  system.run(() => {
    let estado = antes;
    let onde;
    if (e.isValid) {
      lembrar(e);
      estado = ultimo.get(id);
      onde = e.location;
      e.remove();
    } else if (antes) {
      // o jogo já quebrou o carrinho: tira a vagoneta comum que caiu
      onde = antes.loc;
      const dim = world.getDimension(antes.dim);
      const caiu = dim
        .getEntities({ type: "minecraft:item", location: onde, maxDistance: 2.5 })
        .find((i) => i.getComponent("minecraft:item")?.itemStack.typeId === "minecraft:minecart");
      caiu?.remove();
    }
    carrinhos.delete(id);
    ultimo.delete(id);
    if (!estado || !onde) return;
    const item = itemDoCarrinho(estado.nivel, estado.tanque);
    const sobra = p.getComponent("minecraft:inventory")?.container?.addItem(item);
    if (sobra) p.dimension.spawnItem(sobra, onde);
  });
});
