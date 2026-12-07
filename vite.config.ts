/// <reference types="vitest" />
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const stub = (nome: string) => fileURLToPath(new URL(`./tests/stubs/${nome}.ts`, import.meta.url));

export default defineConfig({
  // caminhos relativos: funciona tanto em localhost quanto em https://<usuario>.github.io/fizzi-mine/
  base: './',
  server: { open: true },
  // só nos testes: os pacotes do jogo não têm código para carregar (ver tests/stubs); um arquivo para cada pacote,
  // senão os dois viram o mesmo módulo e um vi.mock apaga o outro
  test: {
    alias: {
      '@minecraft/server-ui': stub('server-ui'),
      '@minecraft/server': stub('server'),
    },
  },
});
