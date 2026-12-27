# Template Lens

**Find the field that changed before requesting a Primus attestation.**

[Open the inspector](https://template-lens.vercel.app/) · [How it was built](https://template-lens.vercel.app/#build-record) · [View on mobile](docs/mobile.png) · [Primus Developer Hub](https://dev.primuslabs.xyz/)

A template expects a value at a particular JSON path. An API update can move that value or change its type while returning HTTP 200. Template Lens checks those assumptions, highlights the relevant response line and exports a report that a teammate can review.

![Simulated schema drift on a saved Traceglass response, showing a possible move, a type change and a missing field](docs/inspector.png)

## Try it in one minute

1. Select **Simulate drift**. The inspector changes a saved sample in memory. Select the purple row to see a possible replacement path.
2. Select **Live** to inspect the current public response for one of the four mappings below. A failed read offers a dated sample instead of inferring a result.
3. Choose **Custom JSON** to compare two objects locally. Try changing a numeric value from `42` to `"42"`. The path stays the same and the status becomes **Changed**.
4. **Export report** includes paths, expected and observed types, possible moves, mode and timestamps. Values are omitted. Review field names before sharing. The separate **Copy** control copies the displayed JSON including values.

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
- The [Dev Hub MCP server](https://github.com/primus-labs/mcps) connected and advertised three tools. The private draft request returned a URI error. No saved draft or MCP readback was confirmed. The web editor displayed all five fields from the deployed manifest.
- There was no proof request or marketplace submission for this release. Neither a generated mapping nor a stored test status demonstrates successful verification.

## Interpretation and limits

A match means the selected path exists and the JSON type agrees. A null where a scalar was expected is a type change. A possible move requires a unique missing origin and a single unclaimed field with the same final key and type. Review record identity and meaning before changing a resolver. A live projection can hide new keys. Use a sanitized full response in **Custom JSON** to investigate them.

The checker supports simple property names and fixed array indexes. Custom samples accept up to 65,000 characters each, 16 levels and 3,000 nodes. A baseline can contain 1–100 non-null scalar fields. Structural checks cannot establish ownership, data accuracy, current attestor availability or proof validity.

## Architecture and privacy

- [Browser](public/app.js) runs the [comparison engine](public/engine.js) locally. Custom input stays in the tab. Use sanitized examples and keep credentials out of the editor.
- [Read-only API](api/sample.js) accepts one of four source identifiers. It rejects redirects, enforces an eight-second timeout and caps upstream bodies at 2 MB. Vercel may cache successful responses for 30 seconds.
- The app uses no wallet, account secret, remote MCP URL or database. The local reproduction step also works without Dev Hub credentials.

## Development

Use Node.js 22 or later. The runtime has no npm dependencies.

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

## Credits

Built by [VLS · vlsss12](https://github.com/vlsss12) as an independent community project. No official endorsement is implied.

[Geist](public/assets/geist-LICENSE.txt) · [JetBrains Mono](public/assets/jetbrains-mono-LICENSE.txt) · [Lucide](public/assets/lucide-LICENSE.txt)
