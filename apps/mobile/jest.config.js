/** @type {import('jest').Config} */
module.exports = {
  preset: '@react-native/jest-preset',
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],
  testMatch: ['**/__tests__/**/*.test.ts', '**/__tests__/**/*.test.tsx'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@react-native-async-storage/async-storage$': '<rootDir>/__mocks__/async-storage.js',
    '^expo-image-picker$': '<rootDir>/__mocks__/expo-image-picker.js',
    '^expo-image-manipulator$': '<rootDir>/__mocks__/expo-image-manipulator.js',
    '^expo-file-system$': '<rootDir>/__mocks__/expo-file-system.js',
    '^expo-crypto$': '<rootDir>/__mocks__/expo-crypto.js',
    '^expo-haptics$': '<rootDir>/__mocks__/expo-haptics.js',
    '^expo-auth-session$': '<rootDir>/__mocks__/expo-auth-session.js',
    '^expo-auth-session/providers/google$': '<rootDir>/__mocks__/expo-auth-session.js',
    '^expo-web-browser$': '<rootDir>/__mocks__/expo-web-browser.js',
    '^expo-localization$': '<rootDir>/__mocks__/expo-localization.js',
    '^react-native-safe-area-context$': '<rootDir>/__mocks__/react-native-safe-area-context.js',
    '\\.(ttf|otf|png|jpg|jpeg|gif|webp|svg|mp3|mp4)$': '<rootDir>/__mocks__/assetMock.js',
  },
  transform: {
    '^.+\\.(js|jsx|tsx)$': [
      'babel-jest',
      {
        presets: ['babel-preset-expo'],
      },
    ],
    '^.+\\.ts$': [
      'ts-jest',
      {
        tsconfig: {
          jsx: 'react-jsx',
          types: ['jest', 'node'],
        },
      },
    ],
    // @firebase/util requiere su postinstall.mjs desde index.esm.js: sin esta
    // entrada el .mjs llega como CommonJS y revienta igual que el ESM original.
    '^.+\\.mjs$': [
      'babel-jest',
      {
        presets: ['babel-preset-expo'],
      },
    ],
  },
  transformIgnorePatterns: [
    // firebase/@firebase y @react-navigation publican ESM en `main`. Sin
    // transformarlos, la suite revienta con "Unexpected token 'export'" en
    // cuanto un import real los carga, aunque el test mockee otra cosa.
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo|@expo|firebase|@firebase|@react-navigation)/)',
  ],
};
