import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'farming-village',
    compatibilityDate: '2026-12-22',
    compatibilityFlags: ['nodejs_compat'],
    domains: ['farmingvillage.trovinger.us'],
  },
});
