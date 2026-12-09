"""Provider factory — selects billing provider based on configuration."""

from app.config import settings
from app.providers.base import BillingDataProvider
from app.providers.gcp_config import billing_identifiers
from app.providers.mock_provider import MockBillingProvider


def create_billing_provider() -> BillingDataProvider:
    """Create the appropriate billing provider based on DEMO_MODE.

    When DEMO_MODE=true (default): uses MockBillingProvider
    When DEMO_MODE=false: uses GCPBillingProvider (requires GCP config)
    """
    if settings.demo_mode:
        return MockBillingProvider()

    from app.providers.gcp_provider import GCPBillingProvider

    project, dataset, table = billing_identifiers(settings)
    return GCPBillingProvider(project=project, dataset=dataset, table=table)
