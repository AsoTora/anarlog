mod redaction;

use serde_json::{Map, Value};

pub use redaction::redacting_stderr;

pub fn capture_operational_error(
    operation: &'static str,
    stage: Option<&'static str>,
    _error: &str,
    provider: Option<&str>,
    status_code: Option<u16>,
) {
    tracing::debug!(
        operation,
        ?stage,
        ?provider,
        ?status_code,
        "Operation failed"
    );
}

pub fn track(_event: impl Into<String>, _props: &[(&str, Value)]) {}
pub fn set_properties(_set: Map<String, Value>, _set_once: Map<String, Value>) {}
pub fn identify(_user_id: &str, _plan: &str, _trial_end: Option<i64>, _created_at: Option<&str>) {}
pub fn clear_identity() {}
pub fn apply_consent(_snapshot: &crate::product::settings::Snapshot) {}
pub fn consent_saving(_key: &str, _value: &Value) {}
pub fn sync_settings_properties(_snapshot: &crate::product::settings::Snapshot) {}
