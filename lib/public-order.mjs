/* A public order is one pending quote. The date the buyer needs the item is
   the delivery date. Nothing else on the quote is taken from the request. */

export function manilaToday(now) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now || new Date());
}

function text(value) {
  return String(value ?? "").replace(/\r\n/g, "\n").trim();
}

function realDate(value) {
  var s = text(value);
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return "";
  var y = Number(m[1]);
  var mo = Number(m[2]);
  var d = Number(m[3]);
  var dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return "";
  return s;
}

export function buildPublicOrder(input, today, id, savedAt) {
  var src = input && typeof input === "object" ? input : {};
  var name = text(src.name);
  var contact = text(src.contact);
  var address = text(src.address);
  var needed = realDate(src.neededBy);
  if (!name) return { ok: false, message: "Enter your name." };
  if (name.length > 80) return { ok: false, message: "Name is too long." };
  if (!contact) return { ok: false, message: "Enter a contact number." };
  if (contact.length > 40) return { ok: false, message: "Contact number is too long." };
  if (!address) return { ok: false, message: "Enter an address." };
  if (address.length > 400) return { ok: false, message: "Address is too long." };
  if (!needed) return { ok: false, message: "Choose the date you need the item." };
  if (needed < today) return { ok: false, message: "That date has already passed." };
  return {
    ok: true,
    quote: {
      id: id,
      number: "",
      date: today,
      deliveryDate: needed,
      buyer: name,
      contact: contact,
      address: address,
      socials: [{ platform: "Facebook", handle: "" }],
      socialHandle: "",
      /* The public form never asks how the order travels, so the mode stays
         unchosen and the shop sets it after talking to the buyer. */
      deliveryMode: "",
      notes: "",
      showNumber: true,
      showProduction: false,
      orderStatus: "Pending",
      payStatus: "Pending",
      deliveryStatus: "Pending",
      isDraft: false,
      savedAt: savedAt,
      packing: 0,
      shipping: 0,
      lines: [],
    },
  };
}
