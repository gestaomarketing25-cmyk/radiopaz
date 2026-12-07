let pipelinePromise;

async function transcriber() {
  const { pipeline, env } = await import('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js');
  env.allowLocalModels = false;
  env.backends.onnx.wasm.numThreads = 1;
  return pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny', { quantized: true });
}

self.onmessage = async ({ data }) => {
  try {
    pipelinePromise ||= transcriber().catch((error) => { pipelinePromise = null; throw error; });
    const infer = await pipelinePromise;
    self.postMessage({ status: 'Transcrevendo o áudio…' });
    const result = await infer(data, { language: 'portuguese', task: 'transcribe', chunk_length_s: 25, stride_length_s: 4 });
    self.postMessage({ text: result.text?.trim() || '' });
  } catch {
    self.postMessage({ error: 'Não foi possível carregar ou executar a transcrição neste navegador.' });
  }
};
