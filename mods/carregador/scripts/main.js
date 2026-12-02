// Fizzi Carregador de Baú — pega um baú cheio com tudo dentro e coloca em outro lugar (Bedrock, só API estável;
// funciona no Realm).
//
// Agachado, clique num baú, baú com armadilha ou barril com o Carregador de baú na mão: o baú some do chão e o
// carregador vira "Carregador de baú (cheio)". Clique no chão com ele: o baú volta, virado para você, com tudo igual.
// Baú duplo vem inteiro.
//
// O baú é guardado como uma estrutura do próprio jogo (como o bloco de estrutura), então nada se perde: encantamentos,
// nomes, poções, livros e shulkers cheios dentro do baú.
//
// Equilíbrio: cada baú pego gasta 1 de durabilidade; quem carrega baú cheio fica
// com Lentidão LENTIDAO_NIVEL e só pode levar um baú cheio por vez. Se o carregador cheio cair na lava ou sumir, o baú se
// perde, como um shulker.

import { world, system, ItemStack, StructureSaveMode, StructureRotation } from "@minecraft/server";

// ---------------------------------------------------------------------
// CONFIGURAÇÃO (o site troca estes valores)
// ---------------------------------------------------------------------

/** Nível da Lentidão para quem carrega baú cheio (0 = sem lentidão). */
const LENTIDAO_NIVEL = 3;
/** Precisa estar agachado para pegar o baú (assim clicar normal ainda abre o baú). */
const AGACHAR_PARA_PEGAR = true;

const VAZIO = "fizzi:carregador_bau";
const CHEIO = "fizzi:carregador_bau_cheio";
const ACEITOS = new Set(["minecraft:chest", "minecraft:trapped_chest", "minecraft:barrel"]);

/** Direções que o baú pode olhar, na ordem do relógio (visto de cima). */
const LADOS = ["north", "east", "south", "west"];
const GIRO = [StructureRotation.None, StructureRotation.Rotate90, StructureRotation.Rotate180, StructureRotation.Rotate270];
const FACE = /** @type {Record<string, {x:number,y:number,z:number}>} */ ({
  Up: { x: 0, y: 1, z: 0 },
  Down: { x: 0, y: -1, z: 0 },
  North: { x: 0, y: 0, z: -1 },
  South: { x: 0, y: 0, z: 1 },
  East: { x: 1, y: 0, z: 0 },
  West: { x: -1, y: 0, z: 0 },
});

/**
 * @typedef {{ x: number, y: number, z: number }} V3
 * @typedef {import("@minecraft/server").Player} Player
 * @typedef {import("@minecraft/server").Block} Block
 * @typedef {{ id: string, tipo: string, lado: string, sx: number, sz: number, pilhas: number }} Info
 * id = estrutura salva no mundo; lado = para onde o baú olhava; sx/sz = tamanho (2 no baú duplo).
 */

// ---------------------------------------------------------------------
// AJUDA
// ---------------------------------------------------------------------

/** @param {Block} b */
const ladoDe = (b) => {
  const v = b.permutation.getState(/** @type {any} */ ("minecraft:cardinal_direction"));
  return typeof v === "string" && LADOS.includes(v) ? v : "north";
};

/** @param {Block} b */
const containerDe = (b) => b.getComponent("minecraft:inventory")?.container;

/** A outra metade de um baú duplo (ou nada). @param {Block} b */
function metade(b) {
  const c = containerDe(b);
  if (!c || c.size <= 27 || b.typeId === "minecraft:barrel") return undefined;
  const lado = ladoDe(b);
  // as duas metades ficam lado a lado, de frente para o mesmo lado
  const eixo = lado === "north" || lado === "south" ? [{ x: 1, z: 0 }, { x: -1, z: 0 }] : [{ x: 0, z: 1 }, { x: 0, z: -1 }];
  for (const d of eixo) {
    try {
      const o = b.dimension.getBlock({ x: b.x + d.x, y: b.y, z: b.z + d.z });
      if (o && o.typeId === b.typeId && ladoDe(o) === lado && (containerDe(o)?.size ?? 0) > 27) return o;
    } catch {
      /* fora do mundo */
    }
  }
  return undefined;
}

/** Direção do olhar (0 norte, 1 leste, 2 sul, 3 oeste). @param {Player} p */
function olhar(p) {
  const v = p.getViewDirection();
  if (Math.abs(v.x) > Math.abs(v.z)) return v.x > 0 ? 1 : 3;
  return v.z > 0 ? 2 : 0;
}

/** Troca o item da mão. @param {Player} p @param {ItemStack | undefined} it */
function porNaMao(p, it) {
  p.getComponent("minecraft:inventory")?.container?.setItem(p.selectedSlotIndex, it);
}

/**
 * Passa a durabilidade de um item para o outro, gastando `gasto`. Devolve false se o carregador já gastou tudo.
 * @param {ItemStack} de @param {ItemStack} para @param {number} gasto
 */
function durabilidade(de, para, gasto) {
  const a = de.getComponent("minecraft:durability");
  const b = para.getComponent("minecraft:durability");
  if (!a || !b) return true;
  const novo = a.damage + gasto;
  if (novo >= b.maxDurability && gasto === 0) return false;
  b.damage = Math.min(novo, b.maxDurability);
  return true;
}

// ---------------------------------------------------------------------
// PEGAR
// ---------------------------------------------------------------------

/** @param {Player} p @param {Block} b @param {ItemStack} item */
function pegar(p, b, item) {
  // um baú por vez: quem já carrega um precisa colocar antes de pegar outro
  if (cheiosCom(p) > 0) {
    p.onScreenDisplay.setActionBar("§cVocê já está carregando um baú. Coloque ele antes de pegar outro.");
    return;
  }
  const outra = metade(b);
  const blocos = outra ? [b, outra] : [b];
  const min = { x: Math.min(...blocos.map((k) => k.x)), y: b.y, z: Math.min(...blocos.map((k) => k.z)) };
  const max = { x: Math.max(...blocos.map((k) => k.x)), y: b.y, z: Math.max(...blocos.map((k) => k.z)) };
  let pilhas = 0;
  let temBauDentro = false;
  for (const k of blocos) {
    const c = containerDe(k);
    if (!c) continue;
    for (let s = 0; s < c.size; s++) {
      const it = c.getItem(s);
      if (!it) continue;
      pilhas++;
      if (it.typeId === CHEIO) temBauDentro = true;
    }
  }
  // baú dentro de baú: daria para levar vários de uma vez
  if (temBauDentro) {
    p.onScreenDisplay.setActionBar("§cEste baú tem outro baú guardado (carregador cheio) dentro. Tire antes de pegar.");
    return;
  }
  if (outra) pilhas = Math.ceil(pilhas / 2); // as duas metades mostram o mesmo inventário de 54

  const id = `fizzi:bau_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e9).toString(36)}`;
  try {
    world.structureManager.createFromWorld(id, b.dimension, min, max, {
      includeBlocks: true,
      includeEntities: false,
      saveMode: StructureSaveMode.World,
    });
  } catch {
    p.onScreenDisplay.setActionBar("§cNão deu para pegar este baú.");
    return;
  }

  const cheio = new ItemStack(CHEIO, 1);
  durabilidade(item, cheio, 1); // cada baú pego gasta 1; o carregador quebra quando coloca o último
  /** @type {Info} */
  const info = { id, tipo: b.typeId, lado: ladoDe(b), sx: max.x - min.x + 1, sz: max.z - min.z + 1, pilhas };
  cheio.setDynamicProperty("fizzi:bau", JSON.stringify(info));
  const nome = b.typeId === "minecraft:barrel" ? "Barril" : outra ? "Baú duplo" : "Baú";
  cheio.setLore([`§7${nome} com ${pilhas} ${pilhas === 1 ? "pilha" : "pilhas"}`, "§7Clique no chão para colocar"]);

  // esvazia antes de tirar, para nada cair no chão
  for (const k of blocos) containerDe(k)?.clearAll();
  for (const k of blocos) k.setType("minecraft:air");
  porNaMao(p, cheio);
  p.dimension.playSound("random.chestclosed", b.location);
  p.onScreenDisplay.setActionBar(`§a${nome} guardado com ${pilhas} ${pilhas === 1 ? "pilha" : "pilhas"}. Clique no chão para colocar.`);
}

// ---------------------------------------------------------------------
// COLOCAR
// ---------------------------------------------------------------------

/** @param {Player} p @param {Block} b @param {string} face @param {ItemStack} item */
function colocar(p, b, face, item) {
  const s = item.getDynamicProperty("fizzi:bau");
  if (typeof s !== "string") {
    porNaMao(p, trocar(item, new ItemStack(VAZIO, 1)));
    return;
  }
  /** @type {Info} */
  const info = JSON.parse(s);
  if (!world.structureManager.get(info.id)) {
    p.onScreenDisplay.setActionBar("§cO baú guardado não existe mais neste mundo.");
    porNaMao(p, trocar(item, new ItemStack(VAZIO, 1)));
    return;
  }
  const f = FACE[face] ?? FACE.Up;
  const alvo = { x: b.x + f.x, y: b.y + f.y, z: b.z + f.z };

  // baú vira de frente para o jogador; barril fica como estava
  let giro = 0;
  if (info.tipo !== "minecraft:barrel") {
    const quero = (olhar(p) + 2) % 4;
    giro = (quero - LADOS.indexOf(info.lado) + 4) % 4;
  }
  const sx = giro % 2 ? info.sz : info.sx;
  const sz = giro % 2 ? info.sx : info.sz;

  // precisa de espaço vazio (ar, água, grama alta...)
  for (let dx = 0; dx < sx; dx++)
    for (let dz = 0; dz < sz; dz++) {
      let k;
      try {
        k = p.dimension.getBlock({ x: alvo.x + dx, y: alvo.y, z: alvo.z + dz });
      } catch {
        k = undefined;
      }
      if (!k || !(k.isAir || k.isLiquid || k.typeId === "minecraft:short_grass" || k.typeId === "minecraft:tall_grass")) {
        p.onScreenDisplay.setActionBar(`§cSem espaço aqui (o ${sx * sz > 1 ? "baú duplo precisa de 2 blocos" : "baú precisa de 1 bloco"} livre).`);
        return;
      }
    }
  try {
    world.structureManager.place(info.id, p.dimension, alvo, { rotation: GIRO[giro], includeEntities: false });
  } catch {
    p.onScreenDisplay.setActionBar("§cNão deu para colocar o baú aqui.");
    return;
  }
  world.structureManager.delete(info.id);
  const vazio = trocar(item, new ItemStack(VAZIO, 1));
  porNaMao(p, vazio);
  p.dimension.playSound("random.chestopen", alvo);
  if (vazio) p.onScreenDisplay.setActionBar("§aBaú colocado com tudo dentro.");
  else {
    p.dimension.playSound("random.break", p.location);
    p.onScreenDisplay.setActionBar("§eBaú colocado. O carregador gastou e quebrou.");
  }
}

/** Novo item com a mesma durabilidade; se gastou toda, quebra. @param {ItemStack} de @param {ItemStack} para */
function trocar(de, para) {
  return durabilidade(de, para, 0) ? para : undefined;
}

// ---------------------------------------------------------------------
// LENTIDÃO (a cada segundo)
// ---------------------------------------------------------------------

/** Quantos carregadores cheios o jogador tem. @param {Player} p */
function cheiosCom(p) {
  const inv = p.getComponent("minecraft:inventory")?.container;
  let n = 0;
  if (inv) for (let s = 0; s < inv.size; s++) if (inv.getItem(s)?.typeId === CHEIO) n++;
  return n;
}

system.runInterval(() => {
  if (LENTIDAO_NIVEL <= 0) return;
  for (const p of world.getAllPlayers()) {
    if (cheiosCom(p)) p.addEffect("slowness", 40, { amplifier: LENTIDAO_NIVEL - 1, showParticles: false });
  }
}, 20);

// ---------------------------------------------------------------------
// EVENTOS
// ---------------------------------------------------------------------

world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  const item = ev.itemStack;
  if (!item || (item.typeId !== VAZIO && item.typeId !== CHEIO)) return;
  if (item.typeId === VAZIO) {
    if (!ACEITOS.has(ev.block.typeId)) return;
    if (AGACHAR_PARA_PEGAR && !ev.player.isSneaking) return; // deixa abrir o baú normalmente
  }
  ev.cancel = true;
  if (!ev.isFirstEvent) return;
  const p = ev.player, b = ev.block, face = ev.blockFace;
  system.run(() => {
    const atual = p.getComponent("minecraft:inventory")?.container?.getItem(p.selectedSlotIndex);
    if (!atual || atual.typeId !== item.typeId) return;
    if (atual.typeId === VAZIO) pegar(p, b, atual);
    else colocar(p, b, face, atual);
  });
});
