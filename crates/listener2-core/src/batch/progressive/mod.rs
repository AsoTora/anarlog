mod actor;
mod bootstrap;
#[cfg(any(not(feature = "on-device-only"), feature = "hosted-providers"))]
mod segmented;

use std::sync::Arc;

#[cfg(any(not(feature = "on-device-only"), feature = "hosted-providers"))]
use owhisper_client::{AdapterKind, OpenAIAdapter};

use crate::BatchRuntime;

use super::{BatchParams, BatchRunOutput};

#[derive(Debug, Clone, Copy, strum::IntoStaticStr)]
pub(super) enum ProgressiveProvider {
    #[cfg(any(not(feature = "on-device-only"), feature = "hosted-providers"))]
    #[strum(serialize = "argmax")]
    Argmax,
    #[cfg(any(not(feature = "on-device-only"), feature = "hosted-providers"))]
    #[strum(serialize = "openai")]
    OpenAI,
    #[strum(serialize = "whispercpp")]
    WhisperCpp,
}

impl ProgressiveProvider {
    pub(super) fn label(self) -> &'static str {
        self.into()
    }
}

pub(super) async fn run_progressive_batch_session(
    runtime: Arc<dyn BatchRuntime>,
    params: BatchParams,
    listen_params: owhisper_interface::ListenParams,
) -> crate::Result<BatchRunOutput> {
    let progressive_provider = resolve_progressive_provider(&params, &listen_params)?;
    actor::run_progressive_batch(runtime, params, listen_params, progressive_provider).await
}

fn resolve_progressive_provider(
    params: &BatchParams,
    listen_params: &owhisper_interface::ListenParams,
) -> crate::Result<ProgressiveProvider> {
    if matches!(params.provider, super::BatchProvider::WhisperLocal) {
        return Ok(ProgressiveProvider::WhisperCpp);
    }
    #[cfg(any(not(feature = "on-device-only"), feature = "hosted-providers"))]
    return resolve_hosted_progressive_provider(params, listen_params);

    #[cfg(all(feature = "on-device-only", not(feature = "hosted-providers")))]
    {
        let _ = listen_params;
        Err(crate::BatchFailure::ProgressiveBatchUnsupported {
            provider: super::batch_provider_label(params.provider.clone()),
        }
        .into())
    }
}

#[cfg(any(not(feature = "on-device-only"), feature = "hosted-providers"))]
fn resolve_hosted_progressive_provider(
    params: &BatchParams,
    listen_params: &owhisper_interface::ListenParams,
) -> crate::Result<ProgressiveProvider> {
    match params.provider {
        super::BatchProvider::OpenAI
            if OpenAIAdapter::supports_progressive_batch_model(listen_params.model.as_deref()) =>
        {
            return Ok(ProgressiveProvider::OpenAI);
        }
        _ => {}
    }

    let adapter_kind = AdapterKind::from_url_and_languages(
        &params.base_url,
        &listen_params.languages,
        listen_params.model.as_deref(),
    );

    match adapter_kind {
        AdapterKind::Argmax => Ok(ProgressiveProvider::Argmax),
        AdapterKind::OpenAI
            if OpenAIAdapter::supports_progressive_batch_model(listen_params.model.as_deref()) =>
        {
            Ok(ProgressiveProvider::OpenAI)
        }
        AdapterKind::DashScope => Err(crate::BatchFailure::BatchCapabilityUnsupported {
            provider: adapter_kind.to_string(),
        }
        .into()),
        _ => Err(crate::BatchFailure::ProgressiveBatchUnsupported {
            provider: adapter_kind.to_string(),
        }
        .into()),
    }
}
