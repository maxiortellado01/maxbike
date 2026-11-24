import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.pedalsur.odometro',
  appName: 'MaxBike',
  webDir: 'dist',
  android: {
    useLegacyBridge: true,
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
