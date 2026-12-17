// Fizzi Quarry — bloco que cava uma área sozinho, camada por camada, e guarda tudo num baú (Bedrock, só API estável;
// funciona no Realm).
//
// Coloque a Quarry e um baú (ou barril) encostado nela. Clique na Quarry para abrir o menu: cavar para baixo (área de
// até 32×32, até 150 de fundo) ou para a frente (túnel de até 32×32, até 150 para a frente), direção, ver a área antes
// de ligar, ligar e desligar.
//
// Gasto justo:
// - só carvão (no baú) é combustível: 1 carvão rende BLOCOS_POR_CARVAO blocos (bloco de carvão, balde de lava e vara de
//   blaze valem o mesmo que na fornalha). Os módulos não pedem nenhum outro material;
// - ⚡ velocidade acelera e gasta um pouco mais de carvão por bloco; 🍃 eficiência economiza carvão e deixa um pouco
//   mais lenta; 💎 fortuna dobra minérios às vezes e gasta mais carvão.
// - Segure o módulo e clique na Quarry para instalar (até MAX_MODULOS). Os módulos são feitos com a carcaça de módulo
//   (1 netherite rende 4 carcaças).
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
const BLOCOS_POR_CARVAO = 32;
/** Quantos módulos cabem numa Quarry. */
const MAX_MODULOS = 16;
/** Tamanho da área quando a Quarry é colocada. */
const AREA_PADRAO = 16;
/** Profundidade quando a Quarry é colocada. */
const PROFUNDIDADE_PADRAO = 64;
/** Água e lava viram pedregulho (tirado do baú). */
const TAMPAR_LIQUIDOS = true;

const AREA_MAX = 32;
const PROFUNDIDADE_MAX = 150;

const BLOCO = "fizzi:quarry";
const MOD_VEL = "fizzi:modulo_velocidade";
const MOD_EFI = "fizzi:modulo_eficiencia";
const MOD_FORT = "fizzi:modulo_fortuna";
const LISTA = "fizzi:quarries";
const ULTIMA = "fizzi:quarry_ultima";

/** Combustível: quantos carvões vale cada item (como na fornalha). */
const COMBUSTIVEL = /** @type {Record<string, number>} */ ({
  "minecraft:coal": 1,
  "minecraft:charcoal": 1,
  "minecraft:coal_block": 10,
  "minecraft:lava_bucket": 12.5,
  "minecraft:blaze_rod": 1.5,
});
/** Blocos que caem (areia, cascalho...): se caírem dentro do que já foi cavado, a Quarry passa de novo. */
const CAEM = new Set(["minecraft:sand", "minecraft:red_sand", "minecraft:gravel", "minecraft:suspicious_sand", "minecraft:suspicious_gravel"]);
const caiu = (/** @type {string} */ id) => CAEM.has(id) || id.endsWith("concrete_powder");

/** Nunca quebra estes (nem nada que tenha inventário, como baús e fornalhas). */
const PROTEGIDOS = new Set([
  BLOCO,
  "minecraft:bedrock",
  "fizzi:teleportador",
  "fizzi:altar_anjo",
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
  "fizzi:chunk_loader",
  "fizzi:elevador",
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
 *   modo?: number, alt?: number, repasses?: number,
 *   i: number, feitos: number, ligada: boolean, msg: string,
 *   vel: number, efi: number, fort: number,
 *   tanque: number,
 * }} Quarry
 * modo 0 = para baixo (largura × comprimento, prof camadas); modo 1 = para a frente (largura × altura, prof fatias).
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
    modo: 0, alt: 3, repasses: 0,
    i: 0, feitos: 0, ligada: false, msg: "",
    vel: 0, efi: 0, fort: 0, tanque: 0,
  };
  quarries.set(chaveDe(q), q);
  salvar(q);
  salvarLista();
  return q;
}

/**
 * Última configuração de mineração (modo, área, profundidade, direção) da Quarry que saiu do mundo: a próxima Quarry
 * colocada já nasce com ela, para mudar a Quarry de lugar sem configurar tudo de novo. Não leva módulos nem progresso.
 */
function guardarUltima(/** @type {Quarry} */ q) {
  world.setDynamicProperty(ULTIMA, JSON.stringify({ modo: q.modo ?? 0, larg: q.larg, comp: q.comp, alt: q.alt ?? 3, prof: q.prof, dir: q.dir }));
}

/** Aplica a última configuração guardada (se houver) a uma Quarry nova. Devolve se aplicou. @param {Quarry} q */
function aplicarUltima(q) {
  const s = world.getDynamicProperty(ULTIMA);
  if (typeof s !== "string") return false;
  try {
    const c = JSON.parse(s);
    const lim = (/** @type {unknown} */ v, /** @type {number} */ max, /** @type {number} */ padrao) => {
      const n = Math.round(Number(v));
      return Number.isFinite(n) ? Math.max(1, Math.min(max, n)) : padrao;
    };
    q.modo = c.modo === 1 ? 1 : 0;
    q.larg = lim(c.larg, AREA_MAX, q.larg);
    q.comp = lim(c.comp, AREA_MAX, q.comp);
    q.alt = lim(c.alt, AREA_MAX, 3);
    q.prof = lim(c.prof, PROFUNDIDADE_MAX, q.prof);
    q.dir = ((Math.round(Number(c.dir)) || 0) % 4 + 4) % 4;
    salvar(q);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------
// CONTAS (velocidade e gasto)
// ---------------------------------------------------------------------

const modulos = (/** @type {Quarry} */ q) => q.vel + q.efi + q.fort;
/** Blocos por segundo: cada ⚡ soma 1 bloco a cada SEGUNDOS_POR_BLOCO; cada 🍃 tira 5%. */
const velocidade = (/** @type {Quarry} */ q) => ((1 + q.vel) / Math.max(0.05, SEGUNDOS_POR_BLOCO)) * Math.pow(0.95, q.efi);
/**
 * Carvão gasto por bloco, em "blocos de carvão" (1 = um bloco quebrado sem módulos).
 * Cada ⚡ soma só 10% por bloco (ela fica bem mais rápida sem ficar cara); cada 🍃 tira 20% (até 1/5); 💎 soma 50%.
 */
const gastoCarvao = (/** @type {Quarry} */ q) => (1 + 0.1 * q.vel) * Math.max(0.2, Math.pow(0.8, q.efi)) * (q.fort ? 1.5 : 1);

const frente = (/** @type {Quarry} */ q) => q.modo === 1;
const altura = (/** @type {Quarry} */ q) => Math.max(1, Math.min(AREA_MAX, q.alt ?? 3));
/** Blocos de cada camada (para baixo) ou fatia (para a frente). */
const porArea = (/** @type {Quarry} */ q) => q.larg * (frente(q) ? altura(q) : q.comp);

/** Quantas camadas (ou fatias) ela vai cavar: para baixo, para no fundo do mundo. @param {Quarry} q */
function camadas(q) {
  if (frente(q)) return Math.max(1, Math.min(PROFUNDIDADE_MAX, q.prof));
  let min = -64;
  try {
    min = world.getDimension(q.dim).heightRange.min;
  } catch {
    /* padrão */
  }
  return Math.max(0, Math.min(q.prof, q.y - min));
}
const total = (/** @type {Quarry} */ q) => porArea(q) * camadas(q);

/**
 * Posição do bloco número i. Para baixo: camada por camada, em zigue-zague. Para a frente: fatia por fatia, de cima para
 * baixo (o chão do túnel fica na altura da Quarry).
 * @param {Quarry} q @param {number} i @returns {V3}
 */
function posicao(q, i) {
  const n = porArea(q);
  const camada = Math.floor(i / n);
  const r = i % n;
  const linha = Math.floor(r / q.larg);
  let col = r % q.larg;
  if (linha % 2) col = q.larg - 1 - col;
  const d = DIRECOES[q.dir];
  const s = col - Math.floor((q.larg - 1) / 2);
  const f = frente(q) ? camada + 1 : linha + 1;
  const y = frente(q) ? q.y + altura(q) - 1 - linha : q.y - camada;
  return { x: q.x + d.dx * f - d.dz * s, y, z: q.z + d.dz * f + d.dx * s };
}

/** Caixa (mínimos e máximos) das camadas k0 até k1. @param {Quarry} q @param {number} k0 @param {number} k1 */
function caixa(q, k0, k1) {
  const n = porArea(q);
  const ult = Math.max(0, camadas(q) - 1);
  const ps = [];
  for (const k of [Math.max(0, Math.min(ult, k0)), Math.max(0, Math.min(ult, k1))]) {
    for (const r of [0, q.larg - 1, n - q.larg, n - 1]) ps.push(posicao(q, k * n + r));
  }
  return {
    x0: Math.min(...ps.map((p) => p.x)), x1: Math.max(...ps.map((p) => p.x)),
    y0: Math.min(...ps.map((p) => p.y)), y1: Math.max(...ps.map((p) => p.y)),
    z0: Math.min(...ps.map((p) => p.z)), z1: Math.max(...ps.map((p) => p.z)),
  };
}

/** No fim de cada camada: se areia ou cascalho caiu no que já foi cavado, volta e passa de novo (até 3 vezes). @param {Quarry} q @param {Dimension} dim */
function repassar(q, dim) {
  const n = porArea(q);
  if (q.i === 0 || q.i % n !== 0) return false;
  const ini = q.i - n;
  if ((q.repasses ?? 0) >= 3) {
    q.repasses = 0;
    return false;
  }
  for (let j = ini; j < q.i; j++) {
    try {
      const b = dim.getBlock(posicao(q, j));
      if (b && caiu(b.typeId)) {
        q.repasses = (q.repasses ?? 0) + 1;
        q.i = ini;
        return true;
      }
    } catch {
      /* não carregado */
    }
  }
  q.repasses = 0;
  return false;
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

/** Garante combustível para mais um bloco. Devolve o motivo se faltar. @param {Quarry} q @param {Container} c */
function abastecer(q, c) {
  while (q.tanque < gastoCarvao(q)) {
    const id = tirarUm(c, (t) => t in COMBUSTIVEL);
    if (!id) return "Sem carvão no baú";
    q.tanque += COMBUSTIVEL[id] * BLOCOS_POR_CARVAO;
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
  const atual = Math.floor(q.i / porArea(q));
  const L = caixa(q, atual - 1, atual + 1);
  let itens;
  try {
    itens = dim.getEntities({
      type: "minecraft:item",
      location: { x: L.x0 - 1, y: L.y0 - 1, z: L.z0 - 1 },
      volume: { x: L.x1 - L.x0 + 3, y: L.y1 - L.y0 + 4, z: L.z1 - L.z0 + 3 },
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
      repassar(q, dim); // fim da camada: se caiu areia ou cascalho, passa de novo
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
  const onde = frente(q) ? `${camada}/${camadas(q)} blocos para a frente` : `camada ${camada}/${camadas(q)}`;
  return `${estado}§r · ${pct}% · ${onde}`;
}

/** Descrição da área. @param {Quarry} q */
function descricao(q) {
  const d = DIRECOES[q.dir].nome;
  if (frente(q)) return `túnel ${q.larg} de largura × ${altura(q)} de altura, ${camadas(q)} blocos para a frente, para o ${d}`;
  return `${q.larg} × ${q.comp}, ${camadas(q)} de profundidade, para o ${d}`;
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
    const L = caixa(q, 0, camadas(q) - 1);
    const x0 = L.x0, x1 = L.x1 + 1, z0 = L.z0, z1 = L.z1 + 1;
    const y0 = L.y0 + 0.05, y1 = L.y1 + 1.05;
    const ponto = (/** @type {string} */ id, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
      try {
        dim.spawnParticle(id, { x, y, z });
      } catch {
        /* fora da área carregada */
      }
    };
    const verde = "minecraft:villager_happy";
    const passo = (/** @type {number} */ n) => (n > 64 ? 3 : n > 24 ? 2 : 1);
    // as 12 arestas da caixa
    for (const y of [y0, y1]) for (const z of [z0, z1]) for (let x = x0; x <= x1; x += passo(x1 - x0)) ponto(verde, x, y, z);
    for (const y of [y0, y1]) for (const x of [x0, x1]) for (let z = z0; z <= z1; z += passo(z1 - z0)) ponto(verde, x, y, z);
    for (const x of [x0, x1]) for (const z of [z0, z1]) for (let y = y0; y <= y1; y += passo(y1 - y0)) ponto(verde, x, y, z);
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
  const linhas = [
    `Estado: ${resumo(q)}`,
    ``,
    `§lCavando ${frente(q) ? "para a frente" : "para baixo"}:§r ${descricao(q)}`,
    `§lVelocidade:§r ${v >= 1 ? `${umACada(v)} blocos por segundo` : `1 bloco a cada ${umACada(1 / v)} s`}`,
    `§lGasto:§r 1 carvão a cada ${umACada(BLOCOS_POR_CARVAO / gastoCarvao(q))} blocos`,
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
        `Ela vai cavar ${frente(q) ? "para a frente" : "para baixo"}: ${descricao(q)}.\n\n` +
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
  // primeiro: para baixo ou para a frente
  const m = await new ActionFormData()
    .title("📐 Como cavar?")
    .body("Para baixo: abre um buraco quadrado, camada por camada.\nPara a frente: abre um túnel, com o chão na altura da Quarry.")
    .button(`⬇ Para baixo${frente(q) ? "" : " (atual)"}`)
    .button(`➡ Para a frente${frente(q) ? " (atual)" : ""}`)
    .button("Voltar")
    .show(jogador);
  if (m.canceled || m.selection === undefined || m.selection === 2) return menu(jogador, q);
  const modo = m.selection;
  const f = new ModalFormData()
    .title(modo === 1 ? "➡ Túnel para a frente" : "⬇ Buraco para baixo")
    .slider("Largura", 1, AREA_MAX, { defaultValue: q.larg });
  if (modo === 1) {
    f.slider("Altura", 1, AREA_MAX, { defaultValue: altura(q) });
    f.slider("Distância para a frente", 1, PROFUNDIDADE_MAX, { defaultValue: q.prof });
  } else {
    f.slider("Comprimento", 1, AREA_MAX, { defaultValue: q.comp });
    f.slider("Profundidade", 1, PROFUNDIDADE_MAX, { defaultValue: q.prof });
  }
  f.dropdown("Direção (começa do lado da Quarry)", DIRECOES.map((d) => d.nome), { defaultValueIndex: q.dir });
  f.submitButton("Salvar e mostrar");
  const r = await f.show(jogador);
  if (r.canceled || !r.formValues) return menu(jogador, q);
  const [larg, segundo, prof, dir] = r.formValues.map(Number);
  const antes = JSON.stringify([q.modo ?? 0, q.larg, q.comp, altura(q), q.prof, q.dir]);
  q.modo = modo;
  q.larg = Math.max(1, Math.min(AREA_MAX, larg));
  if (modo === 1) q.alt = Math.max(1, Math.min(AREA_MAX, segundo));
  else q.comp = Math.max(1, Math.min(AREA_MAX, segundo));
  q.prof = Math.max(1, Math.min(PROFUNDIDADE_MAX, prof));
  q.dir = ((dir % 4) + 4) % 4;
  const mudou = antes !== JSON.stringify([q.modo, q.larg, q.comp, altura(q), q.prof, q.dir]);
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
        "Os módulos só gastam carvão; nenhum pede outro material.",
        "",
        "§l⚡ Velocidade:§r +1 bloco a cada " + umACada(SEGUNDOS_POR_BLOCO) + " s; +10% de carvão por bloco.",
        "§l🍃 Eficiência:§r −20% de carvão por bloco; 5% mais lenta.",
        "§l💎 Fortuna (só 1):§r minérios dobram 1 vez em 3; +50% de carvão.",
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
  const reaproveitou = aplicarUltima(q);
  mostrar(q, 10);
  ev.player.onScreenDisplay.setActionBar(
    reaproveitou
      ? "§aQuarry colocada com a última configuração (a área está marcada). Encoste um baú nela e ligue; clique para mudar."
      : "§aQuarry colocada! Encoste um baú nela e clique para configurar.",
  );
});

/**
 * A Quarry saiu do mundo (quebrada pelo jogador ou por explosão): guarda a configuração para a próxima Quarry colocada
 * e solta os módulos instalados como itens.
 * @param {Dimension} dim @param {V3} pos
 */
function aoQuebrar(dim, pos) {
  const q = quarries.get(chave(dim.id, pos));
  if (!q) return;
  guardarUltima(q);
  const onde = { x: q.x + 0.5, y: q.y + 0.5, z: q.z + 0.5 };
  for (const [id, n] of [[MOD_VEL, q.vel], [MOD_EFI, q.efi], [MOD_FORT, q.fort]]) {
    const total = Number(n) || 0;
    // um item de módulo empilha até 16: solta em pilhas inteiras, para nunca passar do limite da pilha
    for (let resto = total; resto > 0; resto -= 16) dim.spawnItem(new ItemStack(String(id), Math.min(16, resto)), onde);
  }
  apagar(q);
}

// quebrar a Quarry devolve os módulos e guarda a configuração
world.afterEvents.playerBreakBlock.subscribe((ev) => {
  if (ev.brokenBlockPermutation.type.id !== BLOCO) return;
  aoQuebrar(ev.dimension, ev.block.location);
});

world.afterEvents.blockExplode.subscribe((ev) => {
  if (ev.explodedBlockPermutation.type.id !== BLOCO) return;
  aoQuebrar(ev.dimension, ev.block.location);
});
