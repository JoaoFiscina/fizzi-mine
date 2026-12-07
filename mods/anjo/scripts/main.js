// Fizzi Anjo de Pedra — estátua guardiã que só se mexe quando ninguém está olhando (Bedrock, só API estável;
// funciona no Realm).
//
// Coloque o Altar do Anjo: um Anjo de Pedra sobe do chão em cima dele. O anjo não morre de jeito nenhum; o único jeito
// de acabar com ele é achar o Altar e quebrar. Ele anda até DISTANCIA blocos longe do Altar.
//
// O olhar: várias vezes por segundo o script confere se algum jogador está com o anjo no campo de visão (sem parede no
// meio). Se estiver, o anjo trava na hora, numa pose nova. Ninguém olhando: ele corre. Caça só jogadores — todos,
// inclusive quem colocou o Altar.
//
// O medo: perto dele o coração acelera e a vista escurece nas bordas; atrás de você, pedra arrastando. E de vez em
// quando você pisca: a tela apaga por um instante... e ele está mais perto.

import { world, system, ItemStack } from "@minecraft/server";

// ---------------------------------------------------------------------
// CONFIGURAÇÃO (o site troca estes valores)
// ---------------------------------------------------------------------

/** Até quantos blocos do Altar o anjo pode ir. */
const DISTANCIA = 50;

/** Quantos Altares podem existir no mundo (cada um com um anjo). */
const MAX_ALTARES = 6;

/** Em vez de só dar dano, o toque manda o jogador para longe (100 a 300 blocos; só no Mundo Normal). */
const TOQUE_TELEPORTA = false;

const ANJO = "fizzi:anjo_pedra";
const ALTAR = "fizzi:altar_anjo";
const LISTA = "fizzi:altares";
/** Ângulo do campo de visão que conta como "olhando" (cosseno de ~60°: um pouco mais largo que a tela). */
const COS_VISAO = 0.5;
/** De mais longe que isso, ninguém "vê" o anjo. */
const ALCANCE_VISAO = 96;
/** Blocos que deixam ver através (o raio continua). */
const TRANSPARENTE = /glass|pane|leaves|ice|bars|fence|chain|lantern|torch|vine|kelp|scaffolding|light_block|rail|carpet|button|lever|sign|banner|flower|sapling|grass|fern|bush|web/;
const POSES = 3;

/**
 * @typedef {{ x: number, y: number, z: number }} V3
 * @typedef {import("@minecraft/server").Entity} Entity
 * @typedef {import("@minecraft/server").Player} Player
 * @typedef {{ dim: string, x: number, y: number, z: number, dono: string, nomeDono: string, geracao: number, sumido: number }} Altar
 * geracao = muda quando nasce outro anjo no lugar de um que sumiu
 */

// ---------------------------------------------------------------------
// ESTADO (guardado no mundo)
// ---------------------------------------------------------------------

/** @type {Map<string, Altar>} */
const altares = new Map();
/** Só depois de ler os altares salvos: antes disso todo anjo pareceria órfão e viraria pó. */
let pronto = false;
const chave = (/** @type {string} */ dim, /** @type {V3} */ b) => `fizzi:aa_${dim}_${b.x}_${b.y}_${b.z}`;
const chaveDe = (/** @type {Altar} */ a) => chave(a.dim, a);

function carregar() {
  pronto = true;
  try {
    const s = world.getDynamicProperty(LISTA);
    const lista = typeof s === "string" ? /** @type {string[]} */ (JSON.parse(s)) : [];
    for (const k of lista) {
      const v = world.getDynamicProperty(k);
      if (typeof v === "string") altares.set(k, JSON.parse(v));
    }
  } catch {
    /* mundo novo */
  }
}
const salvarLista = () => world.setDynamicProperty(LISTA, JSON.stringify([...altares.keys()]));
const salvar = (/** @type {Altar} */ a) => world.setDynamicProperty(chaveDe(a), JSON.stringify(a));


// ---------------------------------------------------------------------
// ANJO: nascer, virar pó
// ---------------------------------------------------------------------

/** @param {Altar} a */
function nascer(a) {
  const dim = world.getDimension(a.dim);
  try {
    const e = dim.spawnEntity(ANJO, { x: a.x + 0.5, y: a.y + 1, z: a.z + 0.5 });
    e.setDynamicProperty("fizzi:altar", chaveDe(a));
    e.setDynamicProperty("fizzi:geracao", a.geracao);
    e.triggerEvent("fizzi:soltar");
    // animação de subir do chão (1,5 s); depois fica marcado para não repetir ao recarregar o chunk
    system.runTimeout(() => {
      if (e.isValid) e.setProperty("fizzi:nasceu", true);
    }, 30);
    poeira(dim, { x: a.x + 0.5, y: a.y + 1, z: a.z + 0.5 }, 14);
    return e;
  } catch {
    return undefined;
  }
}

/** Some numa nuvem de pó de pedra. @param {Entity} e */
function virarPo(e) {
  try {
    const l = e.location;
    poeira(e.dimension, l, 30);
    e.dimension.playSound("dig.stone", l, { volume: 1, pitch: 0.6 });
    e.remove();
  } catch {
    /* já sumiu */
  }
}

/** @param {import("@minecraft/server").Dimension} dim @param {V3} l @param {number} n */
function poeira(dim, l, n) {
  for (let i = 0; i < n; i++) {
    const p = { x: l.x + (Math.random() - 0.5) * 1.2, y: l.y + Math.random() * 2.2, z: l.z + (Math.random() - 0.5) * 1.2 };
    for (const part of ["minecraft:basic_smoke_particle", "minecraft:basic_crit_particle"]) {
      try {
        dim.spawnParticle(part, p);
      } catch {
        /* partícula indisponível */
      }
    }
  }
}

// ---------------------------------------------------------------------
// O OLHAR
// ---------------------------------------------------------------------

/** Algum jogador está olhando para o anjo? @param {Entity} e @param {Player[]} jogadores */
function visto(e, jogadores) {
  const base = e.location;
  const alvos = [
    { x: base.x, y: base.y + 1.0, z: base.z },
    { x: base.x, y: base.y + 1.9, z: base.z },
    { x: base.x, y: base.y + 0.2, z: base.z },
  ];
  for (const p of jogadores) {
    if (p.dimension.id !== e.dimension.id) continue;
    const olho = p.getHeadLocation();
    const dir = p.getViewDirection();
    for (const alvo of alvos) {
      const dx = alvo.x - olho.x, dy = alvo.y - olho.y, dz = alvo.z - olho.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > ALCANCE_VISAO) break;
      if (d < 1.5) return true; // colado no jogador: conta como visto (não "pisca" encostado)
      const u = { x: dx / d, y: dy / d, z: dz / d };
      if (u.x * dir.x + u.y * dir.y + u.z * dir.z < COS_VISAO) continue;
      if (semParede(p.dimension, olho, u, d)) return true;
    }
  }
  return false;
}

/** O raio do olho até o anjo passa sem bater em bloco sólido? (vidro, folhas e afins deixam ver)
 * @param {import("@minecraft/server").Dimension} dim @param {V3} de @param {V3} u @param {number} d */
function semParede(dim, de, u, d) {
  let origem = de, falta = d;
  for (let i = 0; i < 4; i++) {
    let hit;
    try {
      hit = dim.getBlockFromRay(origem, u, { maxDistance: falta, includeLiquidBlocks: false, includePassableBlocks: false });
    } catch {
      return true; // fora da área carregada: na dúvida, conta como visto (o anjo não anda na sua cara)
    }
    if (!hit) return true;
    if (!TRANSPARENTE.test(hit.block.typeId)) return false;
    const b = hit.block.location;
    const percorrido = Math.hypot(b.x + hit.faceLocation.x - origem.x, b.y + hit.faceLocation.y - origem.y, b.z + hit.faceLocation.z - origem.z) + 0.6;
    falta -= percorrido;
    if (falta <= 0) return true;
    origem = { x: origem.x + u.x * percorrido, y: origem.y + u.y * percorrido, z: origem.z + u.z * percorrido };
  }
  return true;
}

/** Estado de cada anjo carregado: travado ou não. @type {Map<string, boolean>} */
const travado = new Map();

/** @param {Entity} e @param {boolean} ver */
function aplicarOlhar(e, ver) {
  const antes = travado.get(e.id);
  if (antes === ver) return;
  travado.set(e.id, ver);
  if (ver) {
    e.triggerEvent("fizzi:congelar");
    try {
      e.clearVelocity();
    } catch {
      /* sem velocidade */
    }
    // pose nova a cada vez que alguém volta a olhar (só se ele andou desde a última)
    if (antes === false) {
      const atual = Number(e.getProperty("fizzi:pose") ?? 0);
      e.setProperty("fizzi:pose", (atual + 1 + Math.floor(Math.random() * (POSES - 1))) % POSES);
    }
  } else e.triggerEvent("fizzi:soltar");
}

// ---------------------------------------------------------------------
// LAÇO
// ---------------------------------------------------------------------

/** Anjos carregados agora, de todas as dimensões. */
function anjos() {
  /** @type {Entity[]} */
  const lista = [];
  for (const d of ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"]) {
    try {
      lista.push(...world.getDimension(d).getEntities({ type: ANJO }));
    } catch {
      /* dimensão indisponível */
    }
  }
  return lista;
}

/** Altar do anjo, ou nada se o anjo for "órfão" (altar quebrado, ou foi chamado outro no lugar). @param {Entity} e */
function altarDo(e) {
  const k = e.getDynamicProperty("fizzi:altar");
  const a = typeof k === "string" ? altares.get(k) : undefined;
  if (!a || e.getDynamicProperty("fizzi:geracao") !== a.geracao) return undefined;
  return a;
}

// todo tick: travar/soltar (tem que ser rápido, senão dá para ver ele andando)
system.runInterval(() => {
  if (!pronto) return;
  const lista = anjos();
  if (!lista.length) return;
  const agora = system.currentTick;
  const jogadores = world.getAllPlayers();
  // quem está piscando não vê nada
  const olhando = jogadores.filter((p) => !((piscando.get(p.id) ?? 0) > agora));
  maisPerto.clear();
  for (const e of lista) {
    const a = altarDo(e);
    if (!a) {
      virarPo(e);
      continue;
    }
    const ver = visto(e, olhando);
    aplicarOlhar(e, ver);
    for (const p of jogadores) {
      if (p.dimension.id !== e.dimension.id) continue;
      const d = Math.hypot(p.location.x - e.location.x, p.location.y - e.location.y, p.location.z - e.location.z);
      const m = maisPerto.get(p.id);
      if (!m || d < m.d) maisPerto.set(p.id, { d, e, visto: ver });
    }
  }
}, 1);

// ---------------------------------------------------------------------
// O MEDO: coração, escuridão, pedra arrastando, a piscada
// ---------------------------------------------------------------------

/** Anjo mais perto de cada jogador (refeito todo tick). @type {Map<string, { d: number, e: Entity, visto: boolean }>} */
const maisPerto = new Map();
/** Até que tick o jogador está de olhos fechados. @type {Map<string, number>} */
const piscando = new Map();
/** Quando o jogador pisca de novo. @type {Map<string, number>} */
const proximaPiscada = new Map();
/** Quando pode tocar o som da caverna de novo. @type {Map<string, number>} */
const proximoArrepio = new Map();
/** Onde cada anjo estava no último segundo (para o som de pedra arrastando). @type {Map<string, V3>} */
const ultimoLugar = new Map();

/** @param {Player} p @param {string} som @param {V3} [onde] @param {number} [volume] @param {number} [pitch] */
function tocar(p, som, onde, volume = 1, pitch = 1) {
  try {
    p.playSound(som, { location: onde, volume, pitch });
  } catch {
    /* som indisponível */
  }
}

/** A tela apaga por um instante; enquanto isso o anjo chega mais perto. @param {Player} p @param {Entity} e */
function piscar(p, e) {
  const agora = system.currentTick;
  try {
    p.camera.fade({ fadeTime: { fadeInTime: 0.1, holdTime: 0.35, fadeOutTime: 0.2 }, fadeColor: { red: 0, green: 0, blue: 0 } });
  } catch {
    return; // sem efeito de tela: sem piscada
  }
  piscando.set(p.id, agora + 11);
  system.runTimeout(() => aproximar(e, p), 4);
}

/** Pula até 3 blocos na direção do jogador (só para onde cabe), já virado para ele. @param {Entity} e @param {Player} p */
function aproximar(e, p) {
  if (!e.isValid || !p.isValid || e.dimension.id !== p.dimension.id) return;
  const l = e.location, alvo = p.location;
  const dx = alvo.x - l.x, dz = alvo.z - l.z;
  const d = Math.hypot(dx, dz);
  const passo = Math.min(3, d - 1.6);
  if (passo <= 0.3) return;
  const livre = (/** @type {V3} */ q) => {
    try {
      const pe = e.dimension.getBlock(q), cabeca = e.dimension.getBlock({ x: q.x, y: q.y + 1, z: q.z });
      const chao = e.dimension.getBlock({ x: q.x, y: q.y - 1, z: q.z });
      return !!pe && !!cabeca && !!chao && pe.isAir && cabeca.isAir && !chao.isAir && !chao.isLiquid;
    } catch {
      return false;
    }
  };
  for (const sobe of [0, 1, -1]) {
    const q = { x: l.x + (dx / d) * passo, y: Math.floor(l.y) + sobe, z: l.z + (dz / d) * passo };
    if (!livre({ x: Math.floor(q.x), y: q.y, z: Math.floor(q.z) })) continue;
    try {
      e.teleport(q, { facingLocation: { x: alvo.x, y: q.y + 1, z: alvo.z } });
    } catch {
      /* não deu */
    }
    return;
  }
}

system.runInterval(() => {
  if (!pronto) return;
  const agora = system.currentTick;
  for (const p of world.getAllPlayers()) {
    const m = maisPerto.get(p.id);
    if (!m || !m.e.isValid) {
      proximaPiscada.delete(p.id);
      continue;
    }
    // coração acelerando
    if (m.d <= 10) tocar(p, "mob.warden.heartbeat", undefined, m.d <= 5 ? 1 : 0.6, m.d <= 5 ? 1.25 : 1);
    // a vista escurece nas bordas
    if (m.d <= 12) {
      try {
        p.addEffect("darkness", 60, { amplifier: 0, showParticles: false });
      } catch {
        /* efeito indisponível */
      }
    }
    // arrepio quando ele começa a caçar você
    if (m.d <= 28 && agora >= (proximoArrepio.get(p.id) ?? 0)) {
      tocar(p, "ambient.cave", m.e.location, 0.9, 0.8);
      proximoArrepio.set(p.id, agora + 20 * 90);
    }
    // a piscada: só quando você está encarando ele, a cada 6–11 s
    if (m.d <= 16 && m.visto) {
      const prox = proximaPiscada.get(p.id);
      if (prox === undefined) proximaPiscada.set(p.id, agora + 60 + Math.floor(Math.random() * 60));
      else if (agora >= prox) {
        piscar(p, m.e);
        proximaPiscada.set(p.id, agora + 120 + Math.floor(Math.random() * 100));
      }
    }
  }
  // pedra arrastando: o anjo andou e tem alguém perto (que não está vendo)
  for (const e of anjos()) {
    const antes = ultimoLugar.get(e.id);
    const l = e.location;
    ultimoLugar.set(e.id, { x: l.x, y: l.y, z: l.z });
    if (!antes || Math.hypot(l.x - antes.x, l.z - antes.z) < 0.6) continue;
    for (const p of e.dimension.getPlayers({ location: l, maxDistance: 18 })) tocar(p, "dig.stone", l, 0.7, 0.45);
  }
}, 20);

// a cada segundo: coleira de DISTANCIA blocos, altar sumido, anjo sumido, brilho do altar
let segundos = 0;
system.runInterval(() => {
  if (!pronto) return;
  segundos++;
  const vivos = new Set();
  const carregados = anjos();
  for (const e of carregados) {
    const a = altarDo(e);
    if (!a) continue;
    vivos.add(chaveDe(a));
    const l = e.location;
    const longe = Math.hypot(l.x - a.x - 0.5, l.z - a.z - 0.5) > DISTANCIA + 2 || e.dimension.id !== a.dim;
    if (longe && !travado.get(e.id)) {
      try {
        e.teleport({ x: a.x + 0.5, y: a.y + 1, z: a.z + 0.5 }, { dimension: world.getDimension(a.dim) });
      } catch {
        /* destino fora da área carregada */
      }
    }
  }
  const ids = new Set(carregados.map((e) => e.id));
  for (const id of [...travado.keys()]) if (!ids.has(id)) travado.delete(id);

  for (const a of [...altares.values()]) {
    let b;
    try {
      b = world.getDimension(a.dim).getBlock(a);
    } catch {
      continue;
    }
    if (!b) continue; // longe de todo mundo
    if (b.typeId !== ALTAR) {
      apagar(a); // tirado sem ser quebrado
      continue;
    }
    // lágrimas do altar
    if (segundos % 2 === 0) {
      for (const part of ["minecraft:obsidian_tear_particle", "minecraft:basic_smoke_particle"]) {
        try {
          b.dimension.spawnParticle(part, { x: a.x + 0.2 + Math.random() * 0.6, y: a.y + 0.05, z: a.z + 0.2 + Math.random() * 0.6 });
          break;
        } catch {
          /* tenta a próxima */
        }
      }
    }
    // o anjo sumiu (comando, bug): depois de 15 s sem ele por perto, nasce outro e o antigo vira pó se aparecer
    if (vivos.has(chaveDe(a))) a.sumido = 0;
    else if (++a.sumido >= 15) {
      a.sumido = 0;
      a.geracao++;
      salvar(a);
      nascer(a);
    }
  }
}, 20);

// ---------------------------------------------------------------------
// ALTAR: colocar, quebrar
// ---------------------------------------------------------------------

/** @param {Altar} a */
function apagar(a) {
  const k = chaveDe(a);
  altares.delete(k);
  world.setDynamicProperty(k, undefined);
  salvarLista();
  for (const e of anjos()) if (e.getDynamicProperty("fizzi:altar") === k) virarPo(e);
}

world.afterEvents.playerPlaceBlock.subscribe((ev) => {
  if (ev.block.typeId !== ALTAR) return;
  const p = ev.player;
  if (altares.size >= MAX_ALTARES) {
    // limite do mundo: devolve o altar
    ev.block.setType("minecraft:air");
    const volta = p.getComponent("minecraft:inventory")?.container?.addItem(new ItemStack(ALTAR, 1));
    if (volta) p.dimension.spawnItem(volta, p.location); // inventário cheio: cai no chão
    p.onScreenDisplay.setActionBar(`§cO mundo já tem ${MAX_ALTARES} Altares do Anjo (o limite).`);
    return;
  }
  const b = ev.block.location;
  /** @type {Altar} */
  const a = { dim: ev.dimension.id, x: b.x, y: b.y, z: b.z, dono: p.id, nomeDono: p.name, geracao: 1, sumido: 0 };
  altares.set(chaveDe(a), a);
  salvar(a);
  salvarLista();
  nascer(a);
  p.onScreenDisplay.setActionBar("§7Um Anjo de Pedra sobe do altar... §fNão tire os olhos dele. §7Nem você está a salvo.");
});

world.afterEvents.playerBreakBlock.subscribe((ev) => {
  if (ev.brokenBlockPermutation.type.id !== ALTAR) return;
  const a = altares.get(chave(ev.dimension.id, ev.block.location));
  if (!a) return;
  apagar(a);
  ev.player.onScreenDisplay.setActionBar("§7O altar quebrou. O Anjo de Pedra virou pó.");
});

// ---------------------------------------------------------------------
// TOQUE QUE MANDA PARA LONGE (opcional)
// ---------------------------------------------------------------------

world.afterEvents.entityHurt.subscribe((ev) => {
  if (!TOQUE_TELEPORTA) return;
  if (ev.damageSource.damagingEntity?.typeId !== ANJO || ev.hurtEntity.typeId !== "minecraft:player") return;
  const p = /** @type {Player} */ (ev.hurtEntity);
  if (p.dimension.id !== "minecraft:overworld") return;
  const ang = Math.random() * Math.PI * 2;
  const d = 100 + Math.random() * 200;
  const x = Math.floor(p.location.x + Math.cos(ang) * d), z = Math.floor(p.location.z + Math.sin(ang) * d);
  try {
    // o spreadplayers acha chão firme mesmo em chunk que ainda não carregou
    p.runCommand(`spreadplayers ${x} ${z} 0 8 @s`);
    p.onScreenDisplay.setActionBar("§7O anjo tocou você... e você está em outro lugar.");
  } catch {
    /* não deu */
  }
});

// ---------------------------------------------------------------------
// INÍCIO
// ---------------------------------------------------------------------

world.afterEvents.worldLoad.subscribe(carregar);
system.run(() => {
  if (!pronto) carregar();
});
