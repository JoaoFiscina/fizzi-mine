// =====================================================================
// Fizzi Mochila — mochilas de couro, ferro, ouro e diamante.
// Usa somente a Script API ESTÁVEL (@minecraft/server 2.0.0): funciona em Realms.
//
// Botão direito com a mochila na mão: aparece a bolsa na sua frente; toque nela para abrir.
// Ela fecha (e guarda tudo) quando você para de olhar para ela, se afasta ou usa a mochila de novo.
// Os espaços que a mochila ainda não tem aparecem com um cadeado ("Espaço bloqueado").
// Os itens ficam guardados numa estrutura do mundo (como o /structure), com encantamentos e nomes.
// Melhorar a mochila (mochila anterior no meio do craft) leva os itens junto.
// Carregar 2 mochilas ou mais dá Lentidão.
// =====================================================================

import { world, system, ItemStack, StructureSaveMode } from "@minecraft/server";

// ---------------------------------------------------------------------
// CONFIGURAÇÃO (o site FIZZI MINE troca estes valores pelas opções escolhidas)
// ---------------------------------------------------------------------

/** Nível da Lentidão para quem carrega 2 mochilas ou mais (0 = sem lentidão). */
const LENTIDAO_NIVEL = 5;

/** Não deixa guardar shulker dentro da mochila (senão a mochila vira um baú gigante). */
const BLOQUEAR_SHULKER = true;

/** Espaços de cada mochila (os outros da janela ficam com cadeado). */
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
 * @typedef {{ nivel: number, nome: string, espacos: number, entidade: string }} Tipo
 */

/** @type {Record<string, Tipo>} */
const TIPOS = {
  "fizzi:mochila_couro": { nivel: 0, nome: "couro", espacos: ESPACOS_COURO, entidade: "fizzi:bolsa_couro" },
  "fizzi:mochila_ferro": { nivel: 1, nome: "ferro", espacos: ESPACOS_FERRO, entidade: "fizzi:bolsa_ferro" },
  "fizzi:mochila_ouro": { nivel: 2, nome: "ouro", espacos: ESPACOS_OURO, entidade: "fizzi:bolsa_ouro" },
  "fizzi:mochila_diamante": { nivel: 3, nome: "diamante", espacos: ESPACOS_DIAMANTE, entidade: "fizzi:bolsa_diamante" },
};
/** Bolsa (entidade) → espaços liberados. */
const ESPACOS_DA_BOLSA = Object.fromEntries(Object.values(TIPOS).map((t) => [t.entidade, t.espacos]));

/** Item com cadeado que ocupa os espaços que a mochila ainda não tem. */
const BLOQUEADO = "fizzi:espaco_bloqueado";
const PROP_ID = "fizzi:mochila";
const TAG_BOLSA = "fizzi_bolsa";
/** Distância (em blocos) em que a bolsa fecha sozinha. */
const DISTANCIA_FECHAR = 5;
/** Fecha quando o dono fica esse tempo sem olhar para a bolsa (ticks: 20 = 1 s). Com a janela aberta, o olhar fica parado nela. */
const TEMPO_SEM_OLHAR = 25;
/** Tempo para tocar na bolsa depois que ela aparece. */
const TEMPO_INICIAL = 20 * 4;
/** Tempo máximo aberta, por segurança. */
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

/** @param {Dimension} dim @param {string} som @param {import("@minecraft/server").Vector3} onde */
function tocar(dim, som, onde) {
  try {
    dim.playSound(som, onde, { volume: 0.7 });
  } catch {
    /* som que não existe */
  }
}

/**
 * Item que não pode ir para dentro da mochila. O baú cheio do Fizzi Carregador de Baú também não entra (senão daria
 * para levar vários baús sem a lentidão).
 * @param {ItemStack} it
 */
const proibido = (it) =>
  it.typeId in TIPOS || it.typeId === "fizzi:carregador_bau_cheio" || (BLOQUEAR_SHULKER && it.typeId.endsWith("shulker_box"));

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

/** Item com cadeado. */
function cadeado() {
  const it = new ItemStack(BLOQUEADO, 1);
  it.setLore(["§8Melhore a mochila para liberar"]);
  return it;
}

/**
 * Deixa a janela certinha: espaços liberados no começo, cadeados no resto. Item que foi parar num espaço
 * bloqueado (ou que não pode ficar na mochila) vai para um espaço livre ou volta para o jogador.
 * @param {Container} c @param {number} espacos @param {Player | undefined} dono @param {Entity} bolsa
 * @returns {number} espaços ocupados
 */
function organizar(c, espacos, dono, bolsa) {
  /** @type {ItemStack[]} */
  const fora = [];
  let ocupados = 0;
  for (let i = 0; i < c.size; i++) {
    const it = c.getItem(i);
    if (i < espacos) {
      if (!it) continue;
      if (it.typeId === BLOQUEADO || proibido(it)) {
        c.setItem(i, undefined);
        if (it.typeId !== BLOQUEADO) fora.push(it);
      } else ocupados++;
    } else if (it?.typeId !== BLOQUEADO) {
      if (it) fora.push(it);
      c.setItem(i, cadeado());
    }
  }
  const inv = dono?.isValid ? dono.getComponent("minecraft:inventory")?.container : undefined;
  let devolvido = false;
  for (const it of fora) {
    if (!proibido(it)) {
      const livre = Array.from({ length: espacos }, (_, i) => i).find((i) => !c.getItem(i));
      if (livre !== undefined) {
        c.setItem(livre, it);
        ocupados++;
        continue;
      }
    }
    const sobra = inv ? inv.addItem(it) : it;
    if (sobra) bolsa.dimension.spawnItem(sobra, dono?.isValid ? dono.location : bolsa.location);
    devolvido = true;
  }
  if (devolvido && dono?.isValid) aviso(dono, "§eNão cabe mais nada nessa mochila");
  return ocupados;
}

/** Tira cadeados que vieram parar no inventário do jogador. @param {Player} p */
function limparCadeados(p) {
  const inv = p.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === BLOQUEADO) inv.setItem(i, undefined);
}

// ---------------------------------------------------------------------
// BOLSAS ABERTAS
// ---------------------------------------------------------------------

/** viu: o jogo já detectou o olhar na bolsa alguma vez (senão a regra do olhar não vale, só a distância). */
/** @typedef {{ bolsa: Entity, id: string, dono: Player, desde: number, olhou: number, viu: boolean }} Aberta */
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
  // só uma bolsa aberta por jogador
  for (const a of abertas.values()) if (a.dono.id === p.id) fechar(a);

  const dim = p.dimension;
  const cabeca = p.getHeadLocation();
  const olhar = p.getViewDirection();
  const onde = { x: cabeca.x + olhar.x * 1.4, y: cabeca.y + olhar.y * 1.4 - 0.45, z: cabeca.z + olhar.z * 1.4 };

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
          const x = de.getItem(i);
          if (!x) continue;
          if (x.typeId === BLOQUEADO) de.setItem(i, undefined);
          else {
            const sobra = de.transferItem(i, para);
            if (sobra) dim.spawnItem(sobra, p.location);
          }
        }
      antiga.remove();
    }
  }
  bolsa.teleport(onde, { facingLocation: p.location });
  bolsa.addTag(TAG_BOLSA);
  bolsa.addTag(tagId(id));
  const cont = bolsa.getComponent("minecraft:inventory")?.container;
  if (cont) organizar(cont, tipo.espacos, p, bolsa);
  const agora = system.currentTick;
  abertas.set(id, { bolsa, id, dono: p, desde: agora, olhou: agora + TEMPO_INICIAL, viu: false });
  tocar(dim, "armor.equip_leather", onde);
  aviso(p, "§a🎒 Toque na mochila para abrir");
}

/** Guarda tudo na estrutura e some com a bolsa. @param {Aberta} a */
function fechar(a) {
  abertas.delete(a.id);
  const bolsa = a.bolsa;
  if (!bolsa.isValid) return;
  const cont = bolsa.getComponent("minecraft:inventory")?.container;
  const ocupados = cont ? organizar(cont, ESPACOS_DA_BOLSA[bolsa.typeId] ?? cont.size, a.dono, bolsa) : 0;
  atualizarLegenda(a.dono, a.id, ocupados);
  if (a.dono.isValid) limparCadeados(a.dono);
  tocar(bolsa.dimension, "random.chestclosed", bolsa.location);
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

// cadeado jogado no chão some
world.afterEvents.entitySpawn.subscribe((ev) => {
  const e = ev.entity;
  if (e.typeId !== "minecraft:item") return;
  try {
    if (e.getComponent("minecraft:item")?.itemStack.typeId === BLOQUEADO) e.remove();
  } catch {
    /* já sumiu */
  }
});

// ---------------------------------------------------------------------
// BOLSAS ABERTAS: conferidas a cada 4 ticks (fluido)
// ---------------------------------------------------------------------

system.runInterval(() => {
  const agora = system.currentTick;
  for (const a of [...abertas.values()]) {
    if (!a.bolsa.isValid) {
      abertas.delete(a.id);
      continue;
    }
    const dono = a.dono;
    if (!dono.isValid || dono.dimension.id !== a.bolsa.dimension.id) {
      fechar(a);
      continue;
    }
    const b = a.bolsa.location, d = dono.location;
    if (Math.hypot(d.x - b.x, d.y - b.y, d.z - b.z) > DISTANCIA_FECHAR || agora - a.desde > TEMPO_MAXIMO) {
      fechar(a);
      continue;
    }
    // olhando para a bolsa (com a janela aberta o olhar fica parado nela)
    let olhando = false;
    try {
      olhando = dono.getEntitiesFromViewDirection({ maxDistance: DISTANCIA_FECHAR + 1 }).some((h) => h.entity.id === a.bolsa.id);
    } catch {
      olhando = false;
    }
    if (olhando) {
      a.olhou = Math.max(a.olhou, agora);
      a.viu = true;
    }
    if (a.viu && agora - a.olhou > TEMPO_SEM_OLHAR) {
      fechar(a);
      continue;
    }
    // mantém os cadeados no lugar e devolve o que foi parar onde não pode
    const cont = a.bolsa.getComponent("minecraft:inventory")?.container;
    if (cont) organizar(cont, ESPACOS_DA_BOLSA[a.bolsa.typeId] ?? cont.size, dono, a.bolsa);
    limparCadeados(dono);
  }
}, 4);

// ---------------------------------------------------------------------
// A CADA SEGUNDO: lentidão, melhoria de mochila e bolsas perdidas
// ---------------------------------------------------------------------

/** Mochilas que sumiram do inventário (foram para a bancada?), por jogador. @type {Map<string, { id: string, nivel: number, tick: number }[]>} */
const sumiram = new Map();
/** Mochilas vistas na última conferência, por jogador. @type {Map<string, Map<string, number>>} */
const vistas = new Map();
/** Quanto tempo uma mochila "sumida" ainda pode passar os itens para a melhorada (60 s). */
const JANELA_MELHORIA = 20 * 60;

system.runInterval(() => {
  const agora = system.currentTick;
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
}, 20);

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
    if (!it) continue;
    if (it.typeId === BLOQUEADO) {
      inv.setItem(i, undefined);
      continue;
    }
    if (!(it.typeId in TIPOS)) continue;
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
    tocar(p.dimension, "random.levelup", p.location);
    aviso(p, `§a🎒 Mochila melhorada: agora com ${TIPOS[it.typeId].espacos} espaços (os itens vieram junto)`);
  }
  sumiram.set(p.id, lista);
  vistas.set(p.id, atuais);

  if (LENTIDAO_NIVEL > 0 && total >= 2) {
    p.addEffect("slowness", 40, { amplifier: LENTIDAO_NIVEL - 1, showParticles: false });
    aviso(p, "§c🎒 Pesado demais: carregue só uma mochila");
  }
}
