// Fizzi Quarry — bloco que cava uma área sozinho, camada por camada, e guarda tudo num baú (Bedrock, só API estável;
// funciona no Realm).
//
// Coloque a Quarry e um baú (ou barril) encostado nela. Clique na Quarry para abrir o menu: escolher o tamanho da área
// (até 32×32), a profundidade (até 150), a direção, ver a área antes de ligar, ligar e desligar.
//
// Gasto justo:
// - carvão (no baú) é o combustível: 1 carvão rende BLOCOS_POR_CARVAO blocos (bloco de carvão, balde de lava e vara de
//   blaze valem o mesmo que na fornalha);
// - módulos aceleram, mas cada aceleração custa: ⚡ velocidade gasta mais carvão e também redstone; 🍃 eficiência economiza
//   carvão mas deixa mais lenta; 💎 fortuna dobra minérios às vezes, e dobra o gasto de carvão.
// - Segure o módulo e clique na Quarry para instalar (até MAX_MODULOS). Todo módulo leva uma barra de netherite no craft.
//
// Ela só cava enquanto a área estiver carregada (alguém por perto). Quando você volta, ela continua de onde parou.

import { world, system, ItemStack } from "@minecraft/server";
import { ActionFormData, ModalFormData, MessageFormData } from "@minecraft/server-ui";

// ---------------------------------------------------------------------
// CONFIGURAÇÃO (o site troca estes valores)
// ---------------------------------------------------------------------

/** Sem módulos: segundos para quebrar cada bloco. */
const SEGUNDOS_POR_BLOCO = 2;
/** Quantos blocos 1 carvão rende, sem módulos. */
const BLOCOS_POR_CARVAO = 16;
/** Quantos módulos cabem numa Quarry. */
const MAX_MODULOS = 10;
/** Tamanho da área quando a Quarry é colocada. */
const AREA_PADRAO = 16;
/** Profundidade quando a Quarry é colocada. */
const PROFUNDIDADE_PADRAO = 64;
/** Água e lava viram pedregulho (tirado do baú). */
const TAMPAR_LIQUIDOS = true;

const AREA_MAX = 32;
const PROFUNDIDADE_MAX = 150;
/** Cada módulo de velocidade gasta 1 redstone a cada tantos blocos. */
const BLOCOS_POR_REDSTONE = 32;

const BLOCO = "fizzi:quarry";
const MOD_VEL = "fizzi:modulo_velocidade";
const MOD_EFI = "fizzi:modulo_eficiencia";
const MOD_FORT = "fizzi:modulo_fortuna";
const LISTA = "fizzi:quarries";

/** Combustível: quantos carvões vale cada item (como na fornalha). */
const COMBUSTIVEL = /** @type {Record<string, number>} */ ({
  "minecraft:coal": 1,
  "minecraft:charcoal": 1,
  "minecraft:coal_block": 10,
  "minecraft:lava_bucket": 12.5,
  "minecraft:blaze_rod": 1.5,
});
/** Energia: quantas redstones vale cada item. */
const ENERGIA = /** @type {Record<string, number>} */ ({ "minecraft:redstone": 1, "minecraft:redstone_block": 9 });

/** Nunca quebra estes (nem nada que tenha inventário, como baús e fornalhas). */
const PROTEGIDOS = new Set([
  BLOCO,
  "minecraft:bedrock",
  "minecraft:barrier",
  "minecraft:mob_spawner",
  "minecraft:trial_spawner",
  "minecraft:vault",
  "minecraft:end_portal_frame",
  "minecraft:end_portal",
  "minecraft:portal",
  "minecraft:end_gateway",
  "minecraft:reinforced_deepslate",
  "minecraft:command_block",
  "minecraft:chain_command_block",
  "minecraft:repeating_command_block",
  "minecraft:structure_block",
  "minecraft:jigsaw",
  "minecraft:light_block",
]);

/** Minérios que a fortuna dobra às vezes. */
const MINERIOS = new Set(
  ["coal", "diamond", "emerald", "lapis", "redstone", "lit_redstone", "copper", "quartz", "nether_gold"].flatMap((m) => [
    `minecraft:${m}_ore`,
    `minecraft:deepslate_${m}_ore`,
  ]),
);

const DIRECOES = [
  { nome: "Norte ⬆", dx: 0, dz: -1 },
  { nome: "Leste ➡", dx: 1, dz: 0 },
  { nome: "Sul ⬇", dx: 0, dz: 1 },
  { nome: "Oeste ⬅", dx: -1, dz: 0 },
];

/**
 * @typedef {{ x: number, y: number, z: number }} V3
 * @typedef {import("@minecraft/server").Player} Player
 * @typedef {import("@minecraft/server").Dimension} Dimension
 * @typedef {import("@minecraft/server").Container} Container
 * @typedef {{
 *   dim: string, x: number, y: number, z: number,
 *   dir: number, larg: number, comp: number, prof: number,
 *   i: number, feitos: number, ligada: boolean, msg: string,
 *   vel: number, efi: number, fort: number,
 *   tanque: number, energia: number,
 * }} Quarry
 */

// ---------------------------------------------------------------------
// ESTADO (guardado no mundo)
// ---------------------------------------------------------------------

/** @type {Map<string, Quarry>} */
const quarries = new Map();
/** Quarries com mudança ainda não salva. @type {Set<string>} */
const sujas = new Set();
/** Créditos de velocidade (frações de bloco) de cada Quarry. @type {Map<string, number>} */
const ritmo = new Map();
/** Minérios quebrados com fortuna, esperando o drop aparecer. @type {Map<string, (V3 & { t: number })[]>} */
const fortunas = new Map();
/** Até quando mostrar a área de cada Quarry. @type {Map<string, number>} */
const mostrando = new Map();

const chave = (/** @type {string} */ dim, /** @type {V3} */ b) => `fizzi:q_${dim}_${b.x}_${b.y}_${b.z}`;
const chaveDe = (/** @type {Quarry} */ q) => chave(q.dim, q);

function carregar() {
  try {
    const s = world.getDynamicProperty(LISTA);
    const lista = typeof s === "string" ? /** @type {string[]} */ (JSON.parse(s)) : [];
    for (const k of lista) {
      const v = world.getDynamicProperty(k);
      if (typeof v === "string") quarries.set(k, JSON.parse(v));
    }
  } catch {
    /* mundo novo */
  }
}

function salvarLista() {
  world.setDynamicProperty(LISTA, JSON.stringify([...quarries.keys()]));
}

/** @param {Quarry} q */
function salvar(q) {
  world.setDynamicProperty(chaveDe(q), JSON.stringify(q));
  sujas.delete(chaveDe(q));
}

/** @param {Quarry} q */
function apagar(q) {
  const k = chaveDe(q);
  quarries.delete(k);
  sujas.delete(k);
  ritmo.delete(k);
  fortunas.delete(k);
  mostrando.delete(k);
  world.setDynamicProperty(k, undefined);
  salvarLista();
}

/** Direção para onde o jogador olha (0 norte, 1 leste, 2 sul, 3 oeste). @param {Player} p */
function direcaoDoOlhar(p) {
  const v = p.getViewDirection();
  if (Math.abs(v.x) > Math.abs(v.z)) return v.x > 0 ? 1 : 3;
  return v.z > 0 ? 2 : 0;
}

/** @param {Dimension} dim @param {V3} b @param {number} dir @returns {Quarry} */
function nova(dim, b, dir) {
  /** @type {Quarry} */
  const q = {
    dim: dim.id, x: b.x, y: b.y, z: b.z,
    dir, larg: AREA_PADRAO, comp: AREA_PADRAO, prof: PROFUNDIDADE_PADRAO,
    i: 0, feitos: 0, ligada: false, msg: "",
    vel: 0, efi: 0, fort: 0, tanque: 0, energia: 0,
  };
  quarries.set(chaveDe(q), q);
  salvar(q);
  salvarLista();
  return q;
}

// ---------------------------------------------------------------------
// CONTAS (velocidade e gasto)
// ---------------------------------------------------------------------

const modulos = (/** @type {Quarry} */ q) => q.vel + q.efi + q.fort;
/** Blocos por segundo. */
const velocidade = (/** @type {Quarry} */ q) => ((1 + q.vel) / Math.max(0.05, SEGUNDOS_POR_BLOCO)) * Math.pow(0.9, q.efi);
/** Carvão gasto por bloco, em "blocos de carvão" (1 = um bloco quebrado sem módulos). */
const gastoCarvao = (/** @type {Quarry} */ q) => (1 + 0.5 * q.vel) * Math.max(0.25, Math.pow(0.75, q.efi)) * (q.fort ? 2 : 1);
/** Redstone gasta por bloco. */
const gastoRedstone = (/** @type {Quarry} */ q) => q.vel / BLOCOS_POR_REDSTONE;

const porArea = (/** @type {Quarry} */ q) => q.larg * q.comp;

/** Quantas camadas cabem até o fundo do mundo. @param {Quarry} q */
function camadas(q) {
  let min = -64;
  try {
    min = world.getDimension(q.dim).heightRange.min;
  } catch {
    /* padrão */
  }
  return Math.max(0, Math.min(q.prof, q.y - min));
}
const total = (/** @type {Quarry} */ q) => porArea(q) * camadas(q);

/** Posição do bloco número i da área (camada por camada, em zigue-zague). @param {Quarry} q @param {number} i @returns {V3} */
function posicao(q, i) {
  const n = porArea(q);
  const camada = Math.floor(i / n);
  const r = i % n;
  const linha = Math.floor(r / q.larg);
  let col = r % q.larg;
  if (linha % 2) col = q.larg - 1 - col;
  const d = DIRECOES[q.dir];
  const f = linha + 1;
  const s = col - Math.floor((q.larg - 1) / 2);
  return { x: q.x + d.dx * f - d.dz * s, y: q.y - camada, z: q.z + d.dz * f + d.dx * s };
}

/** Cantos da área (x e z mínimos e máximos). @param {Quarry} q */
function limites(q) {
  const a = posicao(q, 0);
  const d = DIRECOES[q.dir];
  const s0 = -Math.floor((q.larg - 1) / 2);
  const s1 = s0 + q.larg - 1;
  const xs = [q.x + d.dx - d.dz * s0, q.x + d.dx - d.dz * s1, q.x + d.dx * q.comp - d.dz * s0, q.x + d.dx * q.comp - d.dz * s1];
  const zs = [q.z + d.dz + d.dx * s0, q.z + d.dz + d.dx * s1, q.z + d.dz * q.comp + d.dx * s0, q.z + d.dz * q.comp + d.dx * s1];
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), topo: a.y };
}

// ---------------------------------------------------------------------
// BAÚ
// ---------------------------------------------------------------------

/** Baú, barril ou outro bloco com inventário encostado na Quarry. @param {Quarry} q @returns {Container | undefined} */
function bauDe(q) {
  const dim = world.getDimension(q.dim);
  for (const [dx, dy, dz] of [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
    try {
      const b = dim.getBlock({ x: q.x + dx, y: q.y + dy, z: q.z + dz });
      const c = b?.getComponent("minecraft:inventory")?.container;
      if (c) return c;
    } catch {
      /* fora do mundo ou não carregado */
    }
  }
  return undefined;
}

/** Tira 1 item do tipo do baú. @param {Container} c @param {(id: string) => boolean} aceita @returns {string | undefined} */
function tirarUm(c, aceita) {
  for (let s = 0; s < c.size; s++) {
    const it = c.getItem(s);
    if (!it || !aceita(it.typeId)) continue;
    const id = it.typeId;
    if (id === "minecraft:lava_bucket") c.setItem(s, new ItemStack("minecraft:bucket", 1));
    else if (it.amount > 1) {
      it.amount -= 1;
      c.setItem(s, it);
    } else c.setItem(s, undefined);
    return id;
  }
  return undefined;
}

/** Garante combustível e energia para mais um bloco. Devolve o motivo se faltar. @param {Quarry} q @param {Container} c */
function abastecer(q, c) {
  while (q.tanque < gastoCarvao(q)) {
    const id = tirarUm(c, (t) => t in COMBUSTIVEL);
    if (!id) return "Sem carvão no baú";
    q.tanque += COMBUSTIVEL[id] * BLOCOS_POR_CARVAO;
  }
  while (q.energia < gastoRedstone(q)) {
    const id = tirarUm(c, (t) => t in ENERGIA);
    if (!id) return "Sem redstone no baú (módulos de velocidade)";
    q.energia += ENERGIA[id];
  }
  return "";
}

// ---------------------------------------------------------------------
// CAVAR
// ---------------------------------------------------------------------

/**
 * Trata o próximo bloco da área.
 * @param {Quarry} q @param {Dimension} dim @param {Container} bau
 * @returns {"pulou" | "quebrou" | "espera"}
 */
function proximo(q, dim, bau) {
  const p = posicao(q, q.i);
  let b;
  try {
    b = dim.getBlock(p);
  } catch {
    b = undefined;
  }
  if (!b) {
    q.msg = "Esperando a área carregar (chegue mais perto)";
    return "espera";
  }
  if (b.isAir || PROTEGIDOS.has(b.typeId) || b.getComponent("minecraft:inventory")) {
    q.i++;
    return "pulou";
  }
  if (b.isLiquid) {
    if (!TAMPAR_LIQUIDOS) {
      q.i++;
      return "pulou";
    }
    if (!tirarUm(bau, (t) => t === "minecraft:cobblestone" || t === "minecraft:cobbled_deepslate")) {
      q.msg = "Sem pedregulho no baú para tampar água ou lava";
      return "espera";
    }
    b.setType("minecraft:cobblestone");
    q.i++;
    return "quebrou";
  }
  if (bau.emptySlotsCount < 1) {
    q.msg = "Baú cheio";
    return "espera";
  }
  const falta = abastecer(q, bau);
  if (falta) {
    q.msg = falta;
    return "espera";
  }
  const minerio = MINERIOS.has(b.typeId);
  dim.runCommand(`setblock ${p.x} ${p.y} ${p.z} air destroy`);
  q.tanque -= gastoCarvao(q);
  q.energia -= gastoRedstone(q);
  q.i++;
  q.feitos++;
  q.msg = "";
  if (q.fort && minerio) {
    const k = chaveDe(q);
    const lista = fortunas.get(k) ?? [];
    lista.push({ ...p, t: system.currentTick });
    fortunas.set(k, lista);
  }
  return "quebrou";
}

/** Recolhe os drops da camada atual para o baú. @param {Quarry} q @param {Dimension} dim @param {Container} bau */
function recolher(q, dim, bau) {
  const L = limites(q);
  const y = posicao(q, Math.min(q.i, Math.max(0, total(q) - 1))).y;
  let itens;
  try {
    itens = dim.getEntities({
      type: "minecraft:item",
      location: { x: L.x0 - 1, y: y - 1, z: L.z0 - 1 },
      volume: { x: L.x1 - L.x0 + 3, y: 5, z: L.z1 - L.z0 + 3 },
    });
  } catch {
    return;
  }
  const k = chaveDe(q);
  const pend = fortunas.get(k) ?? [];
  for (const e of itens) {
    const st = e.getComponent("minecraft:item")?.itemStack;
    if (!st) continue;
    // fortuna: 1 chance em 3 de dobrar o drop do minério
    const j = pend.findIndex((f) => Math.abs(e.location.x - f.x - 0.5) < 1.6 && Math.abs(e.location.y - f.y - 0.5) < 1.6 && Math.abs(e.location.z - f.z - 0.5) < 1.6);
    if (j >= 0) {
      pend.splice(j, 1);
      if (Math.random() < 1 / 3) st.amount = Math.min(st.maxAmount, st.amount * 2);
    }
    const sobra = bau.addItem(st);
    try {
      e.remove();
    } catch {
      /* já sumiu */
    }
    if (sobra) {
      dim.spawnItem(sobra, { x: q.x + 0.5, y: q.y + 1.2, z: q.z + 0.5 });
      q.msg = "Baú cheio";
    }
  }
  const agora = system.currentTick;
  fortunas.set(k, pend.filter((f) => agora - f.t < 20));
}

// a cada 2 ticks: cada Quarry ligada cava o que a velocidade dela permite
system.runInterval(() => {
  for (const [k, q] of quarries) {
    if (!q.ligada) continue;
    let dim;
    try {
      dim = world.getDimension(q.dim);
      const eu = dim.getBlock(q);
      if (!eu) continue; // Quarry fora da área carregada
      if (eu.typeId !== BLOCO) {
        apagar(q); // alguém tirou o bloco sem quebrar (explosão, comando)
        continue;
      }
    } catch {
      continue;
    }
    const bau = bauDe(q);
    if (!bau) {
      if (q.msg !== "Coloque um baú encostado na Quarry") {
        q.msg = "Coloque um baú encostado na Quarry";
        sujas.add(k);
      }
      continue;
    }
    recolher(q, dim, bau);

    let credito = Math.min(3, (ritmo.get(k) ?? 0) + velocidade(q) / 10);
    let pulos = 0;
    while (credito >= 1 && pulos < 96) {
      if (q.i >= total(q)) {
        q.ligada = false;
        q.msg = "Terminou ✔";
        dim.playSound("random.levelup", q);
        break;
      }
      const r = proximo(q, dim, bau);
      sujas.add(k);
      if (r === "espera") {
        credito = Math.min(credito, 1);
        break;
      }
      if (r === "pulou") pulos++;
      else credito -= 1;
    }
    ritmo.set(k, credito);
  }
}, 2);

// a cada segundo: salva o progresso e mostra o andamento para quem está perto
system.runInterval(() => {
  for (const k of [...sujas]) {
    const q = quarries.get(k);
    if (q) salvar(q);
    else sujas.delete(k);
  }
  for (const p of world.getAllPlayers()) {
    for (const q of quarries.values()) {
      if (q.dim !== p.dimension.id) continue;
      const dx = p.location.x - q.x - 0.5, dy = p.location.y - q.y, dz = p.location.z - q.z - 0.5;
      if (dx * dx + dy * dy + dz * dz > 64) continue;
      p.onScreenDisplay.setActionBar(`⛏ Quarry: ${resumo(q)}`);
      break;
    }
  }
}, 20);

/** @param {Quarry} q */
function resumo(q) {
  const t = total(q);
  const pct = t ? Math.floor((Math.min(q.i, t) / t) * 100) : 100;
  const camada = Math.min(camadas(q), Math.floor(q.i / porArea(q)) + 1);
  const estado = q.ligada ? (q.msg ? `§e⏸ ${q.msg}` : "§a▶ cavando") : q.msg ? `§7${q.msg}` : "§7desligada";
  return `${estado}§r · ${pct}% · camada ${camada}/${camadas(q)}`;
}

// ---------------------------------------------------------------------
// MOSTRAR A ÁREA (partículas)
// ---------------------------------------------------------------------

/** @param {Quarry} q @param {number} segundos */
function mostrar(q, segundos) {
  mostrando.set(chaveDe(q), system.currentTick + segundos * 20);
}

system.runInterval(() => {
  const agora = system.currentTick;
  for (const [k, ate] of mostrando) {
    const q = quarries.get(k);
    if (!q || agora > ate) {
      mostrando.delete(k);
      continue;
    }
    let dim;
    try {
      dim = world.getDimension(q.dim);
    } catch {
      continue;
    }
    const L = limites(q);
    const x0 = L.x0, x1 = L.x1 + 1, z0 = L.z0, z1 = L.z1 + 1;
    const topo = L.topo + 1.05;
    const fundo = L.topo - camadas(q) + 1.05;
    const ponto = (/** @type {string} */ id, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
      try {
        dim.spawnParticle(id, { x, y, z });
      } catch {
        /* fora da área carregada */
      }
    };
    const verde = "minecraft:villager_happy";
    for (let x = x0; x <= x1; x++) {
      ponto(verde, x, topo, z0);
      ponto(verde, x, topo, z1);
    }
    for (let z = z0; z <= z1; z++) {
      ponto(verde, x0, topo, z);
      ponto(verde, x1, topo, z);
    }
    for (let x = x0; x <= x1; x += 2) {
      ponto(verde, x, fundo, z0);
      ponto(verde, x, fundo, z1);
    }
    for (let z = z0; z <= z1; z += 2) {
      ponto(verde, x0, fundo, z);
      ponto(verde, x1, fundo, z);
    }
    for (let y = fundo; y <= topo; y += 3) for (const [x, z] of [[x0, z0], [x0, z1], [x1, z0], [x1, z1]]) ponto(verde, x, y, z);
    // seta da direção saindo da Quarry
    const d = DIRECOES[q.dir];
    const fogo = "minecraft:basic_flame_particle";
    const cx = q.x + 0.5, cz = q.z + 0.5, cy = q.y + 1.5;
    for (let t = 0; t <= 3; t += 0.5) ponto(fogo, cx + d.dx * t, cy, cz + d.dz * t);
    for (const lado of [-1, 1]) {
      ponto(fogo, cx + d.dx * 2.4 - d.dz * 0.6 * lado, cy, cz + d.dz * 2.4 + d.dx * 0.6 * lado);
      ponto(fogo, cx + d.dx * 1.8 - d.dz * 1.2 * lado, cy, cz + d.dz * 1.8 + d.dx * 1.2 * lado);
    }
  }
}, 10);

// ---------------------------------------------------------------------
// MENU
// ---------------------------------------------------------------------

/** @param {number} n */
const umACada = (n) => (n >= 10 ? String(Math.round(n)) : n.toFixed(1).replace(".", ","));

/** @param {Player} jogador @param {Quarry} q */
async function menu(jogador, q) {
  const v = velocidade(q);
  const d = DIRECOES[q.dir];
  const linhas = [
    `Estado: ${resumo(q)}`,
    ``,
    `§lÁrea:§r ${q.larg} × ${q.comp}, ${camadas(q)} de profundidade, para o ${d.nome}`,
    `§lVelocidade:§r ${v >= 1 ? `${umACada(v)} blocos por segundo` : `1 bloco a cada ${umACada(1 / v)} s`}`,
    `§lGasto:§r 1 carvão a cada ${umACada(BLOCOS_POR_CARVAO / gastoCarvao(q))} blocos` +
      (q.vel ? `, 1 redstone a cada ${umACada(1 / gastoRedstone(q))} blocos` : ""),
    `§lMódulos:§r ⚡${q.vel} 🍃${q.efi} 💎${q.fort}  (${modulos(q)}/${MAX_MODULOS})`,
    `§lBlocos quebrados:§r ${q.feitos}`,
  ];
  if (!bauDe(q)) linhas.push("", "§cColoque um baú encostado na Quarry: o carvão sai dele e os itens vão para ele.");
  const f = new ActionFormData().title("⛏ Quarry").body(linhas.join("\n"));
  /** @type {(() => unknown)[]} */
  const acoes = [];
  if (q.ligada) {
    f.button("⏸ Desligar");
    acoes.push(() => {
      q.ligada = false;
      q.msg = "";
      salvar(q);
    });
  } else {
    f.button(q.i >= total(q) && q.i > 0 ? "✔ Terminou" : q.i > 0 ? "▶ Continuar" : "▶ Ligar");
    acoes.push(() => ligar(jogador, q));
    f.button("📐 Área e direção");
    acoes.push(() => configurar(jogador, q));
  }
  f.button("👁 Mostrar a área (20 s)");
  acoes.push(() => {
    mostrar(q, 20);
    jogador.onScreenDisplay.setActionBar("§aÁrea marcada com faíscas verdes; a seta de fogo mostra a direção.");
  });
  f.button("🧩 Módulos");
  acoes.push(() => menuModulos(jogador, q));
  if (q.i > 0 && !q.ligada) {
    f.button("🔄 Recomeçar do topo");
    acoes.push(() => {
      q.i = 0;
      q.msg = "";
      salvar(q);
      return menu(jogador, q);
    });
  }
  f.button("Fechar");
  const r = await f.show(jogador);
  if (r.canceled || r.selection === undefined || r.selection >= acoes.length) return;
  await acoes[r.selection]();
}

/** Antes de ligar pela primeira vez, mostra a área e pede confirmação. @param {Player} jogador @param {Quarry} q */
async function ligar(jogador, q) {
  if (q.i >= total(q)) {
    jogador.onScreenDisplay.setActionBar("§eEsta área já foi cavada. Use “Recomeçar do topo” ou mude a área.");
    return;
  }
  if (q.i === 0) {
    mostrar(q, 20);
    const r = await new MessageFormData()
      .title("⛏ Ligar a Quarry?")
      .body(
        `Ela vai cavar ${q.larg} × ${q.comp} blocos, ${camadas(q)} camadas para baixo, para o ${DIRECOES[q.dir].nome}.\n\n` +
          "A área está marcada com faíscas verdes e a seta de fogo mostra a direção. Baús, fornalhas e bedrock não são quebrados.",
      )
      .button1("▶ Começar")
      .button2("Voltar")
      .show(jogador);
    if (r.canceled || r.selection !== 0) return menu(jogador, q);
  }
  q.ligada = true;
  q.msg = "";
  salvar(q);
  world.getDimension(q.dim).playSound("random.click", q);
}

/** @param {Player} jogador @param {Quarry} q */
async function configurar(jogador, q) {
  const r = await new ModalFormData()
    .title("📐 Área e direção")
    .slider("Largura", 1, AREA_MAX, { defaultValue: q.larg })
    .slider("Comprimento (para a frente)", 1, AREA_MAX, { defaultValue: q.comp })
    .slider("Profundidade", 1, PROFUNDIDADE_MAX, { defaultValue: q.prof })
    .dropdown("Direção (a área começa do lado da Quarry)", DIRECOES.map((d) => d.nome), { defaultValueIndex: q.dir })
    .submitButton("Salvar e mostrar")
    .show(jogador);
  if (r.canceled || !r.formValues) return menu(jogador, q);
  const [larg, comp, prof, dir] = r.formValues.map(Number);
  const mudou = larg !== q.larg || comp !== q.comp || prof !== q.prof || dir !== q.dir;
  q.larg = Math.max(1, Math.min(AREA_MAX, larg));
  q.comp = Math.max(1, Math.min(AREA_MAX, comp));
  q.prof = Math.max(1, Math.min(PROFUNDIDADE_MAX, prof));
  q.dir = ((dir % 4) + 4) % 4;
  if (mudou) {
    q.i = 0; // a área mudou: começa de novo do topo
    q.msg = "";
  }
  salvar(q);
  mostrar(q, 20);
  jogador.onScreenDisplay.setActionBar("§aÁrea marcada com faíscas verdes; a seta de fogo mostra a direção.");
}

const NOMES_MOD = /** @type {Record<string, string>} */ ({
  [MOD_VEL]: "⚡ Velocidade",
  [MOD_EFI]: "🍃 Eficiência",
  [MOD_FORT]: "💎 Fortuna",
});

/** @param {Player} jogador @param {Quarry} q */
async function menuModulos(jogador, q) {
  const f = new ActionFormData()
    .title("🧩 Módulos")
    .body(
      [
        `Instalados: ${modulos(q)} de ${MAX_MODULOS}. Para instalar, segure o módulo e clique na Quarry.`,
        "",
        "§l⚡ Velocidade:§r +1 bloco a cada " + umACada(SEGUNDOS_POR_BLOCO) + " s; +50% de carvão e gasta redstone.",
        "§l🍃 Eficiência:§r −25% de carvão; 10% mais lenta.",
        "§l💎 Fortuna (só 1):§r minérios dobram 1 vez em 3; dobra o carvão.",
      ].join("\n"),
    );
  /** @type {string[]} */
  const tirar = [];
  for (const [id, n] of [[MOD_VEL, q.vel], [MOD_EFI, q.efi], [MOD_FORT, q.fort]]) {
    if (!n) continue;
    f.button(`Tirar 1 ${NOMES_MOD[id]} (${n})`);
    tirar.push(String(id));
  }
  f.button("Voltar");
  const r = await f.show(jogador);
  if (r.canceled || r.selection === undefined) return;
  if (r.selection >= tirar.length) return menu(jogador, q);
  const id = tirar[r.selection];
  if (id === MOD_VEL) q.vel--;
  else if (id === MOD_EFI) q.efi--;
  else q.fort--;
  salvar(q);
  const sobra = jogador.getComponent("minecraft:inventory")?.container?.addItem(new ItemStack(id, 1));
  if (sobra) jogador.dimension.spawnItem(sobra, jogador.location);
  return menuModulos(jogador, q);
}

/** @param {Player} jogador @param {Quarry} q @param {string} id */
function instalar(jogador, q, id) {
  if (modulos(q) >= MAX_MODULOS) {
    jogador.onScreenDisplay.setActionBar(`§cA Quarry já tem ${MAX_MODULOS} módulos.`);
    return;
  }
  if (id === MOD_FORT && q.fort >= 1) {
    jogador.onScreenDisplay.setActionBar("§cSó cabe 1 módulo de fortuna.");
    return;
  }
  const inv = jogador.getComponent("minecraft:inventory")?.container;
  const it = inv?.getItem(jogador.selectedSlotIndex);
  if (!inv || !it || it.typeId !== id) return;
  if (it.amount > 1) {
    it.amount -= 1;
    inv.setItem(jogador.selectedSlotIndex, it);
  } else inv.setItem(jogador.selectedSlotIndex, undefined);
  if (id === MOD_VEL) q.vel++;
  else if (id === MOD_EFI) q.efi++;
  else q.fort++;
  salvar(q);
  jogador.dimension.playSound("random.anvil_use", q, { volume: 0.5 });
  jogador.onScreenDisplay.setActionBar(`§aInstalado: ${NOMES_MOD[id]} (${modulos(q)}/${MAX_MODULOS})`);
}

// ---------------------------------------------------------------------
// EVENTOS
// ---------------------------------------------------------------------

// o estado salvo só pode ser lido depois que o mundo carrega (e, se o script recarregar com /reload, já carregou)
world.afterEvents.worldLoad.subscribe(carregar);
system.run(() => {
  if (!quarries.size) carregar();
});

world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  if (ev.block.typeId !== BLOCO || ev.player.isSneaking) return;
  ev.cancel = true;
  if (!ev.isFirstEvent) return;
  const jogador = ev.player;
  const dim = ev.block.dimension;
  const b = { x: ev.block.x, y: ev.block.y, z: ev.block.z };
  const item = ev.itemStack?.typeId ?? "";
  system.run(() => {
    const q = quarries.get(chave(dim.id, b)) ?? nova(dim, b, direcaoDoOlhar(jogador));
    if (item in NOMES_MOD) instalar(jogador, q, item);
    else menu(jogador, q);
  });
});

world.afterEvents.playerPlaceBlock.subscribe((ev) => {
  if (ev.block.typeId !== BLOCO) return;
  const q = nova(ev.dimension, ev.block.location, direcaoDoOlhar(ev.player));
  mostrar(q, 10);
  ev.player.onScreenDisplay.setActionBar("§aQuarry colocada! Encoste um baú nela e clique para configurar.");
});

// quebrar a Quarry devolve os módulos
world.afterEvents.playerBreakBlock.subscribe((ev) => {
  if (ev.brokenBlockPermutation.type.id !== BLOCO) return;
  const q = quarries.get(chave(ev.dimension.id, ev.block.location));
  if (!q) return;
  const onde = { x: q.x + 0.5, y: q.y + 0.5, z: q.z + 0.5 };
  for (const [id, n] of [[MOD_VEL, q.vel], [MOD_EFI, q.efi], [MOD_FORT, q.fort]]) {
    if (n) ev.dimension.spawnItem(new ItemStack(String(id), Number(n)), onde);
  }
  apagar(q);
});
