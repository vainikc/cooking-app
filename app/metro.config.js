// Lets the app import code and data from ../shared (Recipe schema types,
// library recipes, diagram renderer), which both the app and server use.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
config.watchFolders = [path.resolve(__dirname, '../shared')];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];

// Web preview only: the browser has no file system, so expo-file-system is
// swapped for a small localStorage stand-in (lib/web/fileSystemShim.ts).
const webShims = {
  'expo-file-system': path.resolve(__dirname, 'lib/web/fileSystemShim.ts'),
};
const defaultResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && webShims[moduleName]) {
    return { type: 'sourceFile', filePath: webShims[moduleName] };
  }
  return defaultResolve
    ? defaultResolve(context, moduleName, platform)
    : context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
