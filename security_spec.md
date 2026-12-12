# Security Specification — Verve Wholesale Platform

## Data Invariants
1. Exactly ONE Super Admin exists, bound strictly to verified identity `nihal.graphix@gmail.com` (`request.auth.token.email_verified == true`) and `/system/superAdmin`. Public registration can only create `role: "shop"`.
2. The Super Admin account cannot be deleted or demoted.
3. Shops cannot read or list any other shop's profile, orders, payments, ledgers, notifications, or chat conversations.
4. Shops cannot edit products, prices, payment records, ledgers, offline sales, expenses, vehicles, delivery routes, suppliers, purchases, or site settings.
5. Shops can edit or cancel their own orders ONLY while `resource.data.status == "Pending"`. Once approved or moved forward, shops can only request an amendment (`status: "Amendment Requested"` with `amendmentNote`) and cannot alter `grandTotal`, `cashReceived`, `outstandingBalance`, or `paymentStatus`.
6. Terminal order statuses (`Completed`, `Rejected`, `Cancelled`, `Returned`) are locked against non-admin mutations.
7. Chat conversations are strictly 1-to-1 between Admin and a Shop (`conversationId == shopId`). Shops cannot create or read conversations with other shops.

## Dirty Dozen Adversarial Payloads (Must All Be Rejected)
1. **Self-Admin Escalation on Create**: Shop creates `/users/{uid}` with `{ role: "super_admin", accountStatus: "active" }` -> DENIED.
2. **Role Tampering on Update**: Shop updates own `/users/{uid}` changing `role`, `businessTitle`, `accountStatus`, or `creditLimit` -> DENIED.
3. **Unverified Admin Email Spoof**: Request with email `nihal.graphix@gmail.com` and `email_verified: false` -> DENIED.
4. **Cross-Shop PII Read**: Shop A calls `get('/users/shopB')` -> DENIED.
5. **Cross-Shop Order Scraping**: Shop A lists `/orders` without `shopId == request.auth.uid` -> DENIED.
6. **Post-Approval Order Tampering**: Shop updates order where `existing().status == "Approved"` trying to change `grandTotal` or `cashReceived` -> DENIED.
7. **Shop Forging Payment**: Shop creates `/payments/{id}` to mark own order paid -> DENIED.
8. **Shop Editing Product Price**: Shop updates `/products/{id}` setting `wholesalePrice: 1` -> DENIED.
9. **Cross-Shop Chat Snooping**: Shop A reads `/conversations/shopB/messages/{msgId}` -> DENIED.
10. **Shadow Field Injection**: Shop creates `/orders/{id}` with undocumented ghost field `isApprovedBypass: true` -> DENIED (`hasOnly`).
11. **Oversized ID / Resource Poisoning**: Creating document with 500-char ID or 100KB string field -> DENIED (`isValidId` + `.size()`).
12. **Super Admin Deletion**: Attempting `delete` on `/users/{superAdminUid}` -> DENIED.
