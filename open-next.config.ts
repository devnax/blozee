import { defineCloudflareConfig } from '@opennextjs/cloudflare';

export default {
  ...defineCloudflareConfig({}),
  buildCommand: 'NODE_ENV=production npx next build',
};
