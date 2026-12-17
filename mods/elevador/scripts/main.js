// Fizzi Elevador — bloco que leva você de um andar a outro (Bedrock, só API estável; funciona no Realm).
//
// Fique em cima de um elevador: PULE para subir até o próximo elevador acima, AGACHE para descer até o de baixo.
// Empilhe quantos quiser na mesma coluna, com a distância que quiser entre eles. Não gasta nada; o equilíbrio é o craft.
//
// Por baixo, só escuta o botão de pular/agachar (world.afterEvents.playerButtonInput): sem laço rodando o tempo todo.
// Não guarda estado nenhum: o destino é achado olhando a coluna na hora, então quebrar um elevador não deixa nada para limpar.

import { world, system, InputButton, ButtonState } from "@minecraft/server";

// ---------------------------------------------------------------------
// CONFIGURAÇÃO (o site troca estes valores)
// ---------------------------------------------------------------------

/** Até quantos blocos para cima ou para baixo procurar o próximo elevador. */
const ALCANCE = 64;

/** Espera entre duas viagens do mesmo jogador, em ticks (20 = 1 segundo). */
const COOLDOWN = 10;

const BLOCO = "fizzi:elevador";

/** Quanto o jogador já subiu quando o aperto do pulo chega ao script (um pulo comum sobe 0,42 no primeiro tick). */
const ALTURA_PULO = 0.6;

/** Além do ar, o que não atrapalha quem chega (o jogador atravessa ou fica por cima). */
const PASSAVEIS = new Set([
  "minecraft:torch",
  "minecraft:soul_torch",
  "minecraft:redstone_torch",
  "minecraft:short_grass",
  "minecraft:tall_grass",
  "minecraft:fern",
  "minecraft:large_fern",
  "minecraft:vine",
  "minecraft:redstone_wire",
  "minecraft:light_block",
]);

/** Última viagem de cada jogador (tick). @type {Map<string, number>} */
const ultimaViagem = new Map();

// ---------------------------------------------------------------------
// ACHAR O DESTINO
// ---------------------------------------------------------------------

/** Um bloco por onde o jogador cabe: ar ou algo da lista de passáveis. Bloco não carregado (undefined) conta como ocupado. */
export function livre(/** @type {import("@minecraft/server").Block | undefined} */ b) {
  return !!b && (b.isAir || PASSAVEIS.has(b.typeId));
}

/**
 * Procura, na mesma coluna, o próximo elevador com 2 blocos livres em cima.
 * Se o de cima/de baixo estiver tampado, tenta o seguinte. Devolve o y do bloco do elevador, ou undefined.
 * @param {import("@minecraft/server").Dimension} dim
 * @param {{ x: number, y: number, z: number }} pos bloco do elevador onde o jogador está
 * @param {boolean} sobe
 * @param {number} [alcance]
 */
export function acharDestino(dim, pos, sobe, alcance = ALCANCE) {
  const { min, max } = dim.heightRange;
  const passo = sobe ? 1 : -1;
  for (let i = 1; i <= alcance; i++) {
    const y = pos.y + passo * i;
    if (y < min || y >= max) return undefined;
    const b = dim.getBlock({ x: pos.x, y, z: pos.z });
    if (!b) return undefined; // fora da área carregada
    if (b.typeId !== BLOCO) continue;
    if (livre(dim.getBlock({ x: pos.x, y: y + 1, z: pos.z })) && livre(dim.getBlock({ x: pos.x, y: y + 2, z: pos.z }))) return y;
  }
  return undefined;
}

// ---------------------------------------------------------------------
// VIAGEM
// ---------------------------------------------------------------------

/** @param {import("@minecraft/server").PlayerButtonInputAfterEvent} ev */
export function aoApertar(ev) {
  const p = ev.player;
  const sobe = ev.button === InputButton.Jump;
  // Ao agachar o jogador ainda está no chão. Ao pular, quando o evento chega ele já saiu do chão (isOnGround falso)
  // e subiu um pouco: aceita até 0,6 bloco acima da face do elevador. Só não vale voando (criativo).
  if (sobe ? p.isFlying : !p.isOnGround) return;

  const agora = system.currentTick;
  const antes = ultimaViagem.get(p.id);
  if (antes !== undefined && agora - antes < COOLDOWN) return;

  const l = p.location;
  const pos = { x: Math.floor(l.x), y: Math.floor(l.y - (sobe ? ALTURA_PULO : 0.01)), z: Math.floor(l.z) };
  const dim = p.dimension;
  if (dim.getBlock(pos)?.typeId !== BLOCO) return;

  const alvo = acharDestino(dim, pos, sobe);
  if (alvo === undefined) return;

  ultimaViagem.set(p.id, agora);
  const destino = { x: l.x, y: alvo + 1, z: l.z };
  p.teleport(destino, { keepVelocity: false });
  // som seco: um estalo curto (mais agudo ao subir, mais grave ao descer) e um toque abafado de lã
  dim.playSound("random.click", destino, { volume: 0.8, pitch: sobe ? 1.4 : 0.9 });
  dim.playSound("dig.cloth", destino, { volume: 0.4, pitch: sobe ? 1.1 : 0.9 });
}

world.afterEvents.playerButtonInput.subscribe(aoApertar, { buttons: [InputButton.Jump, InputButton.Sneak], state: ButtonState.Pressed });

world.afterEvents.playerLeave.subscribe((ev) => {
  ultimaViagem.delete(ev.playerId);
});
