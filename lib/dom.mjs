function group(intStr) {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function roundTo(n, d) {
  var f = Math.pow(10, d);
  return Math.round((Number(n) + Number.EPSILON) * f) / f;
}

export function nf(n, d) {
  if (d === undefined) d = 2;
  var v = Number(n);
  if (!isFinite(v)) v = 0;
  var neg = v < 0;
  var s = Math.abs(v).toFixed(d);
  var parts = s.split(".");
  var out = group(parts[0]) + (d > 0 ? "." + parts[1] : "");
  return (neg ? "-" : "") + out;
}

export function money(n) {
  return "₱" + nf(n, 2);
}

export function pct(n) {
  return nf(n, 2) + "%";
}

export function minutes(n) {
  var total = Number(n);
  if (!isFinite(total) || total < 0) total = 0;
  if (total < 60) {
    var r = roundTo(total, 1);
    return (Math.abs(r - Math.round(r)) < 1e-9 ? nf(r, 0) : nf(r, 1)) + " min";
  }
  var whole = Math.round(total);
  if (whole < 24 * 60) {
    var h = Math.floor(whole / 60);
    var m = whole % 60;
    return m ? h + " h " + m + " min" : h + " h";
  }
  var hours = Math.round(whole / 60);
  var d = Math.floor(hours / 24);
  var hr = hours % 24;
  return hr ? d + " d " + hr + " h" : d + " d";
}

export function stamp() {
  var d = new Date();
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

export function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
