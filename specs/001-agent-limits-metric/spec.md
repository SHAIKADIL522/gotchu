# Spec: safer replies, rate-limit headroom, rescued %

## Requirements
- FR-001: Opt out only on a clear request to stop messages ("STOP", "please stop messaging me"), not on "Stop by tomorrow".
- FR-002: A negated day, time or payment phrase is never proposed.
- FR-003: An address with a pincode and "near/opposite/behind/next to" is understood; a pincode without a landmark asks for the full address.
- FR-004: Abuse gets a polite close and goes to the desk. Refund/discount questions get a no-promise reply. Neither writes to the TMS.
- FR-005: Background listing leaves at least a third of the TMS rate limit for customer requests.
- FR-006: Rescued % = contacted shipments with an accepted re-attempt, address or prepaid change, divided by contacted. Delivery itself is not confirmed.

## Assumptions
- Sandbox limit is 30 requests a minute per key. Rules stay the first layer; AI remains a fallback.
