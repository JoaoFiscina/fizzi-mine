// Fizzi Teleportador — dois blocos ligados em par: clique num, escolha "Teleportar" e você vai para o outro
// (Bedrock, só API estável; funciona no Realm).
//
// Combustível: clique no teleportador com uma pérola do Ender e ela vira ENDER_FUEL_POR_PEROLA de Ender Fuel. Cada
// viagem gasta 1 de fuel por bloco de distância até o outro, tirado do teleportador de onde você sai. O tanque não tem
// limite. Só funciona na mesma dimensão.
//
// Ligar: clique num teleportador → "Ligar com outro" → clique no outro.
// Viajar: clique → "Teleportar": 3 segundos de animação (fique parado) e pronto.
// Quebrar devolve as pérolas inteiras que estavam no tanque.

import { world, system, ItemStack } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";

// ---------------------------------------------------------------------
// CONFIGURAÇÃO (o site troca estes valores)
// ---------------------------------------------------------------------

/** Quanto de Ender Fuel vale uma pérola do Ender (1 de fuel = 1 bloco de distância). */
const ENDER_FUEL_POR_PEROLA = 250;

/** Segundos de animação antes de teleportar. */
const ESPERA_SEGUNDOS = 3;

const BLOCO = "fizzi:teleportador";
const PEROLA = "minecraft:ender_pearl";
const LISTA = "fizzi:teleportadores";

/**
 * @typedef {{ x: number, y: number, z: number }} V3
 * @typedef {import("@minecraft/server").Player} Player
 * @typedef {{ dim: string, x: number, y: number, z: number, fuel: number, par: string, nome: string }} Tp
 * par = chave do outro teleportador ("" = sem par)
 */

// ---------------------------------------------------------------------
// ESTADO (guardado no mundo)
// ---------------------------------------------------------------------

/** @type {Map<string, Tp>} */
const tps = new Map();
const chave = (/** @type {string} */ dim, /** @type {V3} */ b) => `fizzi:tp_${dim}_${b.x}_${b.y}_${b.z}`;
const chaveDe = (/** @type {Tp} */ t) => chave(t.dim, t);

function carregar() {
  try {
    const s = world.getDynamicProperty(LISTA);
    const lista = typeof s === "string" ? /** @type {string[]} */ (JSON.parse(s)) : [];
    for (const k of lista) {
      const v = world.getDynamicProperty(k);
      if (typeof v === "string") tps.set(k, JSON.parse(v));
    }
  } catch {
    /* mundo novo */
  }
}
const salvarLista = () => world.setDynamicProperty(LISTA, JSON.stringify([...tps.keys()]));
const salvar = (/** @type {Tp} */ t) => world.setDynamicProperty(chaveDe(t), JSON.stringify(t));

/** @param {import("@minecraft/server").Dimension} dim @param {V3} b @returns {Tp} */
function novo(dim, b) {
  /** @type {Tp} */
  const t = { dim: dim.id, x: b.x, y: b.y, z: b.z, fuel: 0, par: "", nome: "" };
  tps.set(chaveDe(t), t);
  salvar(t);
  salvarLista();
  return t;
}

/** Tira do mundo e desfaz o par. @param {Tp} t */
function apagar(t) {
  const outro = tps.get(t.par);
  if (outro && outro.par === chaveDe(t)) {
    outro.par = "";
    salvar(outro);
  }
  const k = chaveDe(t);
  tps.delete(k);
  world.setDynamicProperty(k, undefined);
  salvarLista();
}

const nomeDe = (/** @type {Tp} */ t) => t.nome || `${t.x}, ${t.y}, ${t.z}`;
/** Distância em blocos (arredondada para cima). @param {Tp} a @param {Tp} b */
const distancia = (a, b) => Math.ceil(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z));
const perolas = (/** @type {number} */ fuel) => (fuel / ENDER_FUEL_POR_PEROLA).toLocaleString("pt-BR", { maximumFractionDigits: 1 });

// ---------------------------------------------------------------------
// PÉROLAS
// ---------------------------------------------------------------------

/** Tira pérolas do inventário (até `max`). Devolve quantas tirou. @param {Player} p @param {number} max */
function tirarPerolas(p, max) {
  const inv = p.getComponent("minecraft:inventory")?.container;
  if (!inv) return 0;
  let tirou = 0;
  for (let i = 0; i < inv.size && tirou < max; i++) {
    const it = inv.getItem(i);
    if (!it || it.typeId !== PEROLA) continue;
    const n = Math.min(it.amount, max - tirou);
    tirou += n;
    if (n === it.amount) inv.setItem(i);
    else {
      it.amount -= n;
      inv.setItem(i, it);
    }
  }
  return tirou;
}

/** @param {Player} p */
function contarPerolas(p) {
  const inv = p.getComponent("minecraft:inventory")?.container;
  let n = 0;
  if (inv) for (let i = 0; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (it?.typeId === PEROLA) n += it.amount;
  }
  return n;
}

/** @param {Player} p @param {Tp} t @param {number} n */
function abastecer(p, t, n) {
  const tirou = tirarPerolas(p, n);
  if (!tirou) return;
  t.fuel += tirou * ENDER_FUEL_POR_PEROLA;
  salvar(t);
  p.playSound("random.orb");
  p.onScreenDisplay.setActionBar(`§d+${tirou * ENDER_FUEL_POR_PEROLA} Ender Fuel §7(tanque: ${t.fuel}, ≈ ${perolas(t.fuel)} pérolas)`);
}

// ---------------------------------------------------------------------
// LIGAR EM PAR
// ---------------------------------------------------------------------

/** Quem está ligando: jogador → teleportador de onde começou. @type {Map<string, { k: string, ate: number }>} */
const ligando = new Map();

/** @param {Player} p @param {Tp} a @param {Tp} b */
function ligar(p, a, b) {
  for (const t of [a, b]) {
    const antigo = tps.get(t.par);
    if (antigo && antigo !== a && antigo !== b) {
      antigo.par = "";
      salvar(antigo);
    }
  }
  a.par = chaveDe(b);
  b.par = chaveDe(a);
  salvar(a);
  salvar(b);
  p.playSound("random.levelup");
  p.onScreenDisplay.setActionBar(`§aLigados! ${nomeDe(a)} ⇄ ${nomeDe(b)} · ${distancia(a, b)} blocos = ${distancia(a, b)} de fuel por viagem.`);
}

// ---------------------------------------------------------------------
// VIAGEM (3 s de animação e teleporta)
// ---------------------------------------------------------------------

/** Jogadores no meio da animação. @type {Set<string>} */
const viajando = new Set();

/** @param {Player} p @param {Tp} origem */
function viajar(p, origem) {
  const destino = tps.get(origem.par);
  if (!destino) return p.onScreenDisplay.setActionBar("§cEste teleportador não está ligado a outro.");
  const custo = distancia(origem, destino);
  if (origem.fuel < custo)
    return p.onScreenDisplay.setActionBar(`§cFalta Ender Fuel: precisa de ${custo}, tem ${origem.fuel}. Clique com pérolas do Ender no teleportador.`);
  if (viajando.has(p.id)) return;
  viajando.add(p.id);

  const inicio = { ...p.location };
  const dim = p.dimension;
  const total = ESPERA_SEGUNDOS * 20;
  let t = 0;
  try {
    p.playSound("portal.trigger", { volume: 0.6 });
  } catch {
    /* som indisponível */
  }
  const id = system.runInterval(() => {
    t += 2;
    if (!p.isValid) {
      system.clearRun(id);
      viajando.delete(p.id);
      return;
    }
    // andou: cancela
    const dx = p.location.x - inicio.x, dz = p.location.z - inicio.z;
    if (dx * dx + dz * dz > 2.25) {
      system.clearRun(id);
      viajando.delete(p.id);
      p.onScreenDisplay.setActionBar("§7Teleporte cancelado: você se mexeu.");
      return;
    }
    // animação: espiral de partículas subindo em volta do jogador
    const prog = t / total;
    for (let i = 0; i < 3; i++) {
      const ang = t * 0.5 + (i * Math.PI * 2) / 3;
      const r = 1.2 - prog * 0.7;
      const pos = { x: p.location.x + Math.cos(ang) * r, y: p.location.y + prog * 2.2, z: p.location.z + Math.sin(ang) * r };
      for (const part of ["minecraft:portal_reverse_particle", "minecraft:endrod"]) {
        try {
          dim.spawnParticle(part, pos);
        } catch {
          /* partícula indisponível */
        }
      }
    }
    const falta = Math.ceil((total - t) / 20);
    if (falta > 0) p.onScreenDisplay.setActionBar(`§d🌀 Teleportando para ${nomeDe(destino)} em ${falta}…`);
    if (t === total - 10) {
      try {
        p.camera.fade({ fadeTime: { fadeInTime: 0.5, holdTime: 0.3, fadeOutTime: 0.6 }, fadeColor: { red: 0.35, green: 0.05, blue: 0.55 } });
      } catch {
        /* sem efeito de tela */
      }
    }
    if (t < total) return;
    system.clearRun(id);
    viajando.delete(p.id);
    chegar(p, origem, destino, custo);
  }, 2);
}

/** @param {Player} p @param {Tp} origem @param {Tp} destino @param {number} custo */
function chegar(p, origem, destino, custo) {
  // ainda dá? (alguém pode ter quebrado ou gasto o fuel durante a animação)
  if (!tps.has(chaveDe(origem)) || origem.par !== chaveDe(destino) || !tps.has(chaveDe(destino)))
    return p.onScreenDisplay.setActionBar("§cO par foi desfeito durante o teleporte.");
  if (origem.fuel < custo) return p.onScreenDisplay.setActionBar("§cFalta Ender Fuel.");
  const dim = world.getDimension(destino.dim);
  const alvo = { x: destino.x + 0.5, y: destino.y + 1, z: destino.z + 0.5 };
  const lugar = { dimension: dim, rotation: p.getRotation() };

  let bloco;
  try {
    bloco = dim.getBlock(destino);
  } catch {
    bloco = undefined;
  }
  if (bloco) {
    // destino carregado: confere se o outro ainda existe e se tem espaço em cima
    if (bloco.typeId !== BLOCO) {
      apagar(destino);
      return p.onScreenDisplay.setActionBar("§cO outro teleportador não existe mais. O par foi desfeito.");
    }
    if (!p.tryTeleport(alvo, { ...lugar, checkForBlocks: true }))
      return p.onScreenDisplay.setActionBar("§cDestino bloqueado: deixe 2 blocos livres em cima do outro teleportador.");
  } else {
    // destino longe (não carregado): vai e confere ao chegar
    p.teleport(alvo, lugar);
    system.runTimeout(() => conferirChegada(p, origem, destino, custo), 20);
  }
  origem.fuel -= custo;
  salvar(origem);
  efeitoChegada(p);
}

/** @param {Player} p @param {Tp} origem @param {Tp} destino @param {number} custo */
function conferirChegada(p, origem, destino, custo) {
  let b;
  try {
    b = world.getDimension(destino.dim).getBlock(destino);
  } catch {
    return;
  }
  if (!b || b.typeId === BLOCO) return;
  // o outro tinha sumido: desfaz o par e devolve o fuel
  apagar(destino);
  if (tps.has(chaveDe(origem))) {
    origem.fuel += custo;
    salvar(origem);
  }
  if (p.isValid) p.onScreenDisplay.setActionBar("§cO outro teleportador não existe mais: par desfeito e fuel devolvido.");
}

/** @param {Player} p */
function efeitoChegada(p) {
  system.run(() => {
    if (!p.isValid) return;
    try {
      p.playSound("mob.endermen.portal");
      for (let i = 0; i < 12; i++)
        p.dimension.spawnParticle("minecraft:portal_reverse_particle", { x: p.location.x + Math.random() - 0.5, y: p.location.y + Math.random() * 2, z: p.location.z + Math.random() - 0.5 });
    } catch {
      /* efeito indisponível */
    }
  });
}

// ---------------------------------------------------------------------
// MENU
// ---------------------------------------------------------------------

/** @param {Player} p @param {Tp} t */
async function menu(p, t) {
  const outro = tps.get(t.par);
  const tem = contarPerolas(p);
  const linhas = [`§lEnder Fuel:§r ${t.fuel} §7(≈ ${perolas(t.fuel)} pérolas; cada pérola = ${ENDER_FUEL_POR_PEROLA})`, ``];
  if (outro) {
    const d = distancia(t, outro);
    linhas.push(`§lLigado a:§r ${nomeDe(outro)}`, `§lDistância:§r ${d} blocos = ${d} de fuel por viagem`, `§lViagens com o tanque:§r ${Math.floor(t.fuel / Math.max(1, d))}`);
  } else linhas.push("§7Ainda sem par. Use \"Ligar com outro\" e depois clique no outro teleportador.");
  linhas.push("", "§7Clique com pérolas do Ender na mão para colocar uma de cada vez.");

  const f = new ActionFormData().title(`🌀 ${t.nome || "Teleportador"}`).body(linhas.join("\n"));
  /** @type {(() => unknown)[]} */
  const acoes = [];
  if (outro) {
    f.button(`🌀 Teleportar (${distancia(t, outro)} de fuel)`, "textures/items/ender_pearl");
    acoes.push(() => viajar(p, t));
  }
  if (tem > 0) {
    f.button(`⛽ Colocar todas as pérolas (${tem} = ${tem * ENDER_FUEL_POR_PEROLA} de fuel)`);
    acoes.push(() => abastecer(p, t, tem));
  }
  f.button(outro ? "🔗 Ligar com outro (troca o par)" : "🔗 Ligar com outro");
  acoes.push(() => {
    ligando.set(p.id, { k: chaveDe(t), ate: system.currentTick + 20 * 60 });
    p.onScreenDisplay.setActionBar("§eAgora clique no outro teleportador (tem 1 minuto).");
  });
  f.button("✏ Dar um nome");
  acoes.push(() => renomear(p, t));
  if (outro) {
    f.button("✂ Desfazer o par");
    acoes.push(() => {
      t.par = "";
      outro.par = "";
      salvar(t);
      salvar(outro);
      p.onScreenDisplay.setActionBar("§7Par desfeito.");
    });
  }
  f.button("Fechar");
  const r = await f.show(p);
  if (r.canceled || r.selection === undefined || r.selection >= acoes.length) return;
  await acoes[r.selection]();
}

/** @param {Player} p @param {Tp} t */
async function renomear(p, t) {
  const r = await new ModalFormData().title("✏ Nome do teleportador").textField("Nome (ex.: Casa, Mina, Fazenda)", "Casa", { defaultValue: t.nome }).show(p);
  if (r.canceled || !r.formValues) return;
  t.nome = String(r.formValues[0] ?? "").trim().slice(0, 24);
  salvar(t);
  p.onScreenDisplay.setActionBar(`§aNome: ${nomeDe(t)}`);
}

// ---------------------------------------------------------------------
// EVENTOS
// ---------------------------------------------------------------------

world.afterEvents.worldLoad.subscribe(carregar);
system.run(() => {
  if (!tps.size) carregar();
});

world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  if (ev.block.typeId !== BLOCO || ev.player.isSneaking) return;
  ev.cancel = true;
  if (!ev.isFirstEvent) return;
  const p = ev.player;
  const dim = ev.block.dimension;
  const b = { x: ev.block.x, y: ev.block.y, z: ev.block.z };
  const comPerola = ev.itemStack?.typeId === PEROLA;
  system.run(() => {
    const t = tps.get(chave(dim.id, b)) ?? novo(dim, b);
    // terminando de ligar
    const l = ligando.get(p.id);
    if (l && system.currentTick <= l.ate) {
      ligando.delete(p.id);
      const a = tps.get(l.k);
      if (!a) return p.onScreenDisplay.setActionBar("§cO primeiro teleportador não existe mais.");
      if (a === t) return p.onScreenDisplay.setActionBar("§7Ligação cancelada (é o mesmo teleportador).");
      if (a.dim !== t.dim) return p.onScreenDisplay.setActionBar("§cSó dá para ligar teleportadores na mesma dimensão.");
      return ligar(p, a, t);
    }
    if (comPerola) return abastecer(p, t, 1);
    menu(p, t);
  });
});

world.afterEvents.playerPlaceBlock.subscribe((ev) => {
  if (ev.block.typeId !== BLOCO) return;
  novo(ev.dimension, ev.block.location);
  ev.player.onScreenDisplay.setActionBar("§dTeleportador colocado. Clique nele para ligar com outro.");
});

// quebrou: devolve as pérolas inteiras do tanque e desfaz o par
world.afterEvents.playerBreakBlock.subscribe((ev) => {
  if (ev.brokenBlockPermutation.type.id !== BLOCO) return;
  const t = tps.get(chave(ev.dimension.id, ev.block.location));
  if (!t) return;
  let n = Math.floor(t.fuel / ENDER_FUEL_POR_PEROLA);
  const centro = { x: t.x + 0.5, y: t.y + 0.5, z: t.z + 0.5 };
  while (n > 0) {
    const q = Math.min(16, n);
    n -= q;
    try {
      ev.dimension.spawnItem(new ItemStack(PEROLA, q), centro);
    } catch {
      /* não deu para soltar */
    }
  }
  apagar(t);
});

// sumiu sem ser quebrado (explosão, comando): tira da lista. E brilho em cima dos ligados.
system.runInterval(() => {
  for (const t of [...tps.values()]) {
    let b;
    try {
      b = world.getDimension(t.dim).getBlock(t);
    } catch {
      continue;
    }
    if (!b) continue;
    if (b.typeId !== BLOCO) {
      apagar(t);
      continue;
    }
    if (t.par) {
      try {
        b.dimension.spawnParticle("minecraft:portal_reverse_particle", { x: t.x + 0.5, y: t.y + 1.1, z: t.z + 0.5 });
      } catch {
        /* partícula indisponível */
      }
    }
  }
}, 40);
