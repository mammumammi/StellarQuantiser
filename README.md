# StellarQuantiser

StellarQuantiser helps Soroban treasury developers rehearse a change of signing authority. Two agents plan and check a migration to an ML-DSA-65 smart account. The CLI deploys and funds a sample vault, transfers its two roles and proves that a signed withdrawal settles on Stellar Testnet.

Read the [beginner walkthrough and 90-second demo](DEMO.md) for the architecture, signature flow and judge questions.

## How to run

Install Node 24.22.3, Rust 1.100 via rustup and [Stellar CLI 30.1.0](https://github.com/stellar/stellar-cli/releases/tag/v30.1.0). Run these setup commands in the repository root.

```sh
rustup target add wasm32v1-none
npm ci
```

Start the website with one command.

```sh
npm start
```

Open http://localhost:3000 and select **Launch workspace**. Choose **Plan only** to review the proposed roles or **Run on Testnet** to execute the full demo. The evidence section initially shows a recorded run and updates after a successful live run. Download the report or expand the transaction receipts to verify it. The server runs one job at a time. To enable the AI option, use the provider environment variables below with `npm start`. Each visitor can initiate jobs using the server's configured provider.

For a terminal-only demo run this instead.

```sh
npm run demo
```

The default mode requires no environment variables, wallet or API key. Allow time for compilation, Friendbot funding and eight Testnet transactions. The CLI prints each confirmed hash, writes the generated handoff plan to `run/<vault>.plan.json` and saves the final report to `run/<vault>.json`. Each run creates fresh disposable keys in memory. If a network call fails, a rerun creates a new demo. Only use test funds.

Use `npm run plan` for planning alone and `npm test` for the offline checks. The first rule-based draft covers withdrawals. The independent policy asks for upgrade coverage before approving the handoff. Two setters transfer the roles in separate transactions. The verifier uses enforced simulations for the old signer and the three signed control operations. It submits the signed withdrawal and confirms the final balance.

## Bring your contract

* **Import** reads a Rust source file or a Wasm export table locally (2 MB limit). Source indicators are text matches. They cannot establish that a permission is vulnerable. Uploaded code stays in the browser and is never executed.
* **Fetch contract** queries the public Stellar Testnet RPC for a C-address. The deployed Wasm must match the local vault build byte for byte before role transfers are enabled. Different toolchains can produce different hashes. Other contracts get an interface inventory and a manual review result.
* **Connect Varial & migrate** requires a Testnet wallet that holds both roles, or the remaining role during a retry. Save the generated binary key backup privately and select it again. Its ASCII header is `StellarQuantiser-Testnet-ML-DSA-65:` followed by a 32-byte seed for `ml_dsa65.keygen(seed)`. Only the public key goes on chain. Keep the backup to authorize future actions. This prototype has no general-purpose wallet for spending from the new account.
* Approve the account code upload, deployment and each role transfer in Varial. Follow the receipt links. If interrupted, check any pending receipt and fetch the vault again. Use the same backup to finish a partial transfer. The app re-reads both roles after migration. Imported vaults never run the demo withdrawal.

### Public Vercel deployment

Run `npm run build:vercel` to generate the Build Output API files, then deploy
with `vercel deploy --prebuilt --prod` from a linked Vercel project. For a
temporary anonymous URL, use `vercel deploy --temporary --prebuilt`.

Set `OPENROUTER_API_KEY` as a sensitive production variable in Vercel before
deploying. Select **AI · OpenRouter** in the workspace. The backend calls
`openrouter/free` with the bundled sample vault and reuses successful AI plans
for up to five minutes per function instance. A browser worker executes Testnet
transactions. Imported contracts use the separate read-only inspector.

## Optional AI agents

Choose one provider per run. Both agents receive the bundled vault source. The migration agent also receives any missing actions and the reviewer checklist during revision. Hosted providers receive that source over the network. Signing keys stay local. AI output selects actions from a fixed list. Invalid JSON, provider errors or an incomplete revision stop planning before deployment.

### OpenRouter

Create an [API key](https://openrouter.ai/settings/keys) and set `OPENROUTER_API_KEY` in your shell. The [free router](https://openrouter.ai/docs/guides/routing/routers/free-models-router) selects available free models and may rate-limit requests.

```sh
AI_PROVIDER=openrouter npm run plan
AI_PROVIDER=openrouter npm run demo
```

Both model names default to `openrouter/free`. Set `MIGRATION_MODEL` and `VERIFICATION_MODEL` separately for specific model IDs, including available `:free` variants.

### Ollama

Start Ollama locally and pull the default free model. The endpoint is localhost port 11434.

```sh
ollama pull qwen2.5-coder:7b
AI_PROVIDER=ollama npm run demo
```

### Other OpenAI-compatible endpoints

With a local llama.cpp server running Qwen2.5-Coder-1.5B-Instruct on port 8089, use the following settings. For a hosted endpoint use its HTTPS base URL, model IDs and optional `AI_API_KEY`.

```sh
AI_PROVIDER=compatible AI_BASE_URL=http://127.0.0.1:8089/v1 \
MIGRATION_MODEL=qwen VERIFICATION_MODEL=qwen npm run demo
```

## Testnet evidence

Both runs kept 100 XLM in the same vault through the handoff and ended with 90 XLM. The old signer alone was rejected in four simulations. Testnet periodically resets.

| Run | Vault | Confirmed withdrawal |
| --- | --- | --- |
| Rule-based | `CBN4SFM3Q2I6VLAMQAT6ZDX4Z25GECBMKMZ6S4FGTSFIXGNWMBY4M5RG` | [Receipt](https://stellar.expert/explorer/testnet/tx/62c31bae61fa7a4ddc8b386e367ee512b67005833cc38d1cc9948ff2c752df72) |
| Local Qwen | `CBO5GUJ5W5RNJ3EGFMY2X6PDBSWUVCWTNTMHHKQ537ZX6PKWQKTW2AT5` | [Receipt](https://stellar.expert/explorer/testnet/tx/ef64ae8c3a317901b9708b82b67c4dc9931462bc7461f9309aa3b334b928f9d6) |

The [AI run report](testnet-evidence.json) includes both contract IDs and all transaction hashes. OpenRouter and Ollama adapters were tested with mock responses. The local compatible endpoint was tested with real inference.

## Scope

The prototype migrates the bundled vault build only. It deploys a new instance of a fixed account template and generates role assignments. Arbitrary Rust rewriting, full vulnerability auditing, recovery and atomic role transfer are outside this demo. ML-DSA protects the tested Soroban authorizations. The transaction envelope uses Ed25519.
