#![no_std]
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contractimpl,
    crypto::Hash,
    symbol_short, Bytes, BytesN, Env, Error, Vec,
};

#[contract]
pub struct QuantumAccount;

#[contractimpl]
impl QuantumAccount {
    pub fn __constructor(env: Env, key: BytesN<1952>) {
        env.storage().instance().set(&symbol_short!("key"), &key);
    }
}

#[contractimpl]
impl CustomAccountInterface for QuantumAccount {
    type Signature = BytesN<3309>;
    type Error = Error;

    fn __check_auth(
        env: Env,
        signature_payload: Hash<32>,
        signature: Self::Signature,
        _contexts: Vec<Context>,
    ) -> Result<(), Error> {
        let key = env.storage().instance().get(&symbol_short!("key")).unwrap();
        env.crypto().ml_dsa_65_verify(
            &key,
            &signature_payload.into(),
            &signature,
            &Bytes::new(&env),
        );
        Ok(())
    }
}
