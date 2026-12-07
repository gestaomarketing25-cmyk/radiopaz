import { cp, mkdir, rm } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await mkdir('dist/assets/pdf', { recursive: true });
await Promise.all([
  cp('index.html', 'dist/index.html'),
  cp('admin.html', 'dist/admin.html'),
  cp('robots.txt', 'dist/robots.txt'),
  cp('assets', 'dist/assets', { recursive: true }),
  ...['pdf.min.mjs', 'pdf.worker.min.mjs'].map((name) =>
    cp('node_modules/pdfjs-dist/legacy/build/' + name, 'dist/assets/pdf/' + name)),
  ...['standard_fonts', 'cmaps', 'wasm'].map((name) =>
    cp('node_modules/pdfjs-dist/' + name, 'dist/assets/pdf/' + name, { recursive: true })),
  cp('node_modules/pdfjs-dist/LICENSE', 'dist/assets/pdf/LICENSE')
]);
