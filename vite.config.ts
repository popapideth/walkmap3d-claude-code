import { defineConfig } from 'vite';
import { editorPlugin } from './tools/editor-server.ts';

export default defineConfig({
  plugins: [editorPlugin()],
  server: {
    // The dev server is visible on the Wi-Fi: never serve the real data or secrets.
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/private/**', '*.xlsx'] },
  },
});
