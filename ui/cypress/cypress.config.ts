import { defineConfig } from 'cypress';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { addCucumberPreprocessorPlugin } from '@badeball/cypress-cucumber-preprocessor';
import { default as createBundler } from '@bahmutov/cypress-esbuild-preprocessor';

//@ts-expect-error module does not have typings
import { createEsbuildPlugin } from '@badeball/cypress-cucumber-preprocessor/esbuild';

// https://github.com/badeball/cypress-cucumber-preprocessor/blob/master/examples/esbuild-ts/cypress.config.ts
const setupNodeEvents = async (
  on: Cypress.PluginEvents,
  config: Cypress.PluginConfigOptions,
): Promise<Cypress.PluginConfigOptions> => {
  const cucumberConfig = JSON.parse(
    fs.readFileSync(
      path.join(
        config.projectRoot,
        'cypress/.cypress-cucumber-preprocessorrc.json',
      ),
      'utf-8',
    ),
  );
  // The preprocessor reads its settings from `expose` on Cypress >= 15.17.
  config.expose = {
    ...config.expose,
    ...cucumberConfig,
    tags: 'not @skip',
  };
  await addCucumberPreprocessorPlugin(on, config);
  on(
    'file:preprocessor',
    createBundler({
      plugins: [createEsbuildPlugin(config)],
    }),
  );
  // Stabilize WebGL in headless / GPU-less environments for Cesium.
  // Chrome 121+ blocks SwiftShader-WebGL by default; --enable-unsafe-swiftshader re-enables it.
  // --use-angle=swiftshader-webgl replaces the deprecated --use-gl=swiftshader.
  on('before:browser:launch', (browser, launchOptions) => {
    if (browser.family === 'chromium') {
      launchOptions.args.push('--use-angle=swiftshader-webgl');
      launchOptions.args.push('--enable-unsafe-swiftshader');
      launchOptions.args.push('--disable-gpu');
      launchOptions.args.push('--disable-dev-shm-usage');
      launchOptions.args.push('--ignore-gpu-blocklist');
      launchOptions.args.push('--enable-webgl');
      launchOptions.args.push('--disable-gpu-sandbox');
    }

    return launchOptions;
  });

  return config;
};

export default defineConfig({
  projectId: '8rsv1p',
  viewportWidth: 1920,
  viewportHeight: 1280,
  modifyObstructiveCode: false,
  e2e: {
    setupNodeEvents,
    baseUrl: 'http://localhost:8000',
    watchForFileChanges: true,
    includeShadowDom: true,
    specPattern: 'cypress/e2e/**/*.feature',
    screenshotsFolder: 'cypress/screenshots',
    videosFolder: 'cypress/videos',
    downloadsFolder: 'cypress/downloads',
    fixturesFolder: 'cypress/fixtures',
    supportFolder: 'cypress/support',
    excludeSpecPattern: ['**/cesium/**'],
  },
  reporter: 'junit',
  reporterOptions: {
    mochaFile: 'cypress/results/assets-test-output-[hash].xml',
    toConsole: true,
    attachments: true,
  },
  video: false,
});
