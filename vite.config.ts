import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  resolve: {
    dedupe: ['pixi.js'],
  },
  build: {
    target: 'es2020',
  },
});
