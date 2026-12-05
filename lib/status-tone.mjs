/* Tones for the order/payment/delivery badges, so state reads at a glance.

   One definition for the blob, the Customers view and the Production view.
   `kind` is accepted because the existing call sites pass the track they are
   drawing; the tone depends on the status word alone. */
export function statusTone(value, kind) {
  var v = String(value || "");
  if (v === "Fully Paid" || v === "Paid" || v === "Delivered" || v === "Quote Sent" || v === "Sent to buyer") return "on";
  if (v === "Done") return "on";
  if (v === "Started") return "mid";
  if (v === "DP paid" || v === "In transit") return "mid";
  return "off";
}
