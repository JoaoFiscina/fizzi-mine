// Lista de mods do FIZZI MINE (pacotes de comportamento para o Bedrock, funcionam no Realm).

import { lenhador } from './lenhador';
import { holograma } from './holograma';
import { replantio } from './replantio';
import { arrumar } from './arrumar';
import { mochila } from './mochila';
import { quarry } from './quarry';
import { chunkloader } from './chunkloader';
import { carregador } from './carregador';
import { carrinho } from './carrinho';
import { tocha } from './tocha';
import { teleportador } from './teleportador';
import { anjo } from './anjo';
import { fornalha } from './fornalha';
import { industrial } from './industrial';
import { elevador } from './elevador';
import { criarGuia } from './guia';
import type { ModDef } from './packs';

export const MODS: ModDef[] = [];
const guia = criarGuia(() => MODS);
MODS.push(guia, lenhador, replantio, arrumar, mochila, quarry, chunkloader, carregador, carrinho, tocha, teleportador, anjo, fornalha, industrial, elevador, holograma);
