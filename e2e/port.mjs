/* Is a port free for the shop the browser is about to open?

   `localhost` on this machine resolves to `::1` first and `127.0.0.1` second
   (measured: `localhost -> [::1, 127.0.0.1]`). Playwright's `baseURL` and its
   webServer readiness check both say `localhost`, so the browser may talk over
   IPv6 while a probe of `127.0.0.1` alone says "free".

   That gap was a real hole: a leftover process listening on `[::1]:4010` was
   invisible to `freePort`, which then handed 4010 to a run whose browser
   answered readiness from the leftover. When that process went away, the next
   navigation failed with `net::ERR_CONNECTION_REFUSED` against a port the
   harness believed was its own.

   So a port counts as free only when both of these hold:

     1. no client can connect to it on either family (`::1`, `127.0.0.1`) —
        a listener that is up but answers nothing still accepts the handshake;
     2. nothing can bind it on either wildcard (`::`, `0.0.0.0`) — this catches
        a wedged socket that accepts nothing at all.

   Both checks are family-complete, so whatever `localhost` resolves to, the
   answer is the same. */

import { createServer } from "node:net";
import { connect } from "node:net";

const FAMILIES = [
  { host: "::1", label: "::1" },
  { host: "127.0.0.1", label: "127.0.0.1" },
];

const WILDCARDS = ["::", "0.0.0.0"];

/* True when something answers a connection on this host and port. An `error`
   that is not a timeout means the socket was refused, so nothing listens. */
function answers(host, port, timeoutMs = 500) {
  return new Promise((resolve) => {
    const socket = connect({ host, port });
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

/* A family the machine does not have (`::` on a runner with IPv6 switched off)
   is not a held port. Treating it as busy would make every port look free to no
   one and stop the suite from ever starting. */
const NO_SUCH_FAMILY = ["EAFNOSUPPORT", "EADDRNOTAVAIL", "EPROTONOSUPPORT"];

/* True when this process can bind the host and port, i.e. nothing holds it. */
function binds(host, port) {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once("error", (error) => resolve(NO_SUCH_FAMILY.includes(error.code)));
    probe.once("listening", () => probe.close(() => resolve(true)));
    probe.listen(port, host);
  });
}

/* The addresses a client can reach on this port, in the order `localhost`
   resolves. Empty means nothing answers on either family. */
export async function busyOn(port) {
  const found = [];
  for (const family of FAMILIES) {
    if (await answers(family.host, port)) found.push(family.label);
  }
  return found;
}

/* The port is free only when no client reaches it and both wildcards bind. */
export async function portIsFree(port) {
  if ((await busyOn(port)).length) return false;
  for (const host of WILDCARDS) {
    if (!(await binds(host, port))) return false;
  }
  return true;
}

/* A sentence for a run that has to say why it will not use this port. */
export async function busySentence(port) {
  const found = await busyOn(port);
  if (!found.length) return ":" + port + " is held by a socket that answers nothing";
  return ":" + port + " answers on " + found.join(" and ");
}
