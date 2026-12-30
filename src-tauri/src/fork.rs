//! This is a fork: its updates come from its own releases only, signed with its own key (tauri.conf.json, plugins.updater).
//! Upstream's newest version is looked up beside them to say that it is out; nothing of upstream's is downloaded or installed.
//! The fork's addresses for the Rust side are all here, as src/lib/fork.ts has them for the interface.

use std::time::Duration;

/// The fork's newest release, for a portable copy that cannot replace itself (portable.rs).
pub const DOWNLOAD_PAGE: &str = "https://github.com/BenistyOmer/crest/releases/latest";
/// Upstream's own update manifest: only complete releases have one, and only its version is read.
const UPSTREAM_LATEST: &str = "https://github.com/andrealo20/crest/releases/latest/download/latest.json";
const UPSTREAM_RELEASE: &str = "https://github.com/andrealo20/crest/releases/tag/v";

/// A plain "1.5.2": upstream has no other versions, and the text goes into an address.
fn is_version(v: &str) -> bool {
    let parts: Vec<&str> = v.split('.').collect();
    parts.len() == 3 && parts.iter().all(|p| (1..=6).contains(&p.len()) && p.bytes().all(|b| b.is_ascii_digit()))
}

/// The version in a latest.json, None when it has none or not a plain one.
fn version_in(manifest: &[u8]) -> Option<String> {
    let json: serde_json::Value = serde_json::from_slice(manifest).ok()?;
    let version = json["version"].as_str()?;
    let version = version.strip_prefix('v').unwrap_or(version);
    is_version(version).then(|| version.to_string())
}

/// Upstream's newest version. An error is one the interface shows: it never stands for "nothing newer".
#[tauri::command]
pub async fn upstream_check() -> Result<String, String> {
    if cfg!(feature = "store") {
        return Err("the Store build is updated by the Microsoft Store".into());
    }
    let client = reqwest::Client::builder().timeout(Duration::from_secs(15)).user_agent("Crest").build().map_err(|e| e.to_string())?;
    let answer = client.get(UPSTREAM_LATEST).send().await.and_then(|r| r.error_for_status()).map_err(|e| e.to_string())?;
    version_in(&answer.bytes().await.map_err(|e| e.to_string())?).ok_or_else(|| "no version".into())
}

/// Upstream's release page of `version` in the default browser. The address is fixed here but for the version.
#[tauri::command(async)]
pub fn open_upstream_release(version: String) -> Result<(), String> {
    if !is_version(&version) {
        return Err("bad version".into());
    }
    crate::open_url(&format!("{UPSTREAM_RELEASE}{version}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upstream_versions_are_plain() {
        assert_eq!(version_in(br#"{"version":"1.5.2","platforms":{}}"#).as_deref(), Some("1.5.2"));
        assert_eq!(version_in(br#"{"version":"v1.10.0"}"#).as_deref(), Some("1.10.0"));
        for bad in [&b"not json"[..], b"{}", br#"{"version":2}"#, br#"{"version":"1.5"}"#, br#"{"version":"1.5.2-fork.1"}"#, br#"{"version":"1.5.2/../x"}"#, br#"{"version":""}"#] {
            assert_eq!(version_in(bad), None);
        }
    }

    /// The updater plugin and the portable updater (portable.rs) both read this one config.
    #[test]
    fn updates_come_from_the_fork_alone() {
        let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let updater = &conf["plugins"]["updater"];
        assert_eq!(updater["endpoints"], serde_json::json!([format!("{DOWNLOAD_PAGE}/download/latest.json")]));
        // The fork's key, by the id in its comment: a release signed with upstream's never installs.
        use base64::Engine;
        let key = base64::engine::general_purpose::STANDARD.decode(updater["pubkey"].as_str().unwrap()).unwrap();
        assert!(String::from_utf8(key).unwrap().contains("9700CCCF04FB5D02"));
    }

    /// What release.yml relies on: the updater orders versions as semver, where a plain 1.5.1 comes after 1.5.1-fork.1.
    #[test]
    fn this_build_has_a_fork_version() {
        let (base, fork) = env!("CARGO_PKG_VERSION").split_once("-fork.").expect("<upstream version>-fork.<n>");
        assert!(is_version(base) && fork.parse::<u32>().is_ok_and(|n| n > 0));
    }
}
