// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use std::{
    error::Error,
    future::Future,
    io,
    pin::Pin,
    task::{Context, Poll},
};

use http::Uri;
use tower_service::Service;

use crate::error::BoxError;

#[derive(Clone)]
pub(super) struct ClassifyProxyConnect<C>(pub(super) C);

#[derive(Debug)]
pub(super) struct ProxyConnectError {
    unreachable: bool,
    source: BoxError,
}

impl ProxyConnectError {
    fn new(error: impl Into<BoxError>) -> Self {
        let source = error.into();
        Self {
            unreachable: has_reachability_error(source.as_ref()),
            source,
        }
    }
}

impl std::fmt::Display for ProxyConnectError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        self.source.fmt(formatter)
    }
}

impl Error for ProxyConnectError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        Some(self.source.as_ref())
    }
}

impl<C> Service<Uri> for ClassifyProxyConnect<C>
where
    C: Service<Uri> + Send + 'static,
    C::Future: Send + 'static,
    C::Response: Send + 'static,
    C::Error: Into<BoxError>,
{
    type Response = C::Response;
    type Error = ProxyConnectError;
    type Future = Pin<Box<dyn Future<Output = Result<C::Response, Self::Error>> + Send>>;

    fn poll_ready(&mut self, cx: &mut Context<'_>) -> Poll<Result<(), Self::Error>> {
        self.0.poll_ready(cx).map_err(ProxyConnectError::new)
    }

    fn call(&mut self, dst: Uri) -> Self::Future {
        let future = self.0.call(dst);
        Box::pin(async move { future.await.map_err(ProxyConnectError::new) })
    }
}

pub(super) fn is_proven_proxy_unreachable(error: &(dyn Error + 'static)) -> bool {
    let mut current = Some(error);
    while let Some(error) = current {
        if let Some(classified) = error.downcast_ref::<ProxyConnectError>() {
            return classified.unreachable;
        }
        current = error.source();
    }
    false
}

pub(super) fn classify_proxy_connect_error(error: BoxError) -> BoxError {
    Box::new(ProxyConnectError::new(error))
}

fn has_reachability_error(error: &(dyn Error + 'static)) -> bool {
    let mut current = Some(error);
    while let Some(error) = current {
        if let Some(error) = error.downcast_ref::<io::Error>() {
            return matches!(
                error.kind(),
                io::ErrorKind::ConnectionRefused
                    | io::ErrorKind::HostUnreachable
                    | io::ErrorKind::NetworkUnreachable
                    | io::ErrorKind::NotConnected
            );
        }
        current = error.source();
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_positive_transport_evidence_allows_proxy_failover() {
        let refused = ProxyConnectError::new(io::Error::from(io::ErrorKind::ConnectionRefused));
        assert!(is_proven_proxy_unreachable(&refused));

        let denied = ProxyConnectError::new(io::Error::new(
            io::ErrorKind::PermissionDenied,
            "synthetic proxy policy denial",
        ));
        assert!(!is_proven_proxy_unreachable(&denied));

        let tls = ProxyConnectError::new(io::Error::other("synthetic TLS verification failure"));
        assert!(!is_proven_proxy_unreachable(&tls));
    }
}
