declare module '@huggingface/transformers' {
  export const env: {
    allowLocalModels: boolean;
    useBrowserCache: boolean;
  };

  export function AutoModel(...args: any[]): any;
  export function AutoProcessor(...args: any[]): any;
  export function read_audio(url: string, sampleRate: number): Promise<Float32Array>;
  export function pipeline(task: string, model?: string, options?: any): Promise<any>;

  // Re-export common types
  export namespace AutoModel {
    function from_pretrained(repo: string, options?: any): Promise<any>;
  }
  export namespace AutoProcessor {
    function from_pretrained(repo: string, options?: any): Promise<any>;
  }
}
