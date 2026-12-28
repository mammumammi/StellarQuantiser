#![no_std]
use soroban_sdk::{contract, contractimpl, symbol_short, token, Address, BytesN, Env};

#[contract]
pub struct Vault;

#[contractimpl]
impl Vault {
    pub fn __constructor(env: Env, admin: Address, upgrader: Address, asset: Address) {
        let store = env.storage().instance();
        store.set(&symbol_short!("admin"), &admin);
        store.set(&symbol_short!("upgrader"), &upgrader);
        store.set(&symbol_short!("asset"), &asset);
    }

    pub fn admin(env: Env) -> Address {
        env.storage()
            .instance()
            .get(&symbol_short!("admin"))
            .unwrap()
    }

    pub fn upgrader(env: Env) -> Address {
        env.storage()
            .instance()
            .get(&symbol_short!("upgrader"))
            .unwrap()
    }

    pub fn set_admin(env: Env, next: Address) {
        Self::admin(env.clone()).require_auth();
        env.storage().instance().set(&symbol_short!("admin"), &next);
    }

    pub fn set_upgrader(env: Env, next: Address) {
        Self::upgrader(env.clone()).require_auth();
        env.storage()
            .instance()
            .set(&symbol_short!("upgrader"), &next);
    }

    pub fn upgrade(env: Env, wasm: BytesN<32>) {
        Self::upgrader(env.clone()).require_auth();
        env.deployer().update_current_contract_wasm(wasm);
    }

    pub fn withdraw(env: Env, recipient: Address, amount: i128) {
        Self::admin(env.clone()).require_auth();
        assert!(amount > 0);
        let asset = env
            .storage()
            .instance()
            .get(&symbol_short!("asset"))
            .unwrap();
        token::Client::new(&env, &asset).transfer(
            &env.current_contract_address(),
            &recipient,
            &amount,
        );
    }
}
