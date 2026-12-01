/**
 * Lets Node import the extension's own TypeScript from lib/ (Node strips the
 * types itself). The extension imports its modules without an extension
 * ("./model"), which only a bundler resolves; this adds ".ts" to such paths.
 */
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (/^\.{1,2}\//.test(specifier) && !/\.[cm]?[jt]sx?$/.test(specifier)) return next(`${specifier}.ts`, context);
      throw error;
    }
  },
});
