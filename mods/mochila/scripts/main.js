// =====================================================================
// Fizzi Mochila — mochilas de couro, ferro, ouro e diamante.
// Usa somente a Script API ESTÁVEL (@minecraft/server 2.0.0): funciona em Realms.
//
// Botão direito com a mochila na mão: aparece a bolsa na sua frente; toque nela para abrir.
// Ela fecha (e guarda tudo) quando você se afasta ou usa a mochila de novo.
// Os itens ficam guardados numa estrutura do mundo (como o /structure), com encantamentos e nomes.
// Melhorar a mochila (mochila anterior no meio do craft) leva os itens junto.
// Carregar 2 mochilas ou mais dá Lentidão.
// =====================================================================

import { world, system, StructureSaveMode } from "@minecraft/server";

// ---------------------------------------------------------------------
// CONFIGURAÇÃO (o site FIZZI MINE troca estes valores pelas opções escolhidas)
// ---------------------------------------------------------------------

/** Nível da Lentidão para quem carrega 2 mochilas ou mais (0 = sem lentidão). */
const LENTIDAO_NIVEL = 3;

/** Não deixa guardar shulker dentro da mochila (senão a mochila vira um baú gigante). */
const BLOQUEAR_SHULKER = true;

/** Espaços de cada mochila (o tamanho da janela vem do pacote; aqui é só para o texto do item). */
const ESPACOS_COURO = 3;
const ESPACOS_FERRO = 6;
const ESPACOS_OURO = 9;
const ESPACOS_DIAMANTE = 12;

// ---------------------------------------------------------------------

/**
 * @typedef {import("@minecraft/server").Player} Player
 * @typedef {import("@minecraft/server").Entity} Entity
 * @typedef {import("@minecraft/server").Dimension} Dimension
 * @typedef {import("@minecraft/server").Container} Container
 * @typedef {import("@minecraft/server").ItemStack} ItemStack
 * @typedef {{ nivel: number, nome: string, espacos: number, entidade: string }} Tipo
 */

/** @type {Record<string, Tipo>} */
const TIPOS = {
  "fizzi:mochila_couro": { nivel: 0, nome: "couro", espacos: ESPACOS_COURO, entidade: "fizzi:bolsa_couro" },
  "fizzi:mochila_ferro": { nivel: 1, nome: "ferro", espacos: ESPACOS_FERRO, entidade: "fizzi:bolsa_ferro" },
  "fizzi:mochila_ouro": { nivel: 2, nome: "ouro", espacos: ESPACOS_OURO, entidade: "fizzi:bolsa_ouro" },
  "fizzi:mochila_diamante": { nivel: 3, nome: "diamante", espacos: ESPACOS_DIAMANTE, entidade: "fizzi:bolsa_diamante" },
};

const PROP_ID = "fizzi:mochila";
const TAG_BOLSA = "fizzi_bolsa";
/** Distância (em blocos) em que a bolsa fecha sozinha. */
const DISTANCIA_FECHAR = 5;
/** Tempo máximo aberta, por segurança (em ticks: 20 = 1 segundo). */
const TEMPO_MAXIMO = 20 * 60 * 5;

const tagId = (/** @type {string} */ id) => `fizzi_mid_${id}`;
const estrutura = (/** @type {string} */ id) => `fizzi:mochila_${id}`;
const novoId = () => Date.now().toString(36) + Math.floor(Math.random() * 1e8).toString(36);

/** @param {Player} p @param {string} msg */
function aviso(p, msg) {
  try {
    p.onScreenDisplay.setActionBar(msg);
  } catch {
    /* jogador saiu */
  }
}

/** Item que não pode ir para dentro da mochila. @param {ItemStack} it */
const proibido = (it) => it.typeId in TIPOS || (BLOQUEAR_SHULKER && it.typeId.endsWith("shulker_box"));

/** @param {ItemStack} it @returns {string | undefined} */
function idDe(it) {
  const v = it.getDynamicProperty(PROP_ID);
  return typeof v === "string" ? v : undefined;
}

/** Texto embaixo do nome da mochila. @param {ItemStack} it @param {number} [ocupados] */
function legenda(it, ocupados) {
  const t = TIPOS[it.typeId];
  it.setLore([`§7${t.espacos} espaços`, ...(ocupados === undefined ? [] : [`§8Ocupados: ${ocupados}/${t.espacos}`])]);
}

// ---------------------------------------------------------------------
// BOLSAS ABERTAS
// ---------------------------------------------------------------------

/** @typedef {{ bolsa: Entity, id: string, dono: Player, desde: number }} Aberta */
/** @type {Map<string, Aberta>} id da mochila → bolsa aberta */
const abertas = new Map();
/** Bolsas sendo guardadas agora (id da entidade). */
const guardando = new Set();

/** Abre a mochila que o jogador está segurando. @param {Player} p */
function abrir(p) {
  const inv = p.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  const slot = p.selectedSlotIndex;
  const it = inv.getItem(slot);
  if (!it || !(it.typeId in TIPOS)) return;
  const tipo = TIPOS[it.typeId];

  let id = idDe(it);
  if (!id) {
    id = novoId();
    it.setDynamicProperty(PROP_ID, id);
    legenda(it, 0);
    inv.setItem(slot, it);
  }
  const ja = abertas.get(id);
  if (ja) {
    // usar de novo fecha
    if (ja.dono.id === p.id) fechar(ja);
    else aviso(p, "§eEssa mochila já está aberta");
    return;
  }

  const dim = p.dimension;
  const cabeca = p.getHeadLocation();
  const olhar = p.getViewDirection();
  const onde = { x: cabeca.x + olhar.x * 1.6, y: cabeca.y + olhar.y * 1.6 - 0.5, z: cabeca.z + olhar.z * 1.6 };

  // o que estava guardado volta da estrutura (pode ser uma bolsa de nível menor, de antes da melhoria)
  /** @type {Entity | undefined} */
  let antiga;
  const nome = estrutura(id);
  if (world.structureManager.get(nome)) {
    const bloco = { x: Math.floor(onde.x), y: Math.floor(onde.y), z: Math.floor(onde.z) };
    try {
      world.structureManager.place(nome, dim, bloco, { includeBlocks: false, includeEntities: true });
      antiga = dim.getEntities({ tags: [tagId(id)], location: onde, maxDistance: 4 })[0];
    } catch {
      antiga = undefined;
    }
  }

  /** @type {Entity} */
  let bolsa;
  if (antiga && antiga.typeId === tipo.entidade) bolsa = antiga;
  else {
    bolsa = dim.spawnEntity(tipo.entidade, onde);
    if (antiga) {
      const de = antiga.getComponent("minecraft:inventory")?.container;
      const para = bolsa.getComponent("minecraft:inventory")?.container;
      if (de && para)
        for (let i = 0; i < de.size; i++) {
          if (!de.getItem(i)) continue;
          const sobra = de.transferItem(i, para);
          if (sobra) dim.spawnItem(sobra, p.location);
        }
      antiga.remove();
    }
  }
  bolsa.teleport(onde, { facingLocation: p.location });
  bolsa.addTag(TAG_BOLSA);
  bolsa.addTag(tagId(id));
  abertas.set(id, { bolsa, id, dono: p, desde: system.currentTick });
  aviso(p, "§a🎒 Toque na mochila para abrir §7· ela fecha quando você se afastar");
}

/** Guarda tudo na estrutura e some com a bolsa. @param {Aberta} a */
function fechar(a) {
  abertas.delete(a.id);
  const bolsa = a.bolsa;
  if (!bolsa.isValid) return;
  const dim = bolsa.dimension;
  const cont = bolsa.getComponent("minecraft:inventory")?.container;
  let ocupados = 0;
  if (cont) {
    const inv = a.dono.isValid ? a.dono.getComponent("minecraft:inventory")?.container : undefined;
    for (let i = 0; i < cont.size; i++) {
      const it = cont.getItem(i);
      if (!it) continue;
      if (!proibido(it)) {
        ocupados++;
        continue;
      }
      // mochila dentro de mochila / shulker: volta para o jogador
      cont.setItem(i, undefined);
      const sobra = inv ? inv.addItem(it) : it;
      if (sobra) dim.spawnItem(sobra, a.dono.isValid ? a.dono.location : bolsa.location);
      if (a.dono.isValid) aviso(a.dono, "§eEsse item não pode ficar dentro da mochila");
    }
  }
  atualizarLegenda(a.dono, a.id, ocupados);
  guardar(bolsa, a.id);
}

/** Leva a bolsa para o alto do mundo (longe de outras entidades), salva numa estrutura e remove. @param {Entity} bolsa @param {string} id */
function guardar(bolsa, id) {
  if (guardando.has(bolsa.id)) return;
  guardando.add(bolsa.id);
  const dim = bolsa.dimension;
  const bloco = { x: Math.floor(bolsa.location.x), y: dim.heightRange.max - 1, z: Math.floor(bolsa.location.z) };
  bolsa.teleport({ x: bloco.x + 0.5, y: bloco.y, z: bloco.z + 0.5 });
  system.runTimeout(() => {
    guardando.delete(bolsa.id);
    if (!bolsa.isValid) return;
    try {
      world.structureManager.delete(estrutura(id));
      world.structureManager.createFromWorld(estrutura(id), dim, bloco, bloco, {
        includeBlocks: false,
        includeEntities: true,
        saveMode: StructureSaveMode.World,
      });
      bolsa.remove();
    } catch {
      // não deu para salvar: a bolsa fica no mundo (com os itens) e tentamos de novo depois
    }
  }, 2);
}

/** @param {Player} p @param {string} id @param {number} ocupados */
function atualizarLegenda(p, id, ocupados) {
  if (!p.isValid) return;
  const inv = p.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  for (let i = 0; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (!it || !(it.typeId in TIPOS) || idDe(it) !== id) continue;
    legenda(it, ocupados);
    inv.setItem(i, it);
    return;
  }
}

// ---------------------------------------------------------------------
// EVENTOS
// ---------------------------------------------------------------------

// botão direito no ar
world.afterEvents.itemUse.subscribe((ev) => {
  if (ev.itemStack.typeId in TIPOS) abrir(ev.source);
});

// botão direito mirando um bloco (senão o jogo usaria o bloco)
world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  if (!ev.itemStack || !(ev.itemStack.typeId in TIPOS)) return;
  ev.cancel = true;
  if (!ev.isFirstEvent) return;
  const p = ev.player;
  system.run(() => abrir(p));
});

// ---------------------------------------------------------------------
// A CADA MEIO SEGUNDO: fechar bolsas, lentidão e melhoria de mochila
// ---------------------------------------------------------------------

/** Mochilas que sumiram do inventário (foram para a bancada?), por jogador. @type {Map<string, { id: string, nivel: number, tick: number }[]>} */
const sumiram = new Map();
/** Mochilas vistas na última conferência, por jogador. @type {Map<string, Map<string, number>>} */
const vistas = new Map();
/** Quanto tempo uma mochila "sumida" ainda pode passar os itens para a melhorada (60 s). */
const JANELA_MELHORIA = 20 * 60;

system.runInterval(() => {
  const agora = system.currentTick;

  // bolsas abertas: fecham quando o dono se afasta, sai ou depois do tempo máximo
  for (const a of [...abertas.values()]) {
    if (!a.bolsa.isValid) {
      abertas.delete(a.id);
      continue;
    }
    const dono = a.dono;
    const longe =
      !dono.isValid ||
      dono.dimension.id !== a.bolsa.dimension.id ||
      Math.hypot(dono.location.x - a.bolsa.location.x, dono.location.y - a.bolsa.location.y, dono.location.z - a.bolsa.location.z) > DISTANCIA_FECHAR;
    if (longe || agora - a.desde > TEMPO_MAXIMO) fechar(a);
  }

  for (const p of world.getAllPlayers()) {
    // bolsas perdidas (o mundo fechou com ela aberta, por exemplo): guarda de novo
    for (const e of p.dimension.getEntities({ tags: [TAG_BOLSA], location: p.location, maxDistance: 64 })) {
      const t = e.getTags().find((x) => x.startsWith("fizzi_mid_"));
      if (!t) continue;
      const id = t.slice("fizzi_mid_".length);
      if (!abertas.has(id)) guardar(e, id);
    }
    conferirInventario(p, agora);
  }
}, 10);

/** Lentidão com 2+ mochilas, e passa os itens da mochila antiga para a melhorada. @param {Player} p @param {number} agora */
function conferirInventario(p, agora) {
  const inv = p.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  /** @type {Map<string, number>} */
  const atuais = new Map();
  /** @type {{ slot: number, it: ItemStack }[]} */
  const semId = [];
  let total = 0;
  for (let i = 0; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (!it || !(it.typeId in TIPOS)) continue;
    total++;
    const id = idDe(it);
    if (id) atuais.set(id, TIPOS[it.typeId].nivel);
    else semId.push({ slot: i, it });
  }

  // o que sumiu desde a última vez (pode ter ido para a bancada para melhorar)
  const antes = vistas.get(p.id) ?? new Map();
  const lista = (sumiram.get(p.id) ?? []).filter((s) => agora - s.tick < JANELA_MELHORIA && !atuais.has(s.id));
  for (const [id, nivel] of antes) if (!atuais.has(id) && !lista.some((s) => s.id === id)) lista.push({ id, nivel, tick: agora });

  // mochila nova de nível maior, sem dono: herda a mochila que acabou de sumir (nível logo abaixo)
  for (const { slot, it } of semId) {
    const nivel = TIPOS[it.typeId].nivel;
    if (nivel === 0) continue;
    const k = lista.findIndex((s) => s.nivel === nivel - 1);
    if (k < 0) continue;
    const [s] = lista.splice(k, 1);
    it.setDynamicProperty(PROP_ID, s.id);
    legenda(it);
    inv.setItem(slot, it);
    atuais.set(s.id, nivel);
    aviso(p, `§a🎒 Mochila melhorada: agora com ${TIPOS[it.typeId].espacos} espaços (os itens vieram junto)`);
  }
  sumiram.set(p.id, lista);
  vistas.set(p.id, atuais);

  if (LENTIDAO_NIVEL > 0 && total >= 2) {
    p.addEffect("slowness", 30, { amplifier: LENTIDAO_NIVEL - 1, showParticles: false });
    aviso(p, "§c🎒 Pesado demais: carregue só uma mochila");
  }
}
