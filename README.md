# Template Lens

**Inspect Primus template mappings and check existing attestation signatures locally.**

[Open the inspector](https://template-lens.vercel.app/) · [How it was built](https://template-lens.vercel.app/#build-record) · [View on mobile](docs/mobile.png) · [Primus Developer Hub](https://dev.primuslabs.xyz/)

A template expects a value at a particular JSON path. An API update can move that value or change its type while returning HTTP 200. Template Lens checks those assumptions, highlights the relevant response line and exports a report that a teammate can review.

![Simulated schema drift on a saved Traceglass response, showing a possible move, a type change and a missing field](docs/inspector.png)

## Try it in one minute

1. The **Public Release Manifest** card reads this site’s current JSON and checks its five required string fields, showing the observed values and read time. It is a real structural check, not a proof. No wallet or login is required; use the public template reference or download the mapping.
2. Select **Simulate drift**. The inspector changes a saved sample in memory. Select the purple row to see a possible replacement path.
3. Select **Live** to inspect the current public response for one of the four mappings below. A failed read offers a dated sample instead of inferring a result.
4. Choose **My template** to compare two objects locally. Try changing a numeric value from `42` to `"42"`. The path stays the same and the status becomes **Changed**.
5. **Export report** includes paths, expected and observed types, possible moves, mode and timestamps. Values are omitted. Review field names before sharing. The separate **Copy** control copies the displayed JSON including values.

## A Primus workflow in one browser tab

**Bring a mapping.** In **My template → Primus mapping**, open [the sample mapping](public/release-mapping.json) and [its matching response](public/manifest.json). Only resolver paths and expected types are read from the mapping. The browser never runs imported requests. The parser supports a single endpoint, structured or serialized `dataSourceTemplate`, fixed revealed `JSON_PATH` fields, and the SDK ecosystem’s `feilds` spelling.

**Preview a fix.** Choose **Review fixes** on a changed response. Try a suggested path or enter a replacement. The preview recomputes the match count and rejects missing paths, type conflicts and collisions. Download a change plan for review. No edit is sent to Dev Hub. **Team report** exports Markdown for a technical handoff. It labels simulated and saved inputs.

**Check a proof.** Open **Check proof** with an existing public Primus attestation. Template Lens calls [PrimusZKTLS.verifyAttestation](https://docs.primuslabs.xyz/enterprise/zk-tls-sdk/test/) from the [official JavaScript SDK](https://github.com/primus-labs/zktls-js-sdk) v0.3.16 in a temporary browser worker. No SDK initialization, signature request, wallet or application secret is needed for this check.

| Result | What was checked |
| --- | --- |
| Structure | Exact path and scalar type in the supplied response |
| Signature | The official SDK’s production signer check for one original signature |
| Public mapping | Exact GET URL and resolver path set after a signature match |
| My template | Resolver path set only. Imported request URLs are ignored |

An application must still check recipient, timestamp, values, conditions, source intent and replay policy. A matching path set does not bind a template ID or establish the meaning of the data. Unsupported envelopes are rejected. The checker does not issue attestations or perform on-chain verification.

## Public mappings

| Community project | Source | Paths |
| --- | --- | ---: |
| Traceglass | [Arbitrum verifier code check](https://traceglass-one.vercel.app/api/data) | 6 |
| Primus Sentinel | [Primus SDK versions](https://primus-sentinel.vercel.app/api/status) | 5 |
| Primus Developer Console | [Base attestor selection sample](https://primus-developer-console.vercel.app/api/network?key=6000) | 5 |
| ProofRoute | [APLD reference quote](https://proofroute-mu.vercel.app/api/apld-reference) | 8 |

The [catalog](public/catalog.json) records paths, expected types and dated public excerpts. The API preserves array positions and only returns selected fields. For example, the first two Sentinel entries are intentionally blank in the projection. The inspector does not read a visitor's Dev Hub account.

## How we built it with Primus

We compared the 24 paths displayed in the four Dev Hub definitions with the resolver paths produced by the [Primus Web Template Capture Skill](https://github.com/primus-labs/skills/tree/a954af9b7975f85cf420c627202b07cd533029ca/web-template-capture). All 24 matched.

[The reproduction script](scripts/provenance.mjs) supplies saved public excerpts in the Skill's session format. It uses field names and known sample values to rank candidates, selects the expected path and checks the emitted resolver. This is a reproducibility check with known answers. The script also builds a five-field mapping for the [deployed release manifest](https://template-lens.vercel.app/manifest.json).

- [Resolver paths](public/paths.json) and [release mapping](public/release-mapping.json) contain public configuration.
- The [Dev Hub MCP server](https://github.com/primus-labs/mcps) connected and advertised three tools. The original private draft request returned a URI error, and no successful MCP readback was confirmed. The web editor displayed all five fields from the deployed manifest.
- On 27 Dec 2026, the project owner reported a successful manual Dev Hub editor test and supplied the **Template Lens Release Manifest** identifier `00f96562-e936-461e-9c2f-443bd35e4941`. This public reference is collected in [devhub.js](public/devhub.js). The original five-field manifest and mapping are unchanged. The proof checker can select the release source, but it does not bind the ID cryptographically.
- No signed proof request or marketplace submission is claimed. Editor test success alone does not establish a valid attestation. If adding live proof generation later, use the official [Primus SDK production guide](https://docs.primuslabs.xyz/enterprise/zk-tls-sdk/production/), register the project in Dev Hub, and keep the App Secret solely in an authenticated backend. No App Secret or wallet key belongs in public client code.

## Interpretation and limits

A match means the selected path exists and the JSON type agrees. A null where a scalar was expected is a type change. A possible move requires a unique missing origin and a single unclaimed field with the same final key and type. Review record identity and meaning before changing a resolver. A live projection can hide new keys. Use a sanitized full response in **My template** to investigate them.

The checker supports simple property names and fixed array indexes. Custom samples accept up to 65,000 characters each, 16 levels and 3,000 nodes. A baseline can contain 1–100 non-null scalar fields. Structural checks cannot establish ownership, data accuracy, current attestor availability or proof validity.

## Architecture and privacy

- [Browser](public/app.js) runs the [comparison engine](public/engine.js) locally. Custom input stays in the tab. Use sanitized examples and keep credentials out of the editor.
- [Read-only API](api/sample.js) accepts one of four source identifiers. It rejects redirects, enforces an eight-second timeout and caps upstream bodies at 2 MB. Vercel may cache successful responses for 30 seconds.
- The public app uses no wallet, account secret, remote MCP URL or database. The [verification worker](sdk/worker.js) returns a status and aggregate checks. The proof is cleared on close. The local reproduction step also works without Dev Hub credentials.

## Development

Use Node.js 22 or later. The build bundles the pinned SDK from npm into a same-origin worker. Vercel rebuilds it from the lockfile. The generated bundle is excluded from Git.

```sh
npm ci
npm test
npm run build
npm run dev
```

Open [the local inspector](http://127.0.0.1:4173/). In a second terminal, run the browser checks or read the public endpoints.

```sh
npx playwright install chromium
npm run test:ui
node scripts/smoke.mjs https://template-lens.vercel.app
```

The UI tests intercept requests with fixtures on localhost at 320, 390, 920 and 1440 pixels. The smoke check compares deployed assets with the checkout and reads all four public projections. It exits nonzero on schema drift or a failed read.

For optional reproduction, install the pinned Skill above under `$CODEX_HOME/skills/web-template-capture` (default `~/.codex/skills/web-template-capture`) with its dependencies. Run `npm run provenance` to compare generated paths and the manifest mapping with the checked-in files. It creates temporary local files and makes no account calls.

## Release checks

For v1.1.0, 24 automated tests passed. Chromium checks covered four viewport widths, file import, local comparisons, plan downloads, report redaction, and SDK rejection and signature mismatch paths using synthetic inputs. The positive decision branch uses a simulated verifier in unit tests. A successful live attestation has not been demonstrated. The public endpoint checks are point-in-time observations.

## Credits

Built by [VLS · vlsss12](https://github.com/vlsss12) as an independent community project. No official endorsement is implied.

[Geist](public/assets/geist-LICENSE.txt) · [JetBrains Mono](public/assets/jetbrains-mono-LICENSE.txt) · [Lucide](public/assets/lucide-LICENSE.txt)
