# Privacy policy draft — not published

This file is a review draft only. The live page is still `frontend/src/components/PrivacyPolicy.jsx` with effective date November 17, 2026.

Do not copy this onto `/privacy` until the owner approves it.

## Gaps in the live policy

1. The live page still mentions analytics. Vercel Web Analytics and Speed Insights are off, and `package.json` plus the frontend code have no analytics tool. The draft therefore describes cookies and similar storage for sign-in, cart, and checkout only.
2. It does not name Resend (email), Supabase (accounts and data), or Vercel (hosting).
3. It says marketing is sent only with consent, and does not describe the marketing unsubscribe page or List-Unsubscribe.
4. It does not separate marketing mail from order, account, and reminder mail.
5. It does not give the mailing address used in email footers.
6. The live marketing sentence does not match the approved wording about opt-in or ordering in the last 2 years.
7. Terms still say a promo or referral code discounts the first subscription week only. That remains true for weekly plans. JANUARY15 is a regular-menu code and is not a subscription code.
8. Resend stores email content and delivery logs in the United States. The draft now says customer information may be stored or processed outside Canada, including in the US.
9. The courier line is drafted and marked pending owner confirmation. Uber may be used for deliveries outside the delivery zone.

## Full draft

# Terms & Conditions and Privacy Policy

**Effective Date:** [set when published]

Earth Table values your privacy and transparency. Below you will find our Terms & Conditions, followed by our Privacy Policy explaining what personal information we collect, how we use it, and your rights. Times are America/Toronto.

## Terms & Conditions

### À la carte orders

- **Pickup or delivery:** Choose pickup or delivery at checkout. Pickup is at 77 Woodstream Blvd, Vaughan, ON L4L 7Y7, in the time window you select. Delivery is Sunday, 11:00 AM – 6:00 PM.
- **Delivery details:** Enter a valid Canadian postal code so we can quote the fee, then enter your full delivery address in Address and any allergies or drop-off instructions in Notes.
- **Delivery zones & fees:** Within 10 km: **$15**; 11–30 km: **$30** (pre-tax). Delivery is not available beyond 30 km. For longer distances, email hello@earthtableco.ca about an Uber Courier. 13% HST applies to meals and delivery.
- **No changes after checkout:** À la carte orders cannot be changed or cancelled once placed. Please review carefully before you pay.

### Weekly subscriptions

- **Plans:** Recurring weekly meal plans. Advertised prices are pre-tax. Checkout and weekly bills add 13% HST. Delivery, if you choose it, uses the same zone fees as à la carte, plus HST.
- **Schedule:** Plan and delivery are charged together every **Tuesday at 9:00 AM ET**. Add-ons are charged **Wednesday at 5:00 PM ET**.
- **First box:** Charged when you subscribe (plan and delivery, if any), and it can’t be cancelled. If you pause that week, the first box still goes out. Add-ons on that box are billed Wednesday at 5:00 PM ET if they’re still on it. Before meal lock you can still change plan size or pickup/delivery on that first Sunday (with any refund or charge difference); after lock, those edits apply to the following week.
- **Changes:** Change meals and extras in My Subscriptions until Wednesday at 5:00 PM ET. If you don’t change anything, we repeat last week’s meals. Add-ons don’t repeat unless you add them again.
- **Pickup or delivery changes:** Switch in My Subscriptions until Wednesday at 5:00 PM ET. While that Sunday is still unpaid, the delivery fee (if any) is saved on the box and charged with the Tuesday plan charge — switch back to pickup before Wednesday meal lock if you change your mind. After that Sunday’s plan is already charged, switching to delivery charges the delivery fee to your card then; switching to pickup refunds the delivery fee (plus tax) to your card. After Wednesday at 5:00 PM ET, fulfillment edits apply to the following week. Questions? Email hello@earthtableco.ca.
- **Address & notes:** For delivery, enter your street address in Address and allergies or drop-off instructions in Notes (saved together per Sunday). For pickup, Notes covers allergies and special instructions. If you don’t change them, they carry over to the next week. After Wednesday at 5:00 PM ET, edits apply only to the following week — that Sunday’s locked box keeps what it already had. Questions? Email hello@earthtableco.ca.
- **Plan size:** Switch plans in My Subscriptions until Wednesday at 5:00 PM ET. The new size applies to this Sunday. If that week is already paid, we refund a downgrade difference or charge an upgrade difference (including tax). After meal lock, that Sunday stays as-is and the new size starts the following week.
- **Pause or cancel:** After your first box, pause or cancel before Wednesday at 5:00 PM ET to skip that Sunday. If we already charged that week and the box is still open, we refund the charge and skip the box. The first box can’t be cancelled — if you pause that week it still ships. Resume by Wednesday at 5:00 PM ET for that Sunday’s box. If you resume before Tuesday’s charge while that Sunday is still unpaid, we turn the plan back on and bill on the next Tuesday charge (you can pause again before then). If you resume after Tuesday while that Sunday is still unpaid (including after a refunded skip), we charge then so you can still get that box. After meal lock, that Sunday still goes out and the pause starts the following week. No fees. Pause and cancel both keep your meals and card so you can resume anytime.
- **Failed payments:** A declined Tuesday charge pauses the plan. We do not keep charging on later Tuesdays on our own. Update your card or resume before Wednesday at 5:00 PM ET (meal lock) to keep that Sunday’s box — we charge then. If it’s still unpaid by meal lock, that Sunday is skipped. For later weeks, update your card or resume when you are ready.
- **Holidays:** We skip Dec 24–28 and Dec 31–Jan 3 (including those Sunday boxes). Those weeks are not charged and not delivered. Weekly boxes resume the following open Sunday.
- **Price changes:** A new price applies at the next weekly charge that is not already billed. Pause or cancel before that charge if you do not accept it.
- **Refunds:** The first box is non-refundable if you pause that week (it still ships). Before Wednesday meal lock on later weeks: a pause/cancel refunds that week’s plan charge (and any mid-week delivery charge); a plan downgrade refunds the plan-price difference; delivery→pickup refunds the delivery fee. After meal lock, that Sunday’s box is non-refundable and still ships.
- **Promo and referral codes:** A valid code discounts the first week only. Delivery is not discounted. Later weeks are regular price.
- **Support:** Need help with a plan, box, or billing? Email hello@earthtableco.ca.

### General

- **Eligibility:** You must be at least the age of majority in your province (18 in Ontario) and able to enter a binding contract to create an account, place an order, or subscribe. This service is not directed at children.
- **Product availability:** Menu items are subject to availability. If something is unavailable, we will notify you and suggest alternatives when we can.
- **Allergies and notes:** Tell us about allergies or dietary restrictions in Notes. We cannot guarantee against cross-contamination.
- **Limitation of liability:** To the extent permitted by law, our liability for any order or subscription is limited to the amount you paid for that order or box. We are not liable for indirect, incidental, or consequential damages, including reactions to allergens not disclosed to us in Notes.
- **Account suspension:** We may suspend or close an account for suspected fraud, repeated payment failures, or misuse of the service.
- **Governing law:** These Terms are governed by the laws of the Province of Ontario and the federal laws of Canada applicable in Ontario.
- **Agreement:** By creating an account, placing an order, or subscribing, you agree to these Terms & Conditions.

## Privacy Policy

### Information We Collect

- **Account:** Name, email, phone, and login credentials when you register (authentication is handled by our auth provider).
- **Order details:** Items, quantities, pickup time slot or delivery postal code, and whatever you type in Address and Notes (stored together for fulfillment).
- **Subscription details:** Plan, weekly meal and add-on selections, pickup vs delivery, pause/cancel status, and which Sunday a box is for.
- **Payment:** Payments run through Stripe. We do not store full card numbers. Stripe stores the payment method so we can charge the weekly plan on the schedule in these terms.
- **Email preferences:** Reminder choices for pause and meal emails, and whether you have unsubscribed from promotions and news.
- **Cookies and similar storage:** We use cookies and similar browser storage so you can stay signed in, keep a cart, and complete checkout.

### How We Use Your Information

- To create and manage your account, orders, and weekly boxes.
- To quote delivery from your postal code and to fulfill pickup or delivery.
- To charge the saved card on the weekly schedule and to send transactional mail that is part of the service: order and subscription confirmation, charge receipts, cutoff confirmation, pause/resume, payment-failed, holiday skip, and plan-price notices.
- To apply pause, cancel, resume, plan changes, and the refund rules in these terms.
- We send promotions and news only if you opted in or have ordered from us in the last 2 years. You can unsubscribe at any time using the link in the email. You will still receive emails about your orders and account.

### Sharing Your Information

- We do not sell your personal information.
- Stripe processes payments and stores the payment method for recurring charges.
- Supabase stores account, order, and subscription records and handles sign-in.
- Resend delivers email we send about orders, accounts, reminders, and promotions.
- Vercel hosts the website and application.
- **Geocoding:** We may send the postal code you enter to a geocoding provider (for example Geoapify) to estimate distance and the delivery fee.
- **Couriers (pending owner confirmation):** For some deliveries, we may share your name, address, phone number and delivery notes with a courier service such as Uber.
- **Partner referrals:** If you use a partner's referral code, that partner can see your name, order date, order number, item subtotal and the reward they earned.
- **International data transfers:** Customer information may be stored or processed outside Canada, including in the United States. Where this happens, your information is subject to the laws of that jurisdiction.

### Your Rights

Under Canadian privacy law (PIPEDA), you have the right to:

- Access the personal information we hold about you.
- Request correction or deletion of your personal information, subject to records we must keep for orders, taxes, or the law.
- Withdraw consent for uses that are not required to fulfill an order or subscription.
- Opt out of marketing communications under CASL. Use the Unsubscribe link in a promotions email, or contact us. Opening a marketing unsubscribe link shows a confirmation page; the opt-out is saved when you confirm.
- After your first box, pause or cancel a subscription in My Subscriptions before Wednesday meal lock to skip that Sunday. The first box can’t be cancelled.

To exercise these rights, contact us at: hello@earthtableco.ca

Earth Table Co., 77 Woodstream Blvd, Vaughan, ON

### Data Security & Retention

- Sensitive information is transmitted over HTTPS.
- We use industry-standard practices to protect personal information.
- We keep order and subscription records as needed to fulfill boxes, handle billing questions, and meet accounting and legal requirements.
- We keep a record of marketing sends and marketing opt-outs so we do not email someone who unsubscribed.

### Changes to this Policy

We may update these Terms and this Privacy Policy. Changes will be posted on this page with the effective date.
