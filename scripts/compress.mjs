import { readdir, readFile, writeFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { gzipSync, brotliCompressSync, gunzipSync, brotliDecompressSync, constants } from 'node:zlib'
let original=0, gzip=0, brotli=0
// The Worker explicitly uses forVisionTasks(..., true) and the module loader.
// Keep source assets intact; omit only known unused copies from the build output.
for (const relative of ['mediapipe/wasm/vision_wasm_internal.js', 'mediapipe/wasm/vision_wasm_internal.wasm', 'favicon.svg', 'icons.svg']) {
  for (const suffix of ['', '.gz', '.br']) {
    await unlink(join('dist',relative+suffix)).catch(error => { if(error.code!=='ENOENT')throw error })
  }
}
async function compress(directory) {
  for(const entry of await readdir(directory,{withFileTypes:true})) {
    const path=join(directory,entry.name)
    if(entry.isDirectory()) {await compress(path);continue}
    if(!/\.(html|css|js|svg|wasm|task|tflite)$/.test(entry.name)) continue
    const data=await readFile(path)
    const gz=gzipSync(data,{level:9})
    // Spend extra compression time at build time, never in the browser.
    const br=brotliCompressSync(data,{params:{[constants.BROTLI_PARAM_QUALITY]:11}})
    if(!gunzipSync(gz).equals(data)||!brotliDecompressSync(br).equals(data)) throw new Error(`Compression mismatch: ${path}`)
    if(gz.length<data.length)await writeFile(`${path}.gz`,gz)
    if(br.length<data.length)await writeFile(`${path}.br`,br)
    original+=data.length;gzip+=Math.min(data.length,gz.length);brotli+=Math.min(data.length,br.length)
  }
}
await compress('dist')
console.log(`Verified lossless compression: original ${(original/1048576).toFixed(2)} MiB; gzip ${(gzip/1048576).toFixed(2)} MiB; Brotli ${(brotli/1048576).toFixed(2)} MiB.`)
console.log('Configure hosting Content-Encoding negotiation to serve .br/.gz; originals remain available.')
