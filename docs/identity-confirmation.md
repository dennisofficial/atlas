# Confirm identity before revealing values

Revealing a secret or file-grant contents requires explicit confirmation of the current signed-in account. This applies to personal, group and project access grants. Setting or removing a value does not use this confirmation gate.

## Methods

- Accounts with an Atlas password can confirm with that password.
- Any account with an email address can request a six-digit email code. This includes Google-only and Apple-only accounts, and accounts with several linked providers.
- Password accounts can choose the email-code alternative. No account must create a password to reveal a value.

Confirmation keeps the current login session. It does not sign in again, link an account, switch users or create a temporary session. After confirmation, the original reveal request is retried.

## Server contract

The authenticated `identityConfirmation` router exposes `methods`, `sendEmailCode` and `confirm`. The server selects the destination from the account's current email address; callers cannot supply a different address. Password confirmation checks the same session and user before verifying the password.

A successful confirmation writes a session-bound proof that expires after one hour. Every reveal reads that proof from durable storage. A newly created session, an OAuth callback or a newly issued provider token is not confirmation. An expired or absent proof returns `REAUTH_REQUIRED`.

Email codes expire after ten minutes and are single-use. Codes are stored as salted scrypt hashes, not plaintext. Five failed guesses exhaust the challenge. Resends have a one-minute cooldown and preserve the attempt budget until expiry. Concurrent sends, guesses and successful consumption are serialized for the session. Router throttles also limit confirmation and email requests.

An email code proves access to the account's mailbox. It is not a claim that Google or Apple performed a fresh password or biometric check, and it is not multi-factor authentication.

## Why not repeat OAuth

Google states that it does not support Google Account reauthentication requests. Consent and account selection are not fresh credential checks. Apple does not document an equivalent forced-fresh-authentication contract. A repeat provider redirect can therefore reuse an existing provider session.
- [Google Security Bundle](https://developers.google.com/identity/siwg/security-bundle)
- [Google OpenID Connect parameters](https://developers.google.com/identity/openid-connect/openid-connect)
- [Apple authorization request](https://developer.apple.com/documentation/signinwithapplerestapi/request-an-authorization-to-the-sign-in-with-apple-server)

Apple private relay addresses use the configured Atlas email sender. The sender domain must be registered for Apple's private email relay and meet its SPF/DKIM requirements, as described in [Apple's environment setup](https://developer.apple.com/documentation/signinwithapple/configuring-your-environment-for-sign-in-with-apple).

## Clients and release compatibility

Web and Mac use the shared web dialog. Mobile uses the same confirmation API and shared reveal controller. Cancellation ignores late confirmation or reveal results and clears the password and code inputs.

The TUI has no secret-value or file-grant reveal interface, so it has no confirmation UI. Ordinary TUI sign-in is unchanged.

Clients must support the confirmation API to reveal values. Older clients that only repeat sign-in must update; a new login no longer bypasses confirmation. No database migration or new OAuth application configuration is required.
