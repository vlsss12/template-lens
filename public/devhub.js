// Public Dev Hub identifier supplied by the project owner after the web-editor test.
// It is a reference, not a cryptographic binding or evidence of an attestation.
export const releaseTemplate = Object.freeze({
  id: '00f96562-e936-461e-9c2f-443bd35e4941',
  name: 'Template Lens Release Manifest',
  url: 'https://template-lens.vercel.app/manifest.json',
  method: 'GET',
  paths: Object.freeze(['$.product', '$.version', '$.format', '$.mode', '$.author']),
  status: 'owner-reported-editor-test-success',
  testDate: '2026-12-27',
})
