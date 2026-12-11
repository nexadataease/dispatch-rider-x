# Dispatch backend (NestJS + MongoDB)

## Run locally
1. `cp .env.example .env` and fill in the values (Node 20.6 or newer)
2. `npm install`
3. `npm start`

## Deploy to Vercel
1. Push to GitHub, import into Vercel, add the .env values. No vercel.json needed.
2. MongoDB Atlas: allow Vercel to connect (0.0.0.0/0 is simplest; use a strong password).
3. Paystack webhook: https://YOUR-APP.vercel.app/payments/webhook
4. Enable the Google Routes API.
5. Paste firebase-rules.json into Realtime Database rules.
6. Admin: register normally, then set `role` to `admin` in Atlas.

## Endpoints (send `Authorization: Bearer <token>` except register, login, payments)
- POST /auth/register, POST /auth/login, PATCH /auth/fcm-token
- POST /orders, GET /orders, GET /orders/:id, POST /orders/:id/pay, PATCH /orders/:id/cancel
- PATCH /driver/online, PATCH /driver/location, GET /driver/jobs, GET /driver/orders
- POST /driver/orders/:id/accept, PATCH /driver/orders/:id/status
- POST /payments/webhook, GET /payments/verify?reference=
- GET /admin/stats, /admin/users, /admin/orders
- PATCH /admin/drivers/:id/approve, /admin/users/:id/block, /admin/orders/:id/assign, /admin/orders/:id/cancel

Status flow: assigned, arrived_pickup, picked_up, in_transit, arrived_dropoff, delivered
(delivered needs the customer's `deliveryCode`).
