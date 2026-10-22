# Pilot Agency User Acceptance Testing (UAT) Guide & Golden Paths (TEST-08)

This guide walks the product owner and pilot agencies through validating the end-to-end golden workflows on staging and production before public general availability.

---

## Golden Path 1: Visitor Discovery → Lead Capture → Agent Assignment

1. **Public Visitor**:
   - Navigate to `/agencies` and select the pilot agency, or visit `/agency/:slug`.
   - Search properties using type, bedroom, price range, and location filters.
   - Click a property to view photos, specs, and neighborhood details.
   - Click **"Inquire about this Property"** and submit name, email, phone, and inquiry message.
   - *Expected*: Confirmation banner appears; automated confirmation email is delivered to visitor.

2. **Agent / Agency Admin**:
   - Log into the CRM workspace (`/login`).
   - Observe real-time in-app notification badge increment and audible chime.
   - Navigate to `/leads`. Confirm new lead appears with score, source (`portal`), and interested property details.
   - Reassign or assign lead to an agent; observe agent notification.

---

## Golden Path 2: Lead Funnel → Client Conversion → Deal Closing

1. **Agent Action**:
   - Open lead details, add meeting note, and schedule viewing appointment (`/calendar`).
   - Click **"Convert to Client"**.
   - Verify lead status changes to `converted` and client record is created in `/clients`.
2. **Deal Creation & Closing**:
   - In `/deals`, create a new deal tied to the client and property.
   - Advance stage: `inquiry` → `viewing` → `negotiation` → `closed_won`.
   - *Expected*: Deal closing creates commission ledger record for the agent.
   - Verify commission rates remain strictly hidden from non-admin roles (`manager`, `agent`, `marketing`).

---

## Golden Path 3: Agency Subscription Self-Service & Telebirr Payment

1. **Agency Admin Action**:
   - Navigate to `/billing`.
   - Review current active plan, seat usage, and storage allocation.
   - Click **"Upgrade Plan"** or **"Renew Subscription"**.
   - Select payment method: **Telebirr**.
   - Submit checkout to initiate transaction.
2. **Payment Verification**:
   - In sandbox mode, complete payment with sandbox USSD simulator.
   - Observe automatic webhook delivery and instant UI status refresh to `active`.
   - Verify additional team seats are immediately unlockable without page reload.

---

## Golden Path 4: Role Isolation & Cross-Tenant Boundary Checks

1. **Log in as `agent`**:
   - Verify `/finance` and `/admin` navigation items are absent.
   - Attempt direct URL access to `/finance` → Clean `403 Forbidden` screen appears.
   - In `/leads`, verify agent sees only own assigned prospects.
2. **Cross-Tenant Boundary**:
   - Attempt to access a record belonging to another agency ID by URL.
   - *Expected*: Returns `404 Not Found` or `403 Forbidden`; no foreign agency data or names leak.

---

## Sign-off Checklist
- [ ] Golden Path 1 verified
- [ ] Golden Path 2 verified
- [ ] Golden Path 3 verified
- [ ] Golden Path 4 verified
- [ ] Pilot agency admin feedback collected & resolved
