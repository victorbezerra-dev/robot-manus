/// <reference types="vitest" />
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function eegBridge(): Plugin {
  return {
    name: 'eeg-bridge',
    apply: 'serve',
    configureServer(server) {
      if (process.env.VITEST) return;
      const bridge = spawn('python', ['-m', 'eeg', '--app'], {
        cwd: fileURLToPath(new URL('..', import.meta.url)),
        stdio: ['ignore', 'inherit', 'inherit'],
        env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' },
      });
      bridge.on('error', (err) => server.config.logger.warn(`Ponte do EEG não iniciou: ${err.message}`));
      const stop = () => bridge.kill();
      server.httpServer?.once('close', stop);
      process.once('exit', stop);
    },
  };
}

export default defineConfig({
  plugins: [react(), eegBridge()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
