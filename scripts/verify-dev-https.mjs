import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { X509Certificate } from 'node:crypto'
import { createSecureContext } from 'node:tls'
import { loadConfigFromFile } from 'vite'

// Load configuration and validate TLS entirely offline; never create/listen on a server.
const loaded=await loadConfigFromFile({command:'serve',mode:'development',isPreview:false})
const server=loaded.config.server
assert.equal(server.host,'0.0.0.0')
assert.equal(server.port,5173)
assert.equal(server.strictPort,true)
assert.equal(server.open,false)
createSecureContext(server.https)
const cert=new X509Certificate(server.https.cert)
const ca=new X509Certificate(readFileSync(new URL('../.certs/rootCA.pem',import.meta.url)))
assert.ok(cert.checkHost('localhost'))
assert.ok(cert.checkIP('127.0.0.1'))
assert.ok(cert.checkIP('::1'))
assert.ok(cert.verify(ca.publicKey))
assert.ok(Date.parse(cert.validTo)>Date.now())
assert.ok(server.fs.deny.includes('**/.certs/**'))
assert.ok(server.fs.deny.includes('**/.tools/**'))
const build=await loadConfigFromFile({command:'build',mode:'production'})
const preview=await loadConfigFromFile({command:'serve',mode:'production',isPreview:true})
assert.equal(build.config.server,undefined)
assert.equal(preview.config.server,undefined)
console.log(`HTTPS configuration and matching key verified without starting a server. SAN: ${cert.subjectAltName}`)
