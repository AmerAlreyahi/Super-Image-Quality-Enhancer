use keyring::Entry;

const SERVICE: &str = "dev.ameralreyahi.siqe-studio";
const ACCOUNT: &str = "remote-server-api-key";

pub fn store_api_key(key: &str) -> Result<(), String> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return Err("API key cannot be empty.".to_string());
    }
    let entry = Entry::new(SERVICE, ACCOUNT).map_err(|e| format!("Keyring error: {e}"))?;
    entry
        .set_password(trimmed)
        .map_err(|e| format!("Failed to store key in OS keychain: {e}"))
}

pub fn get_api_key() -> Result<Option<String>, String> {
    let entry = Entry::new(SERVICE, ACCOUNT).map_err(|e| format!("Keyring error: {e}"))?;
    match entry.get_password() {
        Ok(pw) => Ok(Some(pw)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("Failed to read key from OS keychain: {e}")),
    }
}

pub fn clear_api_key() -> Result<(), String> {
    let entry = Entry::new(SERVICE, ACCOUNT).map_err(|e| format!("Keyring error: {e}"))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Failed to remove key from OS keychain: {e}")),
    }
}
