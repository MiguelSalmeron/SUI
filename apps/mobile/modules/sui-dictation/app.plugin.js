const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const permission = 'android.permission.RECORD_AUDIO';

module.exports = (config) =>
  withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    manifest['uses-permission'] = (manifest['uses-permission'] ?? []).filter(
      (entry) => entry.$['android:name'] !== permission || entry.$['tools:node'] !== 'remove',
    );
    AndroidConfig.Permissions.ensurePermissions(config.modResults, [permission]);
    return config;
  });
