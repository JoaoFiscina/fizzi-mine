/// <reference types="vitest" />
import { defineConfig } from 'vite';

export default defineConfig({
  // caminhos relativos: funciona tanto em localhost quanto em https://<usuario>.github.io/fizzi-mine/
  base: './',
  server: { open: true },
  // só nos testes: os pacotes do jogo não têm código para carregar (ver tests/stubs/minecraft.ts)
  test: {
    alias: {
      '@minecraft/server-ui': new URL('./tests/stubs/minecraft.ts', import.meta.url).pathname,
      '@minecraft/server': new URL('./tests/stubs/minecraft.ts', import.meta.url).pathname,
    },
  },
});
