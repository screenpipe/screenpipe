// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

//! Live OTLP/HTTP logs for the device's Enterprise support control plane.

use arc_swap::ArcSwapOption;
use opentelemetry::KeyValue;
use opentelemetry_appender_tracing::layer::OpenTelemetryTracingBridge;
use opentelemetry_http::{Bytes, HttpClient, HttpError, Request, Response};
use opentelemetry_otlp::{LogExporter, Protocol, WithExportConfig, WithHttpConfig};
use opentelemetry_proto::tonic::{
    collector::logs::v1::ExportLogsServiceRequest,
    common::v1::{any_value::Value, AnyValue},
};
use opentelemetry_sdk::{
    logs::{SdkLogger, SdkLoggerProvider},
    Resource,
};
use prost::Message;
use reqwest::header::{HeaderValue, CONTENT_TYPE};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use tracing::{Event, Subscriber};
use tracing_subscriber::{
    filter::{dynamic_filter_fn, FilterExt},
    layer::Context,
    registry::LookupSpan,
    EnvFilter, Layer,
};
use url::{Host, Url};

type Bridge = OpenTelemetryTracingBridge<SdkLoggerProvider, SdkLogger>;
static ACTIVE: ArcSwapOption<Bridge> = ArcSwapOption::const_empty();
const LIVE_LOG_PATH: &str = "/api/enterprise/log-requests/live";
// Vercel's documented request-body limit for the Screenpipe receiver.
const LIVE_LOG_REQUEST_MAX_BYTES: usize = 4_500_000;

pub(crate) fn layer<S>() -> impl Layer<S>
where
    S: Subscriber + for<'lookup> LookupSpan<'lookup>,
{
    LiveLayer.with_filter(
        dynamic_filter_fn(|metadata, _| {
            ACTIVE.load().is_some()
                && metadata.target().starts_with("screenpipe_")
                && metadata.target() != module_path!()
        })
        .and(EnvFilter::new(crate::LOG_FILTER)),
    )
}

struct LiveLayer;

impl<S> Layer<S> for LiveLayer
where
    S: Subscriber + for<'lookup> LookupSpan<'lookup>,
{
    fn on_event(&self, event: &Event<'_>, context: Context<'_, S>) {
        if let Some(bridge) = ACTIVE.load().as_ref() {
            bridge.on_event(event, context);
        }
    }
}

#[derive(PartialEq, Eq)]
pub(crate) struct Target {
    endpoint: Url,
    license_key: HeaderValue,
    license_id: String,
    device_id: HeaderValue,
    declared_device_id: HeaderValue,
}

impl Target {
    pub(crate) fn new(
        control_plane: &str,
        license_key: &str,
        license_id: &str,
        device_id: &str,
        declared_device_id: &str,
    ) -> Option<Self> {
        let mut endpoint = Url::parse(control_plane).ok()?;
        let loopback = match endpoint.host()? {
            Host::Domain(name) => name == "localhost",
            Host::Ipv4(address) => address.is_loopback(),
            Host::Ipv6(address) => address.is_loopback(),
        };
        if !(endpoint.scheme() == "https" || endpoint.scheme() == "http" && loopback)
            || !endpoint.username().is_empty()
            || endpoint.password().is_some()
            || endpoint.query().is_some()
            || endpoint.fragment().is_some()
            || license_id.is_empty()
            || device_id.is_empty()
        {
            return None;
        }

        endpoint.set_path(LIVE_LOG_PATH);
        let mut license_key: HeaderValue = license_key.parse().ok()?;
        license_key.set_sensitive(true);
        Some(Self {
            endpoint,
            license_key,
            license_id: license_id.to_owned(),
            device_id: device_id.parse().ok()?,
            declared_device_id: declared_device_id.parse().ok()?,
        })
    }
}

/// Owned by the existing Enterprise support poller. Retiring a grant also
/// stops SDK retries of batches previously handed to this transport.
#[derive(Default)]
pub(crate) struct Stream(Option<LiveExport>);

struct LiveExport {
    target: Target,
    active: Arc<AtomicBool>,
    bridge: Arc<Bridge>,
    provider: SdkLoggerProvider,
}

impl Stream {
    pub(crate) fn update(&mut self, target: Option<Target>, http: &reqwest::Client) {
        if self.0.as_ref().is_some_and(|current| {
            target.as_ref() == Some(&current.target) && current.active.load(Ordering::Acquire)
        }) {
            return;
        }
        self.stop();

        if let Some(target) = target {
            let active = Arc::new(AtomicBool::new(true));
            match provider(&target, active.clone(), http.clone()) {
                Ok(provider) => {
                    let bridge = Arc::new(OpenTelemetryTracingBridge::new(&provider));
                    ACTIVE.store(Some(bridge.clone()));
                    self.0 = Some(LiveExport {
                        target,
                        active,
                        bridge,
                        provider,
                    });
                }
                Err(cause) => {
                    tracing::warn!(cause, "desktop OTLP log exporter initialization failed")
                }
            }
        }
    }

    pub(crate) fn stop(&mut self) {
        if let Some(old) = self.0.take() {
            old.active.store(false, Ordering::Release);
            // An earlier poller can be dropped after its replacement has started.
            ACTIVE.rcu(|current| {
                current
                    .as_ref()
                    .filter(|bridge| !Arc::ptr_eq(bridge, &old.bridge))
                    .cloned()
            });
            // The SDK waits for its worker at shutdown. Retain the provider
            // here so dropping the last tracing reference cannot block capture.
            tokio::task::spawn_blocking(move || {
                let _ = old.provider.shutdown();
            });
        }
    }
}

impl Drop for Stream {
    fn drop(&mut self) {
        self.stop();
    }
}

fn provider(
    target: &Target,
    active: Arc<AtomicBool>,
    client: reqwest::Client,
) -> Result<SdkLoggerProvider, &'static str> {
    let transport = EnterpriseClient {
        client,
        runtime: tokio::runtime::Handle::current(),
        active,
        endpoint: target.endpoint.clone(),
        license_key: target.license_key.clone(),
        device_id: target.declared_device_id.clone(),
    };
    let exporter = LogExporter::builder()
        .with_http()
        .with_protocol(Protocol::HttpBinary)
        .with_endpoint(target.endpoint.as_str())
        .with_http_client(transport)
        .with_max_request_body_size(LIVE_LOG_REQUEST_MAX_BYTES)
        .build()
        .map_err(|_| "invalid OTLP exporter configuration")?;
    let resource = Resource::builder_empty()
        .with_service_name("screenpipe-desktop")
        .with_attributes([
            KeyValue::new("service.version", env!("CARGO_PKG_VERSION")),
            KeyValue::new("os.type", std::env::consts::OS),
            KeyValue::new(
                "device.id",
                target
                    .device_id
                    .to_str()
                    .map_err(|_| "invalid device id")?
                    .to_owned(),
            ),
            KeyValue::new("screenpipe.license.id", target.license_id.clone()),
        ])
        .build();
    Ok(SdkLoggerProvider::builder()
        .with_resource(resource)
        .with_batch_exporter(exporter)
        .build())
}

struct EnterpriseClient {
    client: reqwest::Client,
    runtime: tokio::runtime::Handle,
    active: Arc<AtomicBool>,
    endpoint: Url,
    license_key: HeaderValue,
    device_id: HeaderValue,
}

impl std::fmt::Debug for EnterpriseClient {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("EnterpriseLogHttpClient")
    }
}

async fn redact_log_value(value: &mut AnyValue) {
    match value.value.as_mut() {
        Some(Value::StringValue(text)) => {
            *text = crate::feedback_redact::redact_support_log_text(text).await;
        }
        Some(Value::BytesValue(_) | Value::ArrayValue(_) | Value::KvlistValue(_)) => {
            value.value = Some(Value::StringValue("[REDACTED]".into()));
        }
        _ => {}
    }
}

async fn redact_batch(mut batch: ExportLogsServiceRequest) -> Bytes {
    for resource in &mut batch.resource_logs {
        for scope in &mut resource.scope_logs {
            for record in &mut scope.log_records {
                if let Some(body) = &mut record.body {
                    redact_log_value(body).await;
                }
                for attr in &mut record.attributes {
                    if let Some(value) = &mut attr.value {
                        if crate::feedback_redact::is_secret_key(&attr.key) {
                            value.value = Some(Value::StringValue("[REDACTED]".into()));
                        } else {
                            redact_log_value(value).await;
                        }
                    }
                }
            }
        }
    }
    batch.encode_to_vec().into()
}

#[async_trait::async_trait]
impl HttpClient for EnterpriseClient {
    async fn send_bytes(&self, mut request: Request<Bytes>) -> Result<Response<Bytes>, HttpError> {
        // The enrolled control plane owns routing and credentials. Keep only
        // the SDK's wire-format headers, even if OTLP variables were inherited.
        *request.uri_mut() = self.endpoint.as_str().parse()?;
        if request.headers().contains_key("content-encoding") {
            return Err(
                std::io::Error::other("live diagnostic logs require uncompressed OTLP").into(),
            );
        }
        request.headers_mut().clear();
        request.headers_mut().insert(
            CONTENT_TYPE,
            HeaderValue::from_static("application/x-protobuf"),
        );
        request
            .headers_mut()
            .insert("x-license-key", self.license_key.clone());
        request
            .headers_mut()
            .insert("x-device-id", self.device_id.clone());

        let client = self.client.clone();
        let active = self.active.clone();
        // The SDK batches on its own thread. Scrub and send on the runtime
        // that owns the authorized support transport, away from capture.
        let result = self
            .runtime
            .spawn(async move {
                if !active.load(Ordering::Acquire) {
                    return Ok(Response::new(Bytes::new()));
                }
                let batch = ExportLogsServiceRequest::decode(request.body().clone())?;
                let redacted = redact_batch(batch).await;
                if redacted.len() > LIVE_LOG_REQUEST_MAX_BYTES {
                    tracing::warn!(
                        bytes = redacted.len(),
                        max_bytes = LIVE_LOG_REQUEST_MAX_BYTES,
                        "desktop OTLP log batch exceeded receiver request limit after redaction"
                    );
                    return Err(std::io::Error::other(
                        "redacted live log batch exceeds receiver request limit",
                    )
                    .into());
                }
                if !active.load(Ordering::Acquire) {
                    return Ok(Response::new(Bytes::new()));
                }
                *request.body_mut() = redacted;
                client.send_bytes(request).await
            })
            .await?;
        match result {
            Ok(response) => {
                if !response.status().is_success() {
                    if matches!(response.status().as_u16(), 401 | 402 | 403 | 409) {
                        self.active.store(false, Ordering::Release);
                    }
                    tracing::warn!(status = %response.status(), "desktop OTLP receiver rejected a log batch");
                }
                Ok(response)
            }
            Err(error) => {
                if let Some(error) = error.downcast_ref::<reqwest::Error>() {
                    use std::error::Error;
                    tracing::warn!(connect = error.is_connect(), timeout = error.is_timeout(), cause = ?error.source(), "desktop OTLP log batch transport failed");
                } else {
                    tracing::warn!("desktop OTLP log batch transport failed");
                }
                Err(error)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tracing_subscriber::prelude::*;
    use wiremock::{matchers, Mock, MockServer, ResponseTemplate};

    #[test]
    fn derives_the_live_route_from_the_control_plane() {
        let target = Target::new(
            "https://screenpipe.example",
            "test-key",
            "test-license",
            "canonical-device",
            "submitted-device",
        )
        .unwrap();
        assert_eq!(target.endpoint.path(), LIVE_LOG_PATH);
        for origin in [
            "http://screenpipe.example",
            "https://user@screenpipe.example",
        ] {
            assert!(Target::new(
                origin,
                "test-key",
                "test-license",
                "canonical-device",
                "submitted-device"
            )
            .is_none());
        }
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn live_tracing_follows_the_enterprise_grant() {
        let receiver = MockServer::start().await;
        let received = Mock::given(matchers::method("POST"))
            .and(matchers::path(LIVE_LOG_PATH))
            .and(matchers::header("content-type", "application/x-protobuf"))
            .and(matchers::header("x-license-key", "test-key"))
            .and(matchers::header("x-device-id", "submitted-device"))
            .respond_with(ResponseTemplate::new(200))
            .expect(1)
            .mount_as_scoped(&receiver)
            .await;
        let mut stream = Stream::default();
        let http = reqwest::Client::builder().no_proxy().build().unwrap();
        let subscriber = tracing_subscriber::registry().with(layer());
        let dispatch = tracing::Dispatch::new(subscriber);
        let emit = |message: &'static str| {
            tracing::dispatcher::with_default(&dispatch, || {
                tracing::warn!(target: "screenpipe_engine::test", "{message}");
            });
        };

        emit("before authorization");
        stream.update(
            Target::new(
                &receiver.uri(),
                "test-key",
                "test-license",
                "canonical-device",
                "submitted-device",
            ),
            &http,
        );
        emit("synthetic recorder failure https://example.test/path?token=private-token");
        tokio::time::timeout(
            std::time::Duration::from_secs(10),
            received.wait_until_satisfied(),
        )
        .await
        .expect("the SDK should export without an explicit flush");
        stream.stop();
        emit("after revocation");
        assert!(ACTIVE.load().is_none());

        let requests = receiver.received_requests().await.unwrap();
        assert_eq!(requests.len(), 1);
        let exported = ExportLogsServiceRequest::decode(requests[0].body.as_slice()).unwrap();
        let resource = &exported.resource_logs[0];
        assert!(resource
            .resource
            .as_ref()
            .unwrap()
            .attributes
            .iter()
            .any(|attribute| {
                attribute.key == "device.id"
                    && attribute
                        .value
                        .as_ref()
                        .and_then(|value| value.value.as_ref())
                        == Some(&Value::StringValue("canonical-device".into()))
            }));
        let scope = &resource.scope_logs[0];
        assert_eq!(
            scope.scope.as_ref().unwrap().name,
            "screenpipe_engine::test"
        );
        assert_eq!(scope.log_records.len(), 1);
        let record = &scope.log_records[0];
        assert_eq!(record.severity_text, "WARN");
        assert_ne!(record.observed_time_unix_nano, 0);
        assert_eq!(
            record.body.as_ref().unwrap().value,
            Some(Value::StringValue(
                "synthetic recorder failure https://example.test/path?[REDACTED]".into()
            ))
        );
    }
}
