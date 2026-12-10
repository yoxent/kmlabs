"use client";

import * as React from "react";

import { getKmlabsShop, type CustomerMatch } from "@/components/shop/kmlabs-shop";
import { fieldClass, fieldLabelClass } from "@/components/shop/quotation-panel";
import { contactDigits } from "@/lib/contact-digits.mjs";
import { Button } from "@/components/ui/button";
import { cn } from "cn";

/**
 * Add Customer: there is no separate customer record to store. A customer is the
 * `customerId` a quote carries, so the form starts a quote for that buyer — it
 * mints the id, fills the buyer card and opens Quotation. Nothing is written
 * until the quote is saved from there. The blob owns the effect; this panel only
 * collects the three fields the directory reads.
 */
export function AddCustomerPanel() {
  const [buyer, setBuyer] = React.useState("");
  const [contact, setContact] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [message, setMessage] = React.useState("");
  /* The customer the typed fields already answer to, if any. It is a warning
     rather than a refusal: the shop may be adding a namesake on purpose. */
  const [match, setMatch] = React.useState<CustomerMatch | null>(null);

  const fields = () => ({ buyer: buyer.trim(), contact: contact.trim(), address: address.trim() });

  const submit = (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const customers = getKmlabsShop()?.customers;
    if (!customers) {
      setMessage("The shop is still loading. Try again in a moment.");
      return;
    }
    const result = customers.addCustomer(fields());
    if (result.ok === false) {
      setMessage(result.message);
      setMatch(null);
      return;
    }
    setMessage("");
    setMatch(result.duplicate ?? null);
  };

  /* The shop's own answer to the warning: a second customer with the same
     number or name. */
  const addAnyway = () => {
    const result = getKmlabsShop()?.customers?.addCustomer({ ...fields(), force: true });
    if (result && result.ok === false) setMessage(result.message);
  };

  /* The way out that keeps one customer: the quote they already have. */
  const openExisting = () => {
    if (!match?.quoteId) return;
    const result = getKmlabsShop()?.customers?.openCustomerQuote(match.quoteId);
    if (result && result.ok === false) setMessage(result.message);
  };

  const clearNotice = () => {
    setMatch(null);
    setMessage("");
  };

  return (
    <div className="flex min-w-0 flex-col gap-4" data-add-customer-panel>
      <div className="min-w-0">
        <h2 className="text-lg font-semibold tracking-tight">Add Customer</h2>
        <p className="text-sm text-muted-foreground">
          A customer is recorded by its quotes, so this starts a new quote with the
          buyer filled in and the customer filed. Finish the quote and press Save —
          it then appears under All Customers.
        </p>
      </div>

      <form className="flex max-w-xl flex-col gap-4" onSubmit={submit}>
        <div className="field">
          <label className={fieldLabelClass} htmlFor="addCustomerBuyer">
            Buyer name
          </label>
          <input
            id="addCustomerBuyer"
            className={fieldClass}
            value={buyer}
            onChange={(e) => {
              setBuyer(e.target.value);
              clearNotice();
            }}
            autoComplete="name"
            required
          />
        </div>

        <div className="field">
          <label className={fieldLabelClass} htmlFor="addCustomerContact">
            Contact number
          </label>
          <input
            id="addCustomerContact"
            type="tel"
            className={fieldClass}
            value={contact}
            onChange={(e) => {
              setContact(contactDigits(e.target.value));
              clearNotice();
            }}
            autoComplete="tel"
            inputMode="numeric"
          />
        </div>

        <div className="field">
          <label className={fieldLabelClass} htmlFor="addCustomerAddress">
            Address
          </label>
          <textarea
            id="addCustomerAddress"
            className={cn(fieldClass, "min-h-16 py-2")}
            value={address}
            onChange={(e) => {
              setAddress(e.target.value);
              clearNotice();
            }}
            autoComplete="street-address"
          />
        </div>

        <p className="text-xs text-muted-foreground">
          Delivery mode, social handles and the rest of the buyer card are edited on
          the quote itself.
        </p>

        {match ? (
          match.customerId ? (
            /* A filed customer already answers these fields: writing the order
               against it is one press, and a second id would split the history. */
            <div
              className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm"
              role="status"
              data-add-customer-match={match.customerId}
            >
              <p className="m-0 font-medium">
                {match.matchedBy === "contact" ? "That number" : "That name"} already belongs to{" "}
                {match.name} ({match.quoteCount === 1 ? "1 quote" : `${match.quoteCount} quotes`}).
              </p>
              <p className="mt-1 text-muted-foreground">
                Adding this customer would split their history in two. Open the quote they already
                have and write this order against the customer you know.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button type="button" onClick={openExisting} disabled={!match.quoteId}>
                  Open {match.name}&apos;s newest quote
                </Button>
                <Button type="button" variant="ghost" onClick={addAnyway}>
                  Add anyway
                </Button>
              </div>
            </div>
          ) : (
            /* A by-name row is a spelling, not a customer: there is no duplicate
               to warn about and no quote to send the shop to (it may be closed),
               so the offer is the write the form was already making. */
            <div
              className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm"
              role="status"
              data-add-customer-match={match.key}
              data-add-customer-unfiled={match.key}
            >
              <p className="m-0 font-medium">
                {match.name} has{" "}
                {match.quoteCount === 1 ? "1 quote" : `${match.quoteCount} quotes`} but no customer
                yet.
              </p>
              <p className="mt-1 text-muted-foreground">
                That is a by-name row in All Customers, not a customer — adding them splits
                nothing. Add them as a customer and save this quote, then File that row under
                them in All Customers.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button type="button" onClick={addAnyway}>
                  Add {match.name} as a customer
                </Button>
                <Button type="button" variant="ghost" onClick={() => setMatch(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          )
        ) : null}

        {message ? (
          <p className="text-sm text-destructive" role="alert">
            {message}
          </p>
        ) : null}

        <div className="flex items-center gap-2">
          <Button type="submit">Add customer and start a quote</Button>
        </div>
      </form>
    </div>
  );
}
