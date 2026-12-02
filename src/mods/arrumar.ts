// Mod "Fizzi Arrumar": agachado + graveto num baú junta as pilhas e ordena; no ar, arruma o seu inventário.
// O código do jogo fica em mods/arrumar/scripts/main.js.

import mainJs from '../../mods/arrumar/scripts/main.js?raw';
import { VERSOES, scriptPack, type ModDef, type ModValues } from './packs';

export const arrumar: ModDef = {
  id: 'arrumar',
  icon: '📦',
  name: 'Fizzi Arrumar',
  description: 'Arruma baús e o seu inventário com um graveto.',
  features: [
    'Agachado, clique com um graveto num baú, barril ou shulker: junta as pilhas e ordena por tipo.',
    'Só arruma o baú: não mexe no seu inventário. (Opcional no site: guardar no baú o que ele já tem.)',
    'Agachado, use o graveto no ar: arruma o seu inventário (a barra de atalho fica como está).',
  ],
  ready: true,
  options: [
    { key: 'DEPOSITAR_IGUAIS', label: 'Guardar no baú os itens que ele já tem', type: 'boolean', default: false, help: 'Desligado = só arruma o baú, sem mexer no seu inventário.' },
    { key: 'ARRUMAR_MEU_INVENTARIO', label: 'Graveto no ar arruma o meu inventário', type: 'boolean', default: true },
  ],
  build: (values: ModValues) =>
    scriptPack({
      versao: VERSOES.arrumar,
      file: 'FizziArrumar',
      name: 'Fizzi Arrumar',
      description: 'Agachado + graveto: arruma baús e o seu inventário.',
      headerUuid: 'bee6aee4-3b1d-4d0a-b3b7-8d63ea7d5dc6',
      scriptUuid: 'fd684bc0-5316-432a-b1c8-88eef6d9f19e',
      script: mainJs,
      consts: ['DEPOSITAR_IGUAIS', 'ARRUMAR_MEU_INVENTARIO'],
      values,
    }),
};
