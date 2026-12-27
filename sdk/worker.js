import './buffer.js'
import { PrimusZKTLS } from '@primuslabs/zktls-js-sdk'
import { check } from './validate.js'

// Intentionally no init, signing, app credentials, proof requests or network calls.
self.onmessage = async ({ data }) => {
  const sdk = new PrimusZKTLS()
  const result = await check(data.raw, data.expected, (a) => sdk.verifyAttestation(a))
  self.postMessage(result)
}
