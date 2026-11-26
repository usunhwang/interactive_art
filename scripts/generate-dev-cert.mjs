import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, copyFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../',import.meta.url))
const bundled = join(root,'.tools',process.platform==='win32'?'mkcert.exe':'mkcert')
const mkcert = existsSync(bundled) ? bundled : 'mkcert'
const ips = [...new Set(Object.entries(networkInterfaces()).flatMap(([name,addresses]) =>
  /vmware|virtual|vethernet|docker|loopback/i.test(name) ? [] :
  (addresses??[]).filter(a=>a.family==='IPv4'&&!a.internal&&!a.address.startsWith('169.254.')).map(a=>a.address)))]
const directory = join(root,'.certs')
mkdirSync(directory,{recursive:true})
try {
  execFileSync(mkcert,['-cert-file',join(directory,'dev-cert.pem'),'-key-file',join(directory,'dev-key.pem'),'localhost','127.0.0.1','::1',...ips],{stdio:'inherit'})
  const caRoot=execFileSync(mkcert,['-CAROOT'],{encoding:'utf8'}).trim()
  // Only the public CA certificate may be copied to other testing devices.
  copyFileSync(join(caRoot,'rootCA.pem'),join(directory,'rootCA.pem'))
  copyFileSync(join(caRoot,'rootCA.pem'),join(directory,'rootCA.cer'))
  console.log(`Share after npm run dev: ${ips.map(ip=>`https://${ip}:5173`).join(', ') || 'https://localhost:5173'}`)
} catch(error) {
  console.error('Certificate generation failed. Install mkcert or restore .tools/mkcert.exe, then retry.')
  process.exitCode=1
}
