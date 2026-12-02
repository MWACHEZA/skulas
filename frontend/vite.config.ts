import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import legacy from '@vitejs/plugin-legacy';

export default defineConfig({
  plugins: [
    react(),
    legacy({
      targets: ['defaults', 'not IE 11'],
    }),
  ],
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('react-router-dom') || id.includes('react-dom') || id.includes('/react/')) {
            return 'react-vendor';
          }
          if (id.includes('recharts')) return 'charts-vendor';
          if (id.includes('jspdf')) return 'pdf-vendor';
          if (id.includes('exceljs')) return 'excel-vendor';
          if (id.includes('docx') || id.includes('jszip') || id.includes('file-saver')) {
            return 'docx-vendor';
          }
          if (id.includes('html5-qrcode') || id.includes('react-webcam')) {
            return 'qr-vendor';
          }
          return undefined;
        },
      },
    },
  },
});



