// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

//! Shared entry point for ordinary native outbound HTTP requests.
//!
//! Callers keep ownership of their reqwest client/profile and request body.
//! On Windows enterprise-capable builds, execution adds native PAC/WPAD route
//! selection; every other platform keeps reqwest's original execution path.

use std::time::Duration;

pub(crate) async fn send(
    client: &reqwest::Client,
    request: reqwest::RequestBuilder,
    operation: &str,
    total_budget: Duration,
) -> Result<reqwest::Response, String> {
    send_with_redirects(client, request, operation, total_budget, true).await
}

pub(crate) async fn send_no_redirect(
    client: &reqwest::Client,
    request: reqwest::RequestBuilder,
    operation: &str,
    total_budget: Duration,
) -> Result<reqwest::Response, String> {
    send_with_redirects(client, request, operation, total_budget, false).await
}

async fn send_with_redirects(
    client: &reqwest::Client,
    request: reqwest::RequestBuilder,
    operation: &str,
    total_budget: Duration,
    follow_redirects: bool,
) -> Result<reqwest::Response, String> {
    let mut request = request
        .build()
        .map_err(|error| format!("{operation}: {}", error.without_url()))?;
    if request.timeout().is_none() {
        *request.timeout_mut() = Some(total_budget);
    }

    #[cfg(feature = "enterprise-support")]
    {
        crate::enterprise::sync::execute_routed_request(
            client,
            request,
            operation,
            follow_redirects,
        )
        .await
    }
    #[cfg(not(feature = "enterprise-support"))]
    {
        client
            .execute(request)
            .await
            .map_err(|error| format!("{operation}: {}", error.without_url()))
    }
}
