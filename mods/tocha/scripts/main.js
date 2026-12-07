// Fizzi Tocha — tocha que ilumina uma área bem maior que a comum (Bedrock, só API estável; funciona no Realm).
//
// A luz do Minecraft vai só até o nível 15, então a tocha não fica "mais forte": ela espalha luzes invisíveis (o bloco
// de luz do próprio jogo) em volta, numa grade, e assim segura os monstros numa área muito maior. As luzes só vão onde
// tem ar e somem junto quando a tocha é quebrada. Dá para construir por cima delas normalmente.

import { world, system, BlockPermutation } from "@minecraft/server";

// ---------------------------------------------------------------------
// CONFIGURAÇÃO (o site troca estes valores)
// ---------------------------------------------------------------------

/** Até onde (em blocos) a tocha segura os monstros. Uma tocha comum: uns 13. */
const ALCANCE = 50;

const TOCHA = "fizzi:tocha";
const LISTA = "fizzi:tochas";
/** Distância entre as luzes invisíveis (cada uma segura uns 13 blocos em volta). */
const ESPACO = 12;
/** Quanto a luz pode subir ou descer para achar ar (morro, caverna). */
const BUSCA_Y = [0, 1, -1, 2, -2, 3, -3, 4, -4];

/**
 * @typedef {{ x: number, y: number, z: number }} V3
 * @typedef {{ dim: string, x: number, y: number, z: number, luzes: V3[] }} Tocha
 */

/** Pontos da grade (em volta da tocha) onde vai uma luz. */
const GRADE = (() => {
  /** @type {{ dx: number, dz: number }[]} */
  const pts = [];
  const max = Math.max(0, ALCANCE - ESPACO);
  for (let dx = -max; dx <= max; dx += ESPACO)
    for (let dz = -max; dz <= max; dz += ESPACO) {
      if (dx === 0 && dz === 0) continue; // a própria tocha já ilumina o meio
      if (dx * dx + dz * dz <= max * max + 1) pts.push({ dx, dz });
    }
  return pts;
})();

/**
 * Bloco de luz invisível nível 15 (nome novo do jogo, com o antigo de reserva). Só é buscado na hora de usar: na API
 * 2.0 o jogo não deixa buscar blocos enquanto o script ainda está carregando (o script inteiro parava).
 * @type {import("@minecraft/server").BlockPermutation | undefined}
 */
let luz;
function LUZ() {
  if (luz) return luz;
  try {
    luz = BlockPermutation.resolve("minecraft:light_block_15");
  } catch {
    luz = BlockPermutation.resolve("minecraft:light_block", { block_light_level: 15 });
  }
  return luz;
}
const ehLuz = (/** @type {string} */ id) => id.startsWith("minecraft:light_block");

// ---------------------------------------------------------------------
// ESTADO (guardado no mundo)
// ---------------------------------------------------------------------

/** @type {Map<string, Tocha>} */
const tochas = new Map();
const chave = (/** @type {string} */ dim, /** @type {V3} */ b) => `fizzi:tc_${dim}_${b.x}_${b.y}_${b.z}`;

function carregar() {
  try {
    const s = world.getDynamicProperty(LISTA);
    const lista = typeof s === "string" ? /** @type {string[]} */ (JSON.parse(s)) : [];
    for (const k of lista) {
      const v = world.getDynamicProperty(k);
      if (typeof v === "string") tochas.set(k, JSON.parse(v));
    }
  } catch {
    /* mundo novo */
  }
}
const salvarLista = () => world.setDynamicProperty(LISTA, JSON.stringify([...tochas.keys()]));
const salvar = (/** @type {Tocha} */ t) => world.setDynamicProperty(chave(t.dim, t), JSON.stringify(t));

// ---------------------------------------------------------------------
// LUZES
// ---------------------------------------------------------------------

/** Coloca as luzes que faltam em volta da tocha. @param {Tocha} t */
function acender(t) {
  const dim = world.getDimension(t.dim);
  /** @type {V3[]} */
  const luzes = [];
  for (const { dx, dz } of GRADE) {
    const x = t.x + dx, z = t.z + dz;
    // a luz desse ponto ainda está lá?
    const antiga = t.luzes.find((l) => l.x === x && l.z === z);
    if (antiga) {
      try {
        const b = dim.getBlock(antiga);
        if (!b || ehLuz(b.typeId)) {
          luzes.push(antiga); // está lá (ou o chunk não está carregado: mantém)
          continue;
        }
      } catch {
        luzes.push(antiga);
        continue;
      }
    }
    for (const sy of BUSCA_Y) {
      const p = { x, y: t.y + sy, z };
      try {
        const b = dim.getBlock(p);
        if (!b) break; // fora da área carregada: tenta depois
        if (ehLuz(b.typeId)) break; // já tem luz de outra tocha aqui
        if (!b.isAir) continue;
        b.setPermutation(LUZ());
        luzes.push(p);
        break;
      } catch {
        break;
      }
    }
  }
  t.luzes = luzes;
  salvar(t);
}

/** Tira as luzes da tocha e acende de novo as tochas vizinhas (podiam usar a mesma luz). @param {Tocha} t */
function apagar(t) {
  const dim = world.getDimension(t.dim);
  for (const l of t.luzes) {
    try {
      const b = dim.getBlock(l);
      if (b && ehLuz(b.typeId)) b.setType("minecraft:air");
    } catch {
      /* fora da área carregada */
    }
  }
  const k = chave(t.dim, t);
  tochas.delete(k);
  world.setDynamicProperty(k, undefined);
  salvarLista();
  const perto = 2 * ALCANCE;
  for (const o of tochas.values())
    if (o.dim === t.dim && Math.abs(o.x - t.x) <= perto && Math.abs(o.z - t.z) <= perto) acender(o);
}

// ---------------------------------------------------------------------
// EVENTOS
// ---------------------------------------------------------------------

world.afterEvents.worldLoad.subscribe(carregar);
system.run(() => {
  if (!tochas.size) carregar();
});

/** Tocha nova no mundo: guarda e acende as luzes em volta. @param {import("@minecraft/server").Block} bloco */
function nova(bloco) {
  const b = bloco.location;
  const k = chave(bloco.dimension.id, b);
  /** @type {Tocha} */
  const t = tochas.get(k) ?? { dim: bloco.dimension.id, x: b.x, y: b.y, z: b.z, luzes: [] };
  tochas.set(k, t);
  salvarLista();
  acender(t);
  // avisa quem está perto (para dar para conferir que acendeu)
  for (const p of bloco.dimension.getPlayers({ location: { x: b.x + 0.5, y: b.y, z: b.z + 0.5 }, maxDistance: 8 }))
    p.onScreenDisplay.setActionBar(`§eTocha Fizzi acesa: ${t.luzes.length} luzes invisíveis, até ${ALCANCE} blocos em volta.`);
}

/** @param {import("@minecraft/server").Dimension} dim @param {V3} b */
function quebrou(dim, b) {
  const t = tochas.get(chave(dim.id, b));
  if (t) apagar(t);
}

// o componente do próprio bloco avisa quando ele é colocado (de qualquer jeito: mão, item, comando) e quebrado
system.beforeEvents.startup.subscribe((ev) => {
  ev.blockComponentRegistry.registerCustomComponent("fizzi:tocha_luz", {
    onPlace: (e) => system.run(() => nova(e.block)),
    onPlayerBreak: (e) => quebrou(e.dimension, e.block.location),
  });
});

// reserva: o evento do jogador colocando o bloco
world.afterEvents.playerPlaceBlock.subscribe((ev) => {
  if (ev.block.typeId === TOCHA && !tochas.has(chave(ev.dimension.id, ev.block.location))) nova(ev.block);
});

world.afterEvents.playerBreakBlock.subscribe((ev) => {
  if (ev.brokenBlockPermutation.type.id === TOCHA) quebrou(ev.dimension, ev.block.location);
});

// a cada 3 s: tocha que sumiu sem ser quebrada (explosão, bloco de apoio quebrado) apaga as luzes; luz que sumiu
// (alguém construiu em cima e depois tirou) volta
let vez = 0;
system.runInterval(() => {
  const lista = [...tochas.values()];
  if (!lista.length) return;
  // poucas por vez, para não pesar com muitas tochas no mundo
  for (let i = 0; i < Math.min(8, lista.length); i++) {
    const t = lista[vez++ % lista.length];
    let b;
    try {
      b = world.getDimension(t.dim).getBlock(t);
    } catch {
      continue;
    }
    if (!b) continue; // longe de todo mundo
    if (b.typeId !== TOCHA) apagar(t);
    else acender(t);
  }
}, 60);
