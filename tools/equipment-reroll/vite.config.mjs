import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [{ name:'key-calculator-template', transformIndexHtml: { order:'pre', handler(html, context) {
    if (!context.filename.replaceAll('\\','/').endsWith('/keys/index.html')) return html
    return fs.readFileSync(new URL('./index.html',import.meta.url),'utf8')
      .replace('<html lang="zh-CN">','<html lang="zh-CN" data-calculator="keys">')
      .replace('src="./src/desktop.js"','src="../src/desktop.js"')
  } } },vue()],
  base: './',
  cacheDir: process.env.NIKKE_VITE_CACHE ? `${process.env.NIKKE_VITE_CACHE}/equipment-reroll` : '../../../codex temp/nikke-desktop/vite-equipment-reroll',
  build: {
    target: 'esnext',
    rolldownOptions: { input: { keys:fileURLToPath(new URL('./keys/index.html',import.meta.url)), calculator:fileURLToPath(new URL('./index.html',import.meta.url)), simulator:fileURLToPath(new URL('./simulator/index.html',import.meta.url)) } },
    outDir: fileURLToPath(new URL('../../public/tools/equipment-reroll', import.meta.url)),
    emptyOutDir: true,
  },
})
