import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'node:path'

export default defineConfig({
  plugins: [vue()],
  build: {
    outDir: resolve(__dirname, '../assets/prompt-studio'),
    emptyOutDir: true,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/index-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('highlight.js') || id.includes('markdown-it') || id.includes('dompurify')) {
              return 'vendor-markdown'
            }
            if (id.includes('jszip') || id.includes('idb')) {
              return 'vendor-storage'
            }
            if (id.includes('/vue') || id.includes('@vue/') || id.includes('@iconify')) {
              return 'vendor-vue'
            }
          }
          return undefined
        },
      },
    },
  },
})
