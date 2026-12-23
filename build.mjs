import { build } from 'esbuild';

const phaserGlobalShimPlugin = {
  name: 'phaser-global-shim',
  setup(b) {
    b.onResolve({ filter: /^phaser$/ }, () => ({
      path: 'phaser',
      namespace: 'phaser-global',
    }));
    b.onLoad({ filter: /.*/, namespace: 'phaser-global' }, () => ({
      contents: 'module.exports = globalThis.Phaser;',
      loader: 'js',
    }));
  },
};

await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'iife',
  minify: true,
  target: ['es2020'],
  outfile: 'dist/bundle.js',
  plugins: [phaserGlobalShimPlugin],
  logLevel: 'info',
});
