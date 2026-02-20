/**
 * lamejs ESM shim
 *
 * The lamejs npm package is a CommonJS/IIFE bundle that breaks when processed
 * by modern bundlers like Vite/esbuild. The lame.all.js file defines a
 * `function lamejs()` that self-executes and attaches Mp3Encoder to itself.
 *
 * This shim loads the bundled script dynamically and captures the result.
 */

interface Mp3EncoderInterface {
  encodeBuffer(samples: Int16Array): Int8Array;
  flush(): Int8Array;
}

interface WavHeaderInterface {
  readHeader(dataView: DataView): {
    dataOffset: number;
    dataLen: number;
    channels: number;
    sampleRate: number;
  } | undefined;
}

interface LamejsModule {
  Mp3Encoder: new (channels: number, sampleRate: number, kbps: number) => Mp3EncoderInterface;
  WavHeader: WavHeaderInterface;
}

// Cache the initialized module
let lamejsModule: LamejsModule | null = null;
let initPromise: Promise<LamejsModule> | null = null;

/**
 * Get the lamejs script content
 * Tries multiple approaches to handle different bundler/runtime contexts
 */
async function fetchLamejsScript(): Promise<string> {
  // Try fetching from node_modules via Vite's fs access
  const possiblePaths = [
    // Vite dev server: /@fs/ prefix for absolute paths
    '/@fs/' + new URL('../../../../node_modules/lamejs/lame.all.js', import.meta.url).pathname,
    // Relative path from this module
    new URL('../../../../node_modules/lamejs/lame.all.js', import.meta.url).href,
    // Direct node_modules path (for production or different setups)
    '/node_modules/lamejs/lame.all.js'
  ];

  for (const scriptUrl of possiblePaths) {
    try {
      const response = await fetch(scriptUrl);
      if (response.ok) {
        return await response.text();
      }
    } catch {
      // Try next path
    }
  }

  throw new Error('Failed to load lamejs from any known path');
}

/**
 * Initialize lamejs by loading and executing the bundle
 */
async function initLamejs(): Promise<LamejsModule> {
  if (lamejsModule) {
    return lamejsModule;
  }

  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    // Check if lamejs was already loaded globally (e.g., via script tag)
    const global = globalThis as unknown as { lamejs?: LamejsModule };
    if (global.lamejs?.Mp3Encoder) {
      lamejsModule = global.lamejs;
      return lamejsModule;
    }

    const scriptContent = await fetchLamejsScript();

    // The lamejs bundle structure:
    // function lamejs() { /* all code */ lamejs.Mp3Encoder = Mp3Encoder; }
    // lamejs();
    //
    // We wrap it to capture the lamejs function after execution
    const wrappedScript = `
      ${scriptContent}
      return lamejs;
    `;

    // Execute and capture the result using Function constructor
    // eslint-disable-next-line no-new-func
    const lamejs = new Function(wrappedScript)() as LamejsModule;

    if (!lamejs?.Mp3Encoder) {
      throw new Error('lamejs failed to initialize - Mp3Encoder not found');
    }

    lamejsModule = lamejs;
    return lamejsModule;
  })();

  return initPromise;
}

// Default export returns the module (for compatibility with existing code)
// The hook uses: const module = await import('lamejs'); lamejsModule = module.default || module;
const shimModule = {
  // Getter that ensures initialization
  get Mp3Encoder() {
    if (!lamejsModule) {
      throw new Error('lamejs not initialized - use init() first or await the module');
    }
    return lamejsModule.Mp3Encoder;
  },
  get WavHeader() {
    if (!lamejsModule) {
      throw new Error('lamejs not initialized - use init() first or await the module');
    }
    return lamejsModule.WavHeader;
  },
  // Async init function
  init: initLamejs
};

export default shimModule;

// Named exports for direct async usage
export { initLamejs };
export type { LamejsModule, Mp3EncoderInterface, WavHeaderInterface };
