# Spec 001: Gotchu frontend loading and action safety

Status: Final

## Current state (from v6)
- No payment flow. "Prepaid" changes the order's payment mode; no money is collected.
- Customer chat: Send stays enabled while sending, so duplicate messages are possible. A network failure can lose the typed text. No loading state.
- Ops console: no skeletons or per-section loading.

## User stories
### P1: Safe actions
As a customer or agent, I can send a reply or take an action once, and know what happened.
- Given an action is in progress, when I press again, then nothing extra is sent.
- Given the response times out, when the screen updates, then it shows "Checking status", not "Failed".
- Given the outcome is confirmed failed, when I retry, then it is the same action, not a new one.

### P2: Independent sections
- Given one section is loading, when I use another, then it responds normally.
- Given one section fails to load, then it shows its own error and Retry; others are unaffected.

### P3: Skeletons
- Given first load, then each section shows a placeholder shaped like its content.
- Given a background refresh, then existing content stays; no skeleton or flicker.

## States
| State | Control | Next |
|---|---|---|
| Ready | enabled | Processing |
| Processing | disabled | Success, Failed, Checking |
| Checking (outcome unknown) | disabled | Success, Failed |
| Failed (confirmed) | Retry | Processing (same action) |
| Success | done | new action allowed |

## Edge cases
- Page reloaded or closed while an action is in progress: its real status is recovered.
- Status check also fails: stay in Checking, offer "Check again".
- Same action from two tabs: takes effect once.
- Customer opted out meanwhile: no further action.

## Requirements
- FR-001: System MUST prevent duplicate submission while an action is pending.
- FR-002: System MUST apply each action at most once, however many times it is sent.
- FR-003: System MUST NOT report a timeout as failure.
- FR-004: System MUST let an unresolved action's status be checked.
- FR-005: System MUST preserve typed text until delivery is confirmed.
- FR-006: System MUST limit loading and errors to the affected section.
- FR-007: System MUST disable only controls that depend on the pending operation.
- FR-008: System MUST show content-shaped placeholders on first load.
- FR-009: System MUST apply these rules to customer messages, agent messages, prepaid switch, reattempt, address update, RTO and other shipment updates.
- FR-010: System MUST recover unresolved actions after a page reload or server restart.
- FR-011: One proposed change confirmed from several places MUST take effect once.
- FR-012: STOP MUST be accepted at any time, even while another action is unresolved.
- FR-013: After opt-out, System MUST NOT send further messages or unsent changes, beyond the opt-out confirmation.
- FR-014: A later, deliberate repeat of a completed action MUST count as a new action.

## Key entity
Action: identity, type, shipment, state, time.

## Success criteria
- SC-001: 10 rapid presses produce 1 effect.
- SC-002: A forced timeout followed by retry produces 1 effect.
- SC-003: With one section stalled, all unrelated controls still work.
- SC-004: No blank section during first load on a slow connection.

## Assumptions
- Scope: customer chat and ops console.
- No real online payment: no gateway, payment records, payment webhooks or transactions.
- Prepaid changes the payment mode only.

## Verification
Tests cover duplicate submissions, timeouts, reloads, server restart, two tabs and opt-outs.
