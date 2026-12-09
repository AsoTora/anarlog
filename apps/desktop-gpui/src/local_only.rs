use reqwest::Url;

pub(crate) const ENABLED: bool = !cfg!(test);
pub(crate) const HOSTED_PROVIDERS: bool = cfg!(any(test, feature = "hosted-providers"));
pub(crate) const STT_PROVIDER: &str = "soniqo";
pub(crate) const LIVE_MODEL: &str = anlg_transcribe_soniqo::SoniqoModel::ParakeetLive.as_str();
pub(crate) const BATCH_MODEL: &str = "soniqo-parakeet-batch";
pub(crate) const WHISPER_PROVIDER: &str = "whisper";
pub(crate) const WHISPER_MODEL: &str = "whisper-base";
pub(crate) const LLAMA_SERVER_PROVIDER: &str = "llama_server";

pub(crate) fn llm_provider(provider: &str) -> bool {
    matches!(provider, "ollama" | "lmstudio" | LLAMA_SERVER_PROVIDER)
}

pub(crate) fn stt_selection(provider: Option<&str>) -> (&'static str, &'static str) {
    match provider {
        Some(WHISPER_PROVIDER) => (WHISPER_PROVIDER, WHISPER_MODEL),
        _ => (STT_PROVIDER, LIVE_MODEL),
    }
}

pub(crate) fn loopback_url(raw: &str) -> Option<Url> {
    let mut url = Url::parse(raw).ok()?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return None;
    }
    let host = url.host_str()?;
    if host.eq_ignore_ascii_case("localhost") {
        url.set_host(Some("127.0.0.1")).ok()?;
    } else if !host
        .trim_start_matches('[')
        .trim_end_matches(']')
        .parse::<std::net::IpAddr>()
        .is_ok_and(|address| address.is_loopback())
    {
        return None;
    }
    Some(url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_only_the_local_provider_choices() {
        assert_eq!(stt_selection(None), (STT_PROVIDER, LIVE_MODEL));
        assert_eq!(stt_selection(Some("deepgram")), (STT_PROVIDER, LIVE_MODEL));
        assert_eq!(
            stt_selection(Some(WHISPER_PROVIDER)),
            (WHISPER_PROVIDER, WHISPER_MODEL)
        );
        for provider in ["ollama", "lmstudio", LLAMA_SERVER_PROVIDER] {
            assert!(llm_provider(provider));
        }
        for provider in ["openai", "chatgpt", "anthropic", "openrouter", "custom"] {
            assert!(!llm_provider(provider));
        }
    }

    #[test]
    fn summary_urls_resolve_to_loopback_without_dns_and_reject_remote_hosts() {
        assert_eq!(
            loopback_url("http://localhost:11434/v1").unwrap().as_str(),
            "http://127.0.0.1:11434/v1"
        );
        assert!(loopback_url("http://[::1]:1234/v1").is_some());
        for url in [
            "https://api.anarlog.so/v1",
            "http://localhost.example.com/v1",
            "http://192.168.1.1:11434/v1",
            "http://user:token@localhost:11434/v1",
            "file:///localhost",
        ] {
            assert!(loopback_url(url).is_none(), "{url}");
        }
    }
}
