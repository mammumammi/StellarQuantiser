# StellarQuantiser | Presenter’s guide

## Your opening line

“Imagine our treasury has 100 XLM. We want stronger signatures without moving the money or changing the address everyone pays. StellarQuantiser checks who controls the vault, transfers those permissions to a post-quantum smart account, and shows which actions the old key can still authorize.”

## Understand the moving parts

A blockchain is a shared record. Stellar validators agree on successive batches of changes called ledgers. A transaction requests a change. Its hash is a public receipt identifier. An RPC server lets the CLI read the ledger, rehearse a transaction or submit one. Testnet is Stellar’s practice network. Friendbot gives a disposable account test lumens (XLM) with no monetary value.

Soroban is Stellar’s smart contract platform. A contract is a program with an address and stored data. The Stellar CLI compiles our Rust programs into WebAssembly (Wasm). Uploading puts code on the network. Deploying creates an instance with its own address and initial settings. Two instances can share code and have different owners.

Look for three addresses in the report.

| Report field | What it represents | Why it matters |
| --- | --- | --- |
| owner | A classic G-address with an Ed25519 key | Starts as both authorities and continues paying fees |
| vault | A C-address running the treasury code | Holds the test XLM throughout the handoff |
| account | A second C-address running signature verification | Becomes the vault’s admin and upgrader |

The Stellar Asset Contract records the XLM balance against the vault address. The role changes write two addresses in vault storage. Neither change calls the asset transfer function. That explains the 100 → 100 result. The final withdrawal calls the asset contract and moves 10 XLM back to the G-address. The vault ends at 90. The G-address pays transaction fees separately.

## What post-quantum means here

A private key lets its owner sign a particular instruction. A public key lets others check that signature. A signature authorizes a message. The message and balances remain public.

Stellar classic accounts use Ed25519. A sufficiently powerful future quantum computer could threaten that signature scheme. ML-DSA is a standardized lattice-based signature scheme designed to resist known quantum attacks. Today’s ordinary computers can sign and verify it. The 65 names a parameter set. Our public key takes 1,952 bytes and each signature takes 3,309 bytes. Stellar Protocol 30 provides native verification.

Think of the fee payer as the courier and the vault admin as the person approving a payment. A courier can deliver the request while the vault independently demands approval. The CLI signs the outer transaction with Ed25519. Inside it, the smart account checks an ML-DSA-65 authorization. This is the precise scope of the post-quantum claim.

## Follow one withdrawal

1. The CLI asks the vault to withdraw 10 XLM. Internally that is 100,000,000 stroops because one XLM equals ten million stroops.
2. The vault reads its stored admin and calls `require_auth()`. Before migration that address is the G-account. After migration it points to the smart account.
3. In recording mode, the RPC simulator returns the authorization the call requires. This alone proves nothing about the signature.
4. The SDK constructs a payload tied to the network, requested invocation, nonce and expiry ledger. The nonce gives this approval a unique identifier. Expiry limits its lifetime. The local signer signs the payload with ML-DSA-65.
5. In enforcement mode, Soroban invokes the smart account’s `__check_auth`. It checks the signature against the stored public key using the native host function. A failed check stops the operation.
6. The CLI signs the transaction envelope, submits it, waits for a successful ledger receipt and reads the balance again.

## Why there are two agents

The migration agent starts with a product request to protect withdrawals. It maps that function to the admin role. The verifier starts from a separate four-action policy. It knows that someone allowed to replace the code can change tomorrow’s withdrawal rules. The first rule-based draft leaves that power behind, so the verifier requests a revision before anything is submitted.

| Action | Required role | Evidence after handoff |
| --- | --- | --- |
| withdraw | admin | Old admin rejected in simulation, signed withdrawal confirmed on Testnet |
| set_admin | admin | Old admin rejected, signed role change simulated |
| upgrade | upgrader | Old admin rejected, signed upgrade to the same Wasm hash simulated |
| set_upgrader | upgrader | Old admin rejected, signed role change simulated |

In AI mode two separate model requests read the same Rust source independently. They can use different models. The migration model proposes actions. The verification model lists privileged actions. If the fixed policy finds gaps, the migration model gets that feedback and the independent checklist. Only recognized function names can select roles. The code constructs the transactions locally. Model output never becomes executable code. The four fixed checks run even if the model overlooks one.

## A 90-second presentation

**Before going on stage** run the full demo once. Keep its JSON report and the explorer receipt open. Network confirmation time varies. Start a fresh demo early if time permits.

**0–20 seconds** Show the three addresses. Explain the treasury problem using the opening line.

**20–40 seconds** Run `npm run plan` in default mode. Point to the initial admin-only draft, the two missing upgrade actions and the revised plan. Say “Changing who can spend is incomplete if the old key can still change the rules.”

**40–65 seconds** Show the two role transfer hashes and unchanged vault balance. Highlight that the smart account is new and the vault address stays the same.

**65–90 seconds** Show the old-authority rejection simulations and the confirmed withdrawal. Open its hash. Point to the 90 XLM balance. Close with “We make the handoff testable. The model proposes changes, the policy checks coverage, and Stellar verifies the signature.”

## Questions judges may ask

**Can I paste any contract ID?** The Import panel looks up Testnet Soroban contracts. Use the example to show live authority addresses. Uploaded files show source indicators or Wasm exports locally. A byte-for-byte match to our vault and wallet authorization are required for live changes. Other layouts need their own permission mapping.

**Does the tool rewrite my contract?** It deploys a smart account from a fixed Rust template and generates two role-transfer calls. The vault already supports changing roles. A vault with an immutable admin would need a different migration design.

**What happens if one transfer fails?** Each transfer has its own receipt. A failure between them can leave split control. The CLI stops. A fresh demo uses new addresses. Production use would require durable signing, recovery and a resumable or atomic handoff.

**What happens to the keys?** The demo creates both private keys in memory and discards them on exit. The remaining Testnet funds are disposable. The example account has a single key and no recovery or rotation mechanism.

**Did you audit every vulnerability?** The verifier tests the stated authorization policy on four calls. It cannot certify all business logic, all inputs, or the whole Stellar network. Simulations leave no transaction hash. The report distinguishes them from submitted transactions.

**Why use AI?** It can propose a scope and explain the roles in plain language. The fixed policy and Testnet checks make the outcome reproducible across models. The no-key mode is useful for a live demo when a free provider is busy.

## Read the implementation in order

Start with the two role getters and four protected methods in [the vault](vault/src/lib.rs). Follow [planning](plan.js), [migration](migration.js) and [verification](verification.js). Then read [the demo](demo.js), [the local signer and RPC calls](testnet.js), and [the account verifier](account/src/lib.rs).

Further reading includes [Stellar authorization](https://developers.stellar.org/docs/build/guides/auth/contract-authorization), [the ML-DSA account example](https://developers.stellar.org/docs/build/smart-contracts/example-contracts/ml-dsa-account) and [NIST FIPS 204](https://csrc.nist.gov/pubs/fips/204/final).
