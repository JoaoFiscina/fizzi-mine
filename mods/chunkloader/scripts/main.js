// Fizzi Chunk Loader — bloco que mantém os 3×3 chunks em volta dele funcionando mesmo com você longe (Bedrock, só API
// estável; funciona no Realm). Serve para a Quarry, fazendas e fornalhas continuarem trabalhando.
//
// Coloque o bloco: ele já liga e mostra a área por 10 segundos. Clique nele para ligar, desligar ou ver a área de novo.
// Não gasta nada. O limite é de MAX_CARREGADORES ligados ao mesmo tempo no mundo (o Bedrock aceita só 10 áreas
// fixas por mundo), para não pesar no Realm. Só funciona enquanto o Realm estiver aberto, com alguém jogando.
//
// Por baixo, usa o comando /tickingarea.

import { world, system } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";

// ---------------------------------------------------------------------
// CONFIGURAÇÃO (o site troca estes valores)
// ---------------------------------------------------------------------

/** Quantos chunk loaders ligados ao mesmo tempo no mundo. */
const MAX_CARREGADORES = 4;

/** Raio em chunks: 1 = 3×3 chunks (48×48 blocos). */
const RAIO = 1;

const BLOCO = "fizzi:chunk_loader";
const LISTA = "fizzi:carregadores";

/**
 * @typedef {{ x: number, y: number, z: number }} V3
 * @typedef {import("@minecraft/server").Player} Player
 * @typedef {{ dim: string, x: number, y: number, z: number, ligado: boolean, ativo: boolean, msg: string }} Carregador
 * ligado = o jogador quer ligado; ativo = a área está de fato carregada (coube no limite).
 */

// ---------------------------------------------------------------------
// ESTADO (guardado no mundo)
// ---------------------------------------------------------------------

/** @type {Map<string, Carregador>} */
const carregadores = new Map();
/** Até quando mostrar a área de cada um. @type {Map<string, number>} */
const mostrando = new Map();

const chave = (/** @type {string} */ dim, /** @type {V3} */ b) => `fizzi:cl_${dim}_${b.x}_${b.y}_${b.z}`;
const chaveDe = (/** @type {Carregador} */ c) => chave(c.dim, c);
/** Nome da área no /tickingarea (sem sinais nem dois-pontos). @param {Carregador} c */
const nomeArea = (c) => `fizzi_cl_${c.dim.replace("minecraft:", "")}_${c.x}_${c.y}_${c.z}`.replace(/-/g, "m");

function carregar() {
  try {
    const s = world.getDynamicProperty(LISTA);
    const lista = typeof s === "string" ? /** @type {string[]} */ (JSON.parse(s)) : [];
    for (const k of lista) {
      const v = world.getDynamicProperty(k);
      if (typeof v === "string") carregadores.set(k, JSON.parse(v));
    }
  } catch {
    /* mundo novo */
  }
}

function salvarLista() {
  world.setDynamicProperty(LISTA, JSON.stringify([...carregadores.keys()]));
}

/** @param {Carregador} c */
function salvar(c) {
  world.setDynamicProperty(chaveDe(c), JSON.stringify(c));
}

/** @param {Carregador} c */
function apagar(c) {
  desativar(c);
  const k = chaveDe(c);
  carregadores.delete(k);
  mostrando.delete(k);
  world.setDynamicProperty(k, undefined);
  salvarLista();
}

/** @param {import("@minecraft/server").Dimension} dim @param {V3} b @returns {Carregador} */
function novo(dim, b) {
  /** @type {Carregador} */
  const c = { dim: dim.id, x: b.x, y: b.y, z: b.z, ligado: false, ativo: false, msg: "" };
  carregadores.set(chaveDe(c), c);
  salvar(c);
  salvarLista();
  return c;
}

/** Área em blocos, alinhada aos chunks. @param {Carregador} c */
function area(c) {
  const cx = Math.floor(c.x / 16), cz = Math.floor(c.z / 16);
  return { x0: (cx - RAIO) * 16, z0: (cz - RAIO) * 16, x1: (cx + RAIO) * 16 + 15, z1: (cz + RAIO) * 16 + 15 };
}

const LADO = 2 * RAIO + 1;
const ativos = () => [...carregadores.values()].filter((c) => c.ativo).length;

// ---------------------------------------------------------------------
// ÁREA CARREGADA (/tickingarea)
// ---------------------------------------------------------------------

/** @param {Carregador} c @param {string} cmd */
function comando(c, cmd) {
  try {
    return world.getDimension(c.dim).runCommand(cmd).successCount > 0;
  } catch {
    return false;
  }
}

/** Cria a área. Devolve o motivo se não der. @param {Carregador} c */
function ativar(c) {
  if (c.ativo) return "";
  if (ativos() >= MAX_CARREGADORES) return `Limite de ${MAX_CARREGADORES} chunk loaders ligados no mundo`;
  const a = area(c);
  comando(c, `tickingarea remove ${nomeArea(c)}`); // se sobrou de antes
  if (!comando(c, `tickingarea add ${a.x0} ${c.y} ${a.z0} ${a.x1} ${c.y} ${a.z1} ${nomeArea(c)}`))
    return "O mundo já tem 10 áreas fixas (limite do Bedrock)";
  c.ativo = true;
  return "";
}

/** @param {Carregador} c */
function desativar(c) {
  if (!c.ativo) return;
  comando(c, `tickingarea remove ${nomeArea(c)}`);
  c.ativo = false;
}

/** Liga e avisa o jogador. @param {Player} jogador @param {Carregador} c */
function ligar(jogador, c) {
  c.ligado = true;
  c.msg = ativar(c);
  salvar(c);
  if (c.ativo) {
    mostrar(c, 10);
    jogador.onScreenDisplay.setActionBar(`§aChunk loader ligado: ${LADO}×${LADO} chunks carregados (faíscas verdes na borda).`);
  } else jogador.onScreenDisplay.setActionBar(`§c${c.msg}. Ele liga sozinho quando sobrar vaga.`);
}

// ---------------------------------------------------------------------
// LAÇO (a cada segundo)
// ---------------------------------------------------------------------

system.runInterval(() => {
  for (const c of [...carregadores.values()]) {
    let eu;
    try {
      eu = world.getDimension(c.dim).getBlock(c);
    } catch {
      continue;
    }
    if (eu && eu.typeId !== BLOCO) {
      apagar(c); // alguém tirou o bloco sem quebrar (explosão, comando)
      continue;
    }
    if (!c.ligado) continue;
    // esperando vaga no limite: tenta de novo a cada 10 s
    if (!c.ativo && system.currentTick % 200 < 20) {
      c.msg = ativar(c);
      salvar(c);
    }
    if (eu && c.ativo) {
      try {
        eu.dimension.spawnParticle("minecraft:endrod", { x: c.x + 0.5, y: c.y + 1.2, z: c.z + 0.5 });
      } catch {
        /* partícula indisponível */
      }
    }
    for (const p of world.getAllPlayers()) {
      if (p.dimension.id !== c.dim) continue;
      const dx = p.location.x - c.x - 0.5, dy = p.location.y - c.y, dz = p.location.z - c.z - 0.5;
      if (dx * dx + dy * dy + dz * dz <= 36) p.onScreenDisplay.setActionBar(`🔷 Chunk loader: ${resumo(c)}`);
    }
  }
}, 20);

/** @param {Carregador} c */
function resumo(c) {
  if (!c.ligado) return "§7desligado";
  if (!c.ativo) return `§c${c.msg || "esperando"}`;
  return `§a▶ carregando ${LADO}×${LADO} chunks`;
}

// ---------------------------------------------------------------------
// MOSTRAR A ÁREA (partículas na borda dos chunks)
// ---------------------------------------------------------------------

/** @param {Carregador} c @param {number} segundos */
function mostrar(c, segundos) {
  mostrando.set(chaveDe(c), system.currentTick + segundos * 20);
}

system.runInterval(() => {
  const agora = system.currentTick;
  for (const [k, ate] of mostrando) {
    const c = carregadores.get(k);
    if (!c || agora > ate) {
      mostrando.delete(k);
      continue;
    }
    const dim = world.getDimension(c.dim);
    const a = area(c);
    const x0 = a.x0, x1 = a.x1 + 1, z0 = a.z0, z1 = a.z1 + 1;
    const ponto = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
      try {
        dim.spawnParticle("minecraft:villager_happy", { x, y, z });
      } catch {
        /* fora da área carregada */
      }
    };
    for (const y of [c.y + 1, c.y + 4]) {
      for (let x = x0; x <= x1; x += 2) (ponto(x, y, z0), ponto(x, y, z1));
      for (let z = z0; z <= z1; z += 2) (ponto(x0, y, z), ponto(x1, y, z));
    }
    for (const x of [x0, x1]) for (const z of [z0, z1]) for (let y = c.y - 4; y <= c.y + 12; y++) ponto(x, y, z);
  }
}, 10);

// ---------------------------------------------------------------------
// MENU
// ---------------------------------------------------------------------

/** @param {Player} jogador @param {Carregador} c */
async function menu(jogador, c) {
  const a = area(c);
  const linhas = [
    `Estado: ${resumo(c)}`,
    ``,
    `§lÁrea:§r ${LADO}×${LADO} chunks (${LADO * 16}×${LADO * 16} blocos, a altura toda), de x ${a.x0} a ${a.x1} e z ${a.z0} a ${a.z1}`,
    `§lLigados no mundo:§r ${ativos()}/${MAX_CARREGADORES}`,
    ``,
    `§7Não gasta nada. Só funciona enquanto o Realm estiver aberto.`,
  ];
  const f = new ActionFormData().title("🔷 Chunk Loader").body(linhas.join("\n"));
  /** @type {(() => unknown)[]} */
  const acoes = [];
  if (c.ligado) {
    f.button("⏸ Desligar");
    acoes.push(() => {
      c.ligado = false;
      desativar(c);
      c.msg = "";
      salvar(c);
      jogador.onScreenDisplay.setActionBar("§7Chunk loader desligado.");
    });
  } else {
    f.button("▶ Ligar");
    acoes.push(() => ligar(jogador, c));
  }
  f.button("👁 Mostrar a área (20 s)");
  acoes.push(() => {
    mostrar(c, 20);
    jogador.onScreenDisplay.setActionBar("§aA borda da área está marcada com faíscas verdes.");
  });
  f.button("Fechar");
  const r = await f.show(jogador);
  if (r.canceled || r.selection === undefined || r.selection >= acoes.length) return;
  await acoes[r.selection]();
}

// ---------------------------------------------------------------------
// EVENTOS
// ---------------------------------------------------------------------

world.afterEvents.worldLoad.subscribe(carregar);
system.run(() => {
  if (!carregadores.size) carregar();
});

world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  if (ev.block.typeId !== BLOCO || ev.player.isSneaking) return;
  ev.cancel = true;
  if (!ev.isFirstEvent) return;
  const jogador = ev.player;
  const dim = ev.block.dimension;
  const b = { x: ev.block.x, y: ev.block.y, z: ev.block.z };
  system.run(() => menu(jogador, carregadores.get(chave(dim.id, b)) ?? novo(dim, b)));
});

// colocou: já liga
world.afterEvents.playerPlaceBlock.subscribe((ev) => {
  if (ev.block.typeId !== BLOCO) return;
  ligar(ev.player, novo(ev.dimension, ev.block.location));
});

// quebrou: desliga a área (o bloco cai inteiro)
world.afterEvents.playerBreakBlock.subscribe((ev) => {
  if (ev.brokenBlockPermutation.type.id !== BLOCO) return;
  const c = carregadores.get(chave(ev.dimension.id, ev.block.location));
  if (c) apagar(c);
});
